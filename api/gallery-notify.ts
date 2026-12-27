// POST /api/gallery-notify  { id }  with the submitter's Supabase access token.
//
// The browser has already put the publication in the gallery queue
// (request_gallery_listing). This only emails the maintainer that something is
// waiting for review. The row is read back with the caller's own token through
// claim_gallery_notice(), which returns it only to whoever submitted it and
// only once per submission, so the endpoint can't be used to send arbitrary
// mail or replay a notice.
//
// The email holds plain links to /review/<id>. Approving happens there, as the
// logged-in maintainer: a link that acted by itself could be triggered by a
// mail scanner prefetching it.
//
// Env: same as api/feedback.ts (RESEND_API_KEY, FEEDBACK_TO, FEEDBACK_FROM,
// SUPABASE_URL / SUPABASE_ANON_KEY).

type Claimed = { id: string; title: string; session_type: string; submitted_at: string };

const PUBLISH_ID = /^[0-9a-f]{16}$/;
const SITE = 'https://codeshare.in';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

export function buildGalleryEmail(row: Claimed): { subject: string; text: string; html: string } {
  const title = row.title.trim() || 'Untitled';
  const kind = row.session_type === 'react' ? 'React' : 'HTML/CSS/JS';
  const reviewUrl = `${SITE}/review/${row.id}`;
  const pageUrl = `${SITE}/p/${row.id}`;
  const subject = `[CodeShare Gallery] Review: ${title.slice(0, 60)}`;
  const text =
    `New gallery submission waiting for review.\n\n` +
    `Title: ${title}\nType: ${kind}\n\n` +
    `Review (approve / reject): ${reviewUrl}\nPublished page: ${pageUrl}\nAll submissions: ${SITE}/review\n`;

  const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
  const button = (href: string, label: string, primary: boolean) =>
    `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:11px 20px;border-radius:8px;` +
    (primary
      ? `background:#2dd4bf;color:#042f2e;border:1px solid #2dd4bf;`
      : `background:#ffffff;color:#101828;border:1px solid #d0d5dd;`) +
    `font:700 14px ${FONT};text-decoration:none">${label}</a>`;

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f2f4f7">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f7">
<tr><td align="center" style="padding:32px 16px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
    <tr><td style="background:#071a1c;border-radius:14px 14px 0 0;padding:22px 28px">
      <span style="font:800 18px ${FONT};color:#ffffff"><span style="color:#2dd4bf">{</span>CodeShare<span style="color:#2dd4bf">}</span></span>
      <span style="float:right;font:500 12px monospace;color:#7fa8a4;line-height:26px">gallery review</span>
    </td></tr>
    <tr><td style="background:#ffffff;padding:28px;border:1px solid #eaecf0;border-top:0;border-radius:0 0 14px 14px">
      <p style="margin:0 0 6px;font:600 12px ${FONT};color:#667085;text-transform:uppercase;letter-spacing:.06em">New submission · ${esc(kind)}</p>
      <p style="margin:0 0 20px;font:800 22px/1.3 ${FONT};color:#101828">${esc(title)}</p>
      <div style="margin:0 0 16px">${button(reviewUrl, 'Review', true)}${button(pageUrl, 'Open page', false)}</div>
      <p style="margin:0;font:400 13px/1.5 ${FONT};color:#667085">Approve or reject it on the review page while logged in to CodeShare. Nothing appears in the gallery until you approve it.</p>
    </td></tr>
  </table>
</td></tr></table>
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
  if (typeof id !== 'string' || !PUBLISH_ID.test(id)) return json(400, { error: 'bad request' });

  const claim = await fetch(`${supabaseUrl}/rest/v1/rpc/claim_gallery_notice`, {
    method: 'POST',
    headers: { apikey: anonKey, Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_id: id }),
  });
  if (!claim.ok) return json(claim.status === 401 ? 401 : 502, { error: 'claim failed' });
  const row = ((await claim.json()) as Claimed[])[0];
  if (!row) return new Response(null, { status: 204 });

  const { subject, text, html } = buildGalleryEmail(row);
  const sent = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: to.split(',').map((s) => s.trim()).filter(Boolean), subject, text, html }),
  });
  if (!sent.ok) {
    console.error('gallery-notify: resend failed', sent.status, await sent.text().catch(() => ''));
    return json(502, { error: 'email failed' });
  }
  return json(200, { ok: true });
}
