import { expect, test } from 'vitest';
import { parseScore } from './scoreCard';
import { GET as sharePage } from '../s.js';

test('parseScore only accepts plausible scores', () => {
  expect(parseScore('14')).toBe(14);
  expect(parseScore('0')).toBeNull();
  expect(parseScore('2001')).toBeNull();
  expect(parseScore('12abc')).toBeNull();
  expect(parseScore('<script>')).toBeNull();
  expect(parseScore(null)).toBeNull();
});

test('the share page gives crawlers a score card and sends people to the challenge', async () => {
  const res = sharePage(new Request('https://codeshare.in/api/s?score=14&g=31'));
  const html = await res.text();
  expect(html).toContain('<meta property="og:image" content="https://codeshare.in/api/score-card?s=14&#38;g=31">');
  expect(html).toContain('I shipped 14 lines on CodeShare. Can you beat me?');
  expect(html).toContain('"https://codeshare.in/?play=1&beat=14"');
});

test('a junk score just opens the game', () => {
  const res = sharePage(new Request('https://codeshare.in/api/s?score=nope'));
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toBe('https://codeshare.in/?play=1');
});
