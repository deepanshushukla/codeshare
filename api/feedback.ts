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

const KIND_STYLE: Record<string, { label: string; emoji: string; fg: string; bg: string; border: string }> = {
  bug: { label: 'Bug report', emoji: '🐞', fg: '#b42318', bg: '#fef3f2', border: '#fecdca' },
  idea: { label: 'Idea', emoji: '💡', fg: '#0b7a6a', bg: '#e6faf6', border: '#a6eadf' },
  other: { label: 'Feedback', emoji: '💬', fg: '#344054', bg: '#f2f4f7', border: '#d0d5dd' },
};

/** "Chrome 131 on macOS" from a user agent, or the raw string if unknown. */
export function describeBrowser(ua: string | null): string {
  if (!ua) return 'Unknown';
  // Order matters: Edge and Opera also claim Chrome, and Chrome claims Safari.
  const BROWSERS: Array<[string, RegExp]> = [
    ['Edge', /Edg\/(\d+)/],
    ['Opera', /OPR\/(\d+)/],
    ['Firefox', /Firefox\/(\d+)/],
    ['Chrome', /Chrome\/(\d+)/],
    ['Safari', /Version\/(\d+).*Safari/],
  ];
  let browser: string | null = null;
  for (const [name, re] of BROWSERS) {
    const m = re.exec(ua);
    if (m) {
      browser = `${name} ${m[1]}`;
      break;
    }
  }
  const os =
    /iPhone|iPad/.test(ua) ? 'iOS'
    : /Android/.test(ua) ? 'Android'
    : /Mac OS X/.test(ua) ? 'macOS'
    : /Windows/.test(ua) ? 'Windows'
    : /Linux/.test(ua) ? 'Linux'
    : null;
  if (!browser) return ua.slice(0, 120);
  return os ? `${browser} on ${os}` : browser;
}

function formatSent(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d)} IST`;
}

// Only our own pages become links: page_url comes from the browser, so a
// forged one shouldn't turn into a clickable link in the maintainer's inbox.
function ownPageUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const ok = u.protocol === 'https:' && (u.hostname === 'codeshare.in' || u.hostname.endsWith('.codeshare.in'));
    return ok ? u.toString() : null;
  } catch {
    return null;
  }
}

export function buildEmail(row: Claimed): { subject: string; text: string; html: string } {
  const kind = KIND_STYLE[row.kind] ?? KIND_STYLE.other;
  const label = row.kind === 'bug' ? 'Bug' : row.kind === 'idea' ? 'Idea' : 'Feedback';
  const firstLine = row.message.split('\n')[0].slice(0, 60);
  const subject = `[CodeShare ${label}] ${firstLine}${row.message.length > firstLine.length ? '…' : ''}`;
  const replyTo = row.email && EMAIL.test(row.email) ? row.email : null;
  const pageLink = ownPageUrl(row.page_url);
  const browser = describeBrowser(row.user_agent);
  const sent = formatSent(row.created_at);

  const meta: Array<[string, string]> = [
    ['From', row.email ?? 'Anonymous (no email given)'],
    ['Page', row.page_url ?? '-'],
    ['Browser', browser],
    ['Sent', sent],
  ];
  const text = `${kind.label}\n\n${row.message}\n\n---\n${meta.map(([k, v]) => `${k}: ${v}`).join('\n')}\n`;

  const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
  const MONO = `'SFMono-Regular',Menlo,Consolas,monospace`;
  const metaRow = (k: string, v: string) =>
    `<tr>` +
    `<td style="padding:10px 0;border-top:1px solid #eaecf0;width:84px;vertical-align:top;font:600 12px ${FONT};color:#667085;text-transform:uppercase;letter-spacing:.06em">${k}</td>` +
    `<td style="padding:10px 0;border-top:1px solid #eaecf0;vertical-align:top;font:400 14px/1.5 ${FONT};color:#101828;word-break:break-word">${v}</td>` +
    `</tr>`;
  const button = (href: string, labelText: string, primary: boolean) =>
    `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:11px 20px;border-radius:8px;` +
    (primary
      ? `background:#2dd4bf;color:#042f2e;border:1px solid #2dd4bf;`
      : `background:#ffffff;color:#101828;border:1px solid #d0d5dd;`) +
    `font:700 14px ${FONT};text-decoration:none">${labelText}</a>`;

  const replyHref = replyTo
    ? `mailto:${replyTo}?subject=${encodeURIComponent(`Re: your CodeShare ${label.toLowerCase()}`)}`
    : null;
  // A report about a published page: link its review page, where the
  // maintainer can hide it from the gallery.
  const publishedId = pageLink ? /^\/p\/([0-9a-f]{16})$/.exec(new URL(pageLink).pathname)?.[1] : undefined;
  const buttons = [
    replyHref ? button(replyHref, 'Reply', true) : '',
    pageLink ? button(pageLink, 'Open page', !replyHref) : '',
    publishedId ? button(`https://codeshare.in/review/${publishedId}`, 'Review / hide', false) : '',
  ].join('');

  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f2f4f7">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(row.message.slice(0, 140))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f7">
<tr><td align="center" style="padding:32px 16px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
    <tr><td style="background:#071a1c;border-radius:14px 14px 0 0;padding:22px 28px">
      <span style="font:800 18px ${FONT};letter-spacing:-.02em;color:#ffffff"><span style="color:#2dd4bf">{</span>CodeShare<span style="color:#2dd4bf">}</span></span>
      <span style="float:right;font:500 12px ${MONO};color:#7fa8a4;line-height:26px">new feedback</span>
    </td></tr>
    <tr><td style="background:#ffffff;padding:28px 28px 8px;border-left:1px solid #eaecf0;border-right:1px solid #eaecf0">
      <span style="display:inline-block;padding:4px 12px;border-radius:999px;background:${kind.bg};border:1px solid ${kind.border};color:${kind.fg};font:700 12px ${FONT};letter-spacing:.02em">${kind.emoji}&nbsp; ${kind.label}</span>
      <div style="margin:20px 0 24px;padding:18px 20px;background:#f9fafb;border:1px solid #eaecf0;border-left:4px solid #2dd4bf;border-radius:8px;font:400 16px/1.6 ${FONT};color:#101828;white-space:pre-wrap;word-break:break-word">${esc(row.message)}</div>
      ${buttons ? `<div style="margin:0 0 20px">${buttons}</div>` : ''}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:20px">
        ${metaRow('From', replyTo ? `<a href="mailto:${esc(replyTo)}" style="color:#0b7a6a;text-decoration:none">${esc(replyTo)}</a>` : `<span style="color:#667085">${esc(row.email ?? 'Anonymous (no email given)')}</span>`)}
        ${metaRow('Page', pageLink ? `<a href="${esc(pageLink)}" style="color:#0b7a6a;text-decoration:none;font-family:${MONO};font-size:13px">${esc(row.page_url ?? '')}</a>` : `<span style="font-family:${MONO};font-size:13px">${esc(row.page_url ?? '-')}</span>`)}
        ${metaRow('Browser', `<span title="${esc(row.user_agent ?? '')}">${esc(browser)}</span>`)}
        ${metaRow('Sent', esc(sent))}
      </table>
    </td></tr>
    <tr><td style="background:#ffffff;border:1px solid #eaecf0;border-top:0;border-radius:0 0 14px 14px;padding:16px 28px;font:400 12px/1.5 ${FONT};color:#98a2b3">
      Sent from the feedback form on codeshare.in${replyTo ? '. Replying goes straight to the sender.' : '.'} All messages are also stored in the Supabase <span style="font-family:${MONO}">feedback</span> table.
    </td></tr>
  </table>
</td></tr>
</table>
</body></html>`;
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
