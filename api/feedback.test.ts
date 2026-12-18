import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { POST, buildEmail } from './feedback.js';

const ID = '11111111-1111-1111-1111-111111111111';
const row = {
  kind: 'bug',
  message: 'It <broke>\nsecond line',
  email: 'me@example.com',
  page_url: 'https://codeshare.in/code/abc',
  user_agent: 'UA',
  created_at: '2026-12-18T00:00:00Z',
};
const req = (body: unknown, auth = 'Bearer user-jwt') =>
  new Request('https://codeshare.in/api/feedback', {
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

test('claims the row with the caller token and emails it via Resend', async () => {
  fetchMock
    .mockResolvedValueOnce(new Response(JSON.stringify([row]), { status: 200 }))
    .mockResolvedValueOnce(new Response('{}', { status: 200 }));
  const res = await POST(req({ id: ID }));
  expect(res.status).toBe(200);

  const [claimUrl, claimInit] = fetchMock.mock.calls[0];
  expect(claimUrl).toBe('https://db.example/rest/v1/rpc/claim_feedback_notice');
  expect(claimInit.headers.Authorization).toBe('Bearer user-jwt');
  expect(JSON.parse(claimInit.body)).toEqual({ p_id: ID });

  const [sendUrl, sendInit] = fetchMock.mock.calls[1];
  expect(sendUrl).toBe('https://api.resend.com/emails');
  const mail = JSON.parse(sendInit.body);
  expect(mail.to).toEqual(['owner@example.com']);
  expect(mail.reply_to).toBe('me@example.com');
  expect(mail.subject).toBe('[CodeShare Bug] It <broke>…');
  expect(mail.html).toContain('It &#60;broke&#62;');
});

test('sends nothing when the row was already claimed or is not theirs', async () => {
  fetchMock.mockResolvedValueOnce(new Response('[]', { status: 200 }));
  const res = await POST(req({ id: ID }));
  expect(res.status).toBe(204);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('rejects missing auth and malformed ids without touching the network', async () => {
  expect((await POST(req({ id: ID }, ''))).status).toBe(401);
  expect((await POST(req({ id: 'nope' }))).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});

test('is a no-op when email is not configured', async () => {
  vi.stubEnv('RESEND_API_KEY', '');
  expect((await POST(req({ id: ID }))).status).toBe(204);
  expect(fetchMock).not.toHaveBeenCalled();
});

test('anonymous feedback is labelled as such in the email', () => {
  const { text } = buildEmail({ ...row, email: null });
  expect(text).toContain('From: anonymous');
});
