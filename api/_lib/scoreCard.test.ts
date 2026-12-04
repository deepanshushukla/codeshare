import { expect, test } from 'vitest';
import { parseScore } from './scoreCard';
import { GET as sharePage, isCrawler } from '../s.js';

const FB = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';
const CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const req = (url: string, ua: string) => new Request(url, { headers: { 'user-agent': ua } });

test('parseScore only accepts plausible scores', () => {
  expect(parseScore('14')).toBe(14);
  expect(parseScore('0')).toBeNull();
  expect(parseScore('2001')).toBeNull();
  expect(parseScore('12abc')).toBeNull();
  expect(parseScore('<script>')).toBeNull();
  expect(parseScore(null)).toBeNull();
});

test('crawlers get the score card tags and no meta refresh', async () => {
  for (const ua of [FB, 'LinkedInBot/1.0', 'Twitterbot/1.0', 'WhatsApp/2.23', 'Slackbot-LinkExpanding 1.0']) {
    const res = sharePage(req('https://codeshare.in/api/s?score=14&g=31', ua));
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('<meta property="og:image" content="https://codeshare.in/api/score-card?s=14&#38;g=31">');
    expect(html).toContain('I shipped 14 lines on CodeShare. Can you beat me?');
    // Facebook follows a meta refresh, then scrapes the home page instead.
    expect(html).not.toContain('http-equiv="refresh"');
  }
});

test('people are sent straight to the challenge', () => {
  const res = sharePage(req('https://codeshare.in/api/s?score=14&g=31', CHROME));
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toBe('https://codeshare.in/?play=1&beat=14');
});

test('crawler detection', () => {
  expect(isCrawler(FB)).toBe(true);
  expect(isCrawler('meta-externalagent/1.1')).toBe(true);
  expect(isCrawler(null)).toBe(true);
  expect(isCrawler(CHROME)).toBe(false);
  expect(isCrawler('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Teams/24295 Chrome/124 Electron/30')).toBe(false);
  expect(isCrawler('Mozilla/5.0 (iPhone) Mobile/15E148 [FBAN/FBIOS;FBAV/450.0]')).toBe(false); // Facebook's in-app browser
  expect(isCrawler('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148')).toBe(false);
});

test('a junk score just opens the game', () => {
  const res = sharePage(req('https://codeshare.in/api/s?score=nope', CHROME));
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toBe('https://codeshare.in/?play=1');
});
