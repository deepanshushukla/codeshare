// POST /api/feedback  { id }  with the visitor's Supabase access token.
//
// The browser has already stored the message (submit_feedback). This only
// emails it to the maintainer through Resend. It reads the row back with the
// caller's own token through claim_feedback_notice(), which returns a row only
// to the user who wrote it and only once -- so nobody can use this endpoint to
// send arbitrary mail or replay a message.
//
// Env (Vercel project settings):
//   RESEND_API_KEY   required; without it the endpoint is a no-op (204)
//   FEEDBACK_TO      where the email goes
//   FEEDBACK_FROM    a sender on a domain verified in Resend
//                    (default "CodeShare Feedback <feedback@codeshare.in>")
//   SUPABASE_URL / SUPABASE_ANON_KEY  (falls back to the VITE_ ones)

type Claimed = {
  kind: string;
  message: string;
  email: string | null;
  page_url: string | null;
  user_agent: string | null;
  created_at: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

export function buildEmail(row: Claimed): { subject: string; text: string; html: string } {
  const label = row.kind === 'bug' ? 'Bug' : row.kind === 'idea' ? 'Idea' : 'Feedback';
  const firstLine = row.message.split('\n')[0].slice(0, 60);
  const subject = `[CodeShare ${label}] ${firstLine}${row.message.length > firstLine.length ? '…' : ''}`;
  const meta: Array<[string, string]> = [
    ['From', row.email ?? 'anonymous (no email given)'],
    ['Page', row.page_url ?? '-'],
    ['Browser', row.user_agent ?? '-'],
    ['Sent', row.created_at],
  ];
  const text = `${row.message}\n\n---\n${meta.map(([k, v]) => `${k}: ${v}`).join('\n')}\n`;
  const html =
    `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.5">` +
    `<p style="white-space:pre-wrap;margin:0 0 16px">${esc(row.message)}</p>` +
    `<hr style="border:0;border-top:1px solid #ddd">` +
    `<table style="font-size:12px;color:#555">${meta
      .map(([k, v]) => `<tr><td style="padding-right:12px"><b>${k}</b></td><td>${esc(v)}</td></tr>`)
      .join('')}</table></div>`;
  return { subject, text, html };
}

export async function POST(request: Request): Promise<Response> {
  const resendKey = process.env.RESEND_API_KEY;
  const to = process.env.FEEDBACK_TO;
  const from = process.env.FEEDBACK_FROM || 'CodeShare Feedback <feedback@codeshare.in>';
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!resendKey || !to || !supabaseUrl || !anonKey) return new Response(null, { status: 204 });

  const auth = request.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return json(401, { error: 'unauthorized' });

  let id: unknown;
  try {
    ({ id } = (await request.json()) as { id?: unknown });
  } catch {
    return json(400, { error: 'bad request' });
  }
  if (typeof id !== 'string' || !UUID.test(id)) return json(400, { error: 'bad request' });

  const claim = await fetch(`${supabaseUrl}/rest/v1/rpc/claim_feedback_notice`, {
    method: 'POST',
    headers: { apikey: anonKey, Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_id: id }),
  });
  if (!claim.ok) return json(claim.status === 401 ? 401 : 502, { error: 'claim failed' });
  const rows = (await claim.json()) as Claimed[];
  const row = rows[0];
  // Already emailed, or not this caller's row.
  if (!row) return new Response(null, { status: 204 });

  const { subject, text, html } = buildEmail(row);
  const sent = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: to.split(',').map((s) => s.trim()).filter(Boolean),
      subject,
      text,
      html,
      ...(row.email && EMAIL.test(row.email) ? { reply_to: row.email } : {}),
    }),
  });
  if (!sent.ok) {
    console.error('feedback: resend failed', sent.status, await sent.text().catch(() => ''));
    return json(502, { error: 'email failed' });
  }
  return json(200, { ok: true });
}
