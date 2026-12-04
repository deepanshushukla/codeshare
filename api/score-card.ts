import { ImageResponse } from '@vercel/og';
import { parseScore, scoreCard } from './_lib/scoreCard.js';

// GET /api/score-card?s=14&g=31 -> 1200x630 PNG. Used as og:image by
// /api/s (the share page) so a shared score shows up in the feed itself.
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const score = parseScore(url.searchParams.get('s')) ?? 0;
  const global = parseScore(url.searchParams.get('g'));
  const image = new ImageResponse(scoreCard(score, global) as never, { width: 1200, height: 630 });
  // Same inputs always draw the same card, so let the CDN keep it.
  image.headers.set('Cache-Control', 'public, max-age=86400, s-maxage=31536000, immutable');
  return image;
}
