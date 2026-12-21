import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const rpc = vi.fn();
const getSession = vi.fn();
vi.mock('../../lib/supabase', () => ({
  ensureAnonymousSession: vi.fn(async () => 'user-1'),
  supabase: {
    rpc: (...args: unknown[]) => rpc(...args),
    auth: { getSession: () => getSession() },
  },
}));

import FeedbackDialog from './FeedbackDialog';
import { githubIssueUrl } from '../../lib/feedback';

const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));

beforeEach(() => {
  rpc.mockReset();
  getSession.mockReset().mockResolvedValue({ data: { session: { access_token: 'tok' } } });
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});

describe('FeedbackDialog', () => {
  test('stores the message, then asks the API to email it', async () => {
    rpc.mockResolvedValue({ data: '11111111-1111-1111-1111-111111111111', error: null });
    render(<FeedbackDialog open onOpenChange={() => {}} />);

    await userEvent.click(screen.getByRole('radio', { name: 'Bug' }));
    await userEvent.type(screen.getByLabelText('Message'), 'Run button does nothing');
    await userEvent.type(screen.getByLabelText(/email/i), 'me@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send feedback' }));

    expect(await screen.findByText('Thank you!')).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('submit_feedback', expect.objectContaining({
      p_kind: 'bug',
      p_message: 'Run button does nothing',
      p_email: 'me@example.com',
    }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/feedback');
    expect(JSON.parse(init.body as string)).toEqual({ id: '11111111-1111-1111-1111-111111111111' });
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  test('says so when rate limited, and keeps the message', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'rate limited' } });
    render(<FeedbackDialog open onOpenChange={() => {}} />);
    await userEvent.type(screen.getByLabelText('Message'), 'hello');
    await userEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/a lot of feedback/i);
    expect(screen.getByLabelText('Message')).toHaveValue('hello');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('send is disabled until there is a message', () => {
    render(<FeedbackDialog open onOpenChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Send feedback' })).toBeDisabled();
  });

  test('offers a prefilled GitHub issue', () => {
    const url = new URL(githubIssueUrl('bug', 'Crash on save\nmore detail', 'https://codeshare.in/code/abc'));
    expect(url.origin + url.pathname).toBe('https://github.com/deepanshushukla/codeshare/issues/new');
    expect(url.searchParams.get('title')).toBe('Crash on save');
    expect(url.searchParams.get('labels')).toBe('bug');
    expect(url.searchParams.get('body')).toContain('Page: https://codeshare.in/code/abc');
  });
});

describe('FeedbackDialog in report mode', () => {
  test('sends a tagged report with the room URL and no GitHub link', async () => {
    rpc.mockResolvedValue({ data: '22222222-2222-2222-2222-222222222222', error: null });
    window.history.pushState({}, '', '/code/suspicious1');
    render(<FeedbackDialog open mode="report" onOpenChange={() => {}} />);

    expect(screen.getByText('Report this room')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByText(/open an issue on github/i)).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/what’s wrong/i), 'fake Google login');
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText('Thank you!')).toBeInTheDocument();

    const args = rpc.mock.calls[0][1] as Record<string, string>;
    expect(args.p_kind).toBe('other');
    expect(args.p_message).toMatch(/^\[Room report\] http:\/\/localhost(:\d+)?\/code\/suspicious1\n\nfake Google login$/);
  });
});
