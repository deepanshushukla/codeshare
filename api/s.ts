// Deployed functions run as native ESM (package.json "type": "module"), which
// needs the .js extension on relative imports -- without it they crash on load.
import { parseScore } from './_lib/scoreCard.js';

// GET /s/14?g=31 (rewritten to /api/s?score=14&g=31): the link people share.
//
// The app is a client-rendered SPA, so crawlers (LinkedIn, Facebook, X,
// WhatsApp, Slack) would only ever see the generic site card. This page gives
// them Open Graph tags pointing at a score card for *this* score, and sends
// people straight on to the game with the score as the target to beat.

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function GET(request: Request): Response {
  const url = new URL(request.url);
  const score = parseScore(url.searchParams.get('score'));
  const global = parseScore(url.searchParams.get('g'));
  const origin = `${url.protocol}//${url.host}`;

  if (score === null) return Response.redirect(`${origin}/?play=1`, 302);

  const play = `${origin}/?play=1&beat=${score}`;
  const image = `${origin}/api/score-card?s=${score}${global ? `&g=${global}` : ''}`;
  const title = `I shipped ${score} ${score === 1 ? 'line' : 'lines'} on CodeShare. Can you beat me?`;
  const description = global && global > score
    ? `Fly the cursor through stacks of code. Global best: ${global}. Free, right in your browser.`
    : 'Fly the cursor through stacks of code. A free one-button game inside every CodeShare room.';

  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="CodeShare">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(`${origin}/s/${score}${global ? `?g=${global}` : ''}`)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0;url=${esc(play)}">
</head><body>
<script>location.replace(${JSON.stringify(play)})</script>
<a href="${esc(play)}">Play the game</a>
</body></html>`;

  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, s-maxage=86400' },
  });
}
