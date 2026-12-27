import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { POST, buildGalleryEmail } from './gallery-notify.js';

const ID = '0123456789abcdef';
const row = { id: ID, title: 'Snake <3', session_type: 'web', submitted_at: '2026-12-27T00:00:00Z' };
const req = (body: unknown, auth = 'Bearer user-jwt') =>
  new Request('https://codeshare.in/api/gallery-notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) },
    body: JSON.stringify(body),
  });

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('FEEDBACK_TO', 'owner@example.com');
  vi.stubEnv('SUPABASE_URL', 'https://db.example');
  vi.stubEnv('SUPABASE_ANON_KEY', 'anon');
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test('claims with the caller token, then emails review links', async () => {
  fetchMock
    .mockResolvedValueOnce(new Response(JSON.stringify([row]), { status: 200 }))
    .mockResolvedValueOnce(new Response('{}', { status: 200 }));
  const res = await POST(req({ id: ID }));
  expect(res.status).toBe(200);
  const [claimUrl, claimInit] = fetchMock.mock.calls[0];
  expect(claimUrl).toBe('https://db.example/rest/v1/rpc/claim_gallery_notice');
  expect(claimInit.headers.Authorization).toBe('Bearer user-jwt');
  const email = JSON.parse(fetchMock.mock.calls[1][1].body);
  expect(email.to).toEqual(['owner@example.com']);
  expect(email.text).toContain(`https://codeshare.in/review/${ID}`);
});

test('sends nothing when the claim returns no row', async () => {
  fetchMock.mockResolvedValueOnce(new Response('[]', { status: 200 }));
  const res = await POST(req({ id: ID }));
  expect(res.status).toBe(204);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('rejects a missing token and a malformed id', async () => {
  expect((await POST(req({ id: ID }, ''))).status).toBe(401);
  expect((await POST(req({ id: '../x' }))).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});

test('escapes the title in the html', () => {
  const { html, subject } = buildGalleryEmail(row);
  expect(html).not.toContain('Snake <3');
  expect(html).toContain('Snake &#60;3');
  expect(subject).toContain('Snake <3');
});
