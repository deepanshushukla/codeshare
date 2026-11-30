import { describe, expect, test, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AuthModal from './AuthModal';
import {
  signUpWithEmail, verifySignupOtp, loginWithPassword, loginWithOAuth, loginWithGoogleIdToken,
  requestPasswordReset, verifyPasswordResetOtp, setNewPassword,
  resetSupabaseMock,
} from '../../test/supabaseMock';

vi.mock('../../lib/supabase', () => import('../../test/supabaseMock'));

// Google's button script can't load in jsdom; by default it "fails", which is
// exactly the fallback path (our own redirect button). Tests that need the
// real button resolve it and capture the credential callback.
type OnCredential = (idToken: string, rawNonce: string) => void;
const renderGoogleButton = vi.fn(
  async (_slot: HTMLElement, _options: unknown, _onCredential: OnCredential): Promise<void> => {
    throw new Error('GIS unavailable in tests');
  },
);
vi.mock('../../lib/googleIdentity', () => ({
  renderGoogleButton: (...args: Parameters<typeof renderGoogleButton>) => renderGoogleButton(...args),
}));

beforeEach(() => {
  resetSupabaseMock();
  renderGoogleButton.mockClear();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('AuthModal', () => {
  test('login: submitting email+password calls loginWithPassword and onSuccess', async () => {
    const onSuccess = vi.fn();
    render(<AuthModal open onOpenChange={() => {}} initialMode="login" onSuccess={onSuccess} />);
    await userEvent.type(screen.getByLabelText(/email/i), 'a@b.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: /log in/i }));
    expect(loginWithPassword).toHaveBeenCalledWith('a@b.com', 'secret123', { makePrivateRoomId: undefined });
    expect(onSuccess).toHaveBeenCalled();
  });

  test('login from a room\'s Private switch hands that room over and reports which rooms moved', async () => {
    loginWithPassword.mockResolvedValueOnce({ error: null, claimedRoomIds: ['room1'] });
    const onSuccess = vi.fn();
    render(<AuthModal open onOpenChange={() => {}} initialMode="login" onSuccess={onSuccess} makePrivateRoomId="room1" />);
    await userEvent.type(screen.getByLabelText(/email/i), 'a@b.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: /log in/i }));
    expect(loginWithPassword).toHaveBeenCalledWith('a@b.com', 'secret123', { makePrivateRoomId: 'room1' });
    expect(onSuccess).toHaveBeenCalledWith('login', { claimedRoomIds: ['room1'] });
  });

  test('login: a rejected loginWithPassword shows its error message and does not call onSuccess', async () => {
    loginWithPassword.mockResolvedValueOnce({ error: { message: 'Invalid login credentials' }, claimedRoomIds: [] });
    const onSuccess = vi.fn();
    render(<AuthModal open onOpenChange={() => {}} initialMode="login" onSuccess={onSuccess} />);
    await userEvent.type(screen.getByLabelText(/email/i), 'a@b.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: /log in/i }));
    expect(await screen.findByText(/invalid login credentials/i)).toBeInTheDocument();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  test('signup: email+password then a correct OTP calls signUpWithEmail, verifySignupOtp, and onSuccess', async () => {
    const onSuccess = vi.fn();
    render(<AuthModal open onOpenChange={() => {}} initialMode="signup" onSuccess={onSuccess} />);
    await userEvent.type(screen.getByLabelText(/email/i), 'new@b.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: /sign up/i }));
    expect(signUpWithEmail).toHaveBeenCalledWith('new@b.com', 'secret123');
    await userEvent.type(await screen.findByLabelText(/code/i), '123456');
    await userEvent.click(screen.getByRole('button', { name: /verify/i }));
    expect(verifySignupOtp).toHaveBeenCalledWith('new@b.com', '123456');
    expect(onSuccess).toHaveBeenCalled();
  });

  test('signup: a wrong OTP shows an error and lets the user retry without closing', async () => {
    verifySignupOtp.mockResolvedValueOnce({ error: { message: 'Token has expired or is invalid' } });
    render(<AuthModal open onOpenChange={() => {}} initialMode="signup" />);
    await userEvent.type(screen.getByLabelText(/email/i), 'new@b.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: /sign up/i }));
    await userEvent.type(await screen.findByLabelText(/code/i), '000000');
    await userEvent.click(screen.getByRole('button', { name: /verify/i }));
    expect(await screen.findByText(/token has expired or is invalid/i)).toBeInTheDocument();
    expect(await screen.findByLabelText(/code/i)).toBeInTheDocument();
  });

  test('forgot password: email, then code+new password calls requestPasswordReset, verifyPasswordResetOtp, setNewPassword, and onSuccess', async () => {
    const onSuccess = vi.fn();
    render(<AuthModal open onOpenChange={() => {}} initialMode="login" onSuccess={onSuccess} />);
    await userEvent.click(screen.getByRole('button', { name: /forgot password/i }));
    await userEvent.type(screen.getByLabelText(/email/i), 'a@b.com');
    await userEvent.click(screen.getByRole('button', { name: /send code/i }));
    expect(requestPasswordReset).toHaveBeenCalledWith('a@b.com');
    await userEvent.type(await screen.findByLabelText(/code/i), '123456');
    await userEvent.type(screen.getByLabelText(/new password/i), 'newsecret123');
    await userEvent.click(screen.getByRole('button', { name: /reset password/i }));
    expect(verifyPasswordResetOtp).toHaveBeenCalledWith('a@b.com', '123456');
    expect(setNewPassword).toHaveBeenCalledWith('newsecret123');
    expect(onSuccess).toHaveBeenCalled();
  });
  test('login: links to signup for visitors without an account, and signup links back', async () => {
    render(<AuthModal open onOpenChange={() => {}} initialMode="login" />);
    await userEvent.click(screen.getByRole('button', { name: /create an account/i }));
    expect(screen.getByRole('heading', { name: /sign up/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^sign up$/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /already have an account/i }));
    expect(screen.getByRole('heading', { name: /log in/i })).toBeInTheDocument();
  });
  test('onSuccess reports which flow finished, so callers can tell a signup from a login', async () => {
    const onSuccess = vi.fn();
    const { unmount } = render(<AuthModal open onOpenChange={() => {}} initialMode="signup" onSuccess={onSuccess} />);
    await userEvent.type(screen.getByLabelText(/email/i), 'new@b.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: /^sign up$/i }));
    await userEvent.type(await screen.findByLabelText(/code/i), '123456');
    await userEvent.click(screen.getByRole('button', { name: /verify/i }));
    expect(onSuccess).toHaveBeenLastCalledWith('signup');
    unmount();

    render(<AuthModal open onOpenChange={() => {}} initialMode="login" onSuccess={onSuccess} />);
    await userEvent.type(screen.getByLabelText(/email/i), 'a@b.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: /^log in$/i }));
    expect(onSuccess).toHaveBeenLastCalledWith('login', { claimedRoomIds: [] });
  });
  test('signup code step: "Resend code" sends a fresh code and says so', async () => {
    render(<AuthModal open onOpenChange={() => {}} initialMode="signup" />);
    await userEvent.type(screen.getByLabelText(/email/i), 'new@b.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: /^sign up$/i }));
    await screen.findByLabelText(/code/i);
    await userEvent.click(screen.getByRole('button', { name: /resend code/i }));
    expect(signUpWithEmail).toHaveBeenCalledTimes(2);
    expect(await screen.findByText(/new code sent to new@b\.com/i)).toBeInTheDocument();
  });

  test('reset code step: "Resend code" requests another reset code', async () => {
    render(<AuthModal open onOpenChange={() => {}} initialMode="login" />);
    await userEvent.click(screen.getByRole('button', { name: /forgot password/i }));
    await userEvent.type(screen.getByLabelText(/email/i), 'a@b.com');
    await userEvent.click(screen.getByRole('button', { name: /send code/i }));
    await screen.findByLabelText(/new password/i);
    await userEvent.click(screen.getByRole('button', { name: /resend code/i }));
    expect(requestPasswordReset).toHaveBeenCalledTimes(2);
  });

  test('in local development, the code step says where the email actually went', async () => {
    render(<AuthModal open onOpenChange={() => {}} initialMode="signup" />);
    await userEvent.type(screen.getByLabelText(/email/i), 'new@b.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: /^sign up$/i }));
    await screen.findByLabelText(/code/i);
    expect(screen.getByText(/127\.0\.0\.1:54324/)).toBeInTheDocument();
  });

  test('opens on sign-in by default, with Google and GitHub alongside email', async () => {
    render(<AuthModal open onOpenChange={() => {}} />);
    expect(screen.getByRole('heading', { name: /log in/i })).toBeInTheDocument();
    // Our own Google button is only the fallback: it appears once Google's fails to load.
    expect(await screen.findByRole('button', { name: /continue with google/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continue with github/i })).toBeInTheDocument();
  });

  test('Google/GitHub start OAuth directly -- no password, no OTP step', async () => {
    const { unmount } = render(<AuthModal open onOpenChange={() => {}} initialMode="login" makePrivateRoomId="room9" />);
    await screen.findByRole('button', { name: /continue with google/i });
    await userEvent.click(screen.getByRole('button', { name: /continue with github/i }));
    expect(loginWithOAuth).toHaveBeenCalledWith('github', { makePrivateRoomId: 'room9' });
    // The browser is leaving for the provider: no code step, buttons locked.
    expect(screen.queryByLabelText(/^code$/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continue with google/i })).toBeDisabled();
    unmount();

    render(<AuthModal open onOpenChange={() => {}} initialMode="signup" />);
    await userEvent.click(await screen.findByRole('button', { name: /continue with google/i }));
    expect(loginWithOAuth).toHaveBeenLastCalledWith('google', { makePrivateRoomId: undefined });
  });

  test("Google's own button signs in from its ID token, hands the room over and closes -- no redirect", async () => {
    let onCredential: OnCredential | undefined;
    renderGoogleButton.mockImplementationOnce(async (slot, _options, callback) => {
      onCredential = callback;
      slot.append(Object.assign(document.createElement('div'), { textContent: 'Google button' }));
    });
    loginWithGoogleIdToken.mockResolvedValueOnce({ error: null, claimedRoomIds: ['room9'] });
    const onSuccess = vi.fn();
    const onOpenChange = vi.fn();
    render(<AuthModal open onOpenChange={onOpenChange} onSuccess={onSuccess} makePrivateRoomId="room9" />);

    // Once Google's button is in, our redirect fallback goes away.
    await waitFor(() => expect(screen.queryByRole('button', { name: /continue with google/i })).not.toBeInTheDocument());
    expect(screen.getByText('Google button')).toBeVisible();

    await act(async () => onCredential!('id-token', 'raw-nonce'));

    expect(loginWithGoogleIdToken).toHaveBeenCalledWith('id-token', 'raw-nonce', { makePrivateRoomId: 'room9' });
    expect(onSuccess).toHaveBeenCalledWith('login', { claimedRoomIds: ['room9'] });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(loginWithOAuth).not.toHaveBeenCalled();
  });

  test('a rejected Google ID token is shown in the modal', async () => {
    let onCredential: OnCredential | undefined;
    renderGoogleButton.mockImplementationOnce(async (_slot, _options, callback) => {
      onCredential = callback;
    });
    loginWithGoogleIdToken.mockResolvedValueOnce({ error: { message: 'Nonces mismatch' }, claimedRoomIds: [] });
    const onOpenChange = vi.fn();
    render(<AuthModal open onOpenChange={onOpenChange} />);
    await waitFor(() => expect(onCredential).toBeDefined());

    await act(async () => onCredential!('id-token', 'raw-nonce'));

    expect(await screen.findByText(/nonces mismatch/i)).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  test("our Google button is on screen from the first frame; once Google's loads it is laid over it and takes the click", async () => {
    let finish: (() => void) | undefined;
    renderGoogleButton.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<AuthModal open onOpenChange={() => {}} />);
    await waitFor(() => expect(renderGoogleButton).toHaveBeenCalled());
    const overlay = renderGoogleButton.mock.calls[0][0];

    // Loading: our button is the real, clickable one; the overlay is inert.
    expect(screen.getByRole('button', { name: /continue with google/i })).toBeVisible();
    expect(overlay).toHaveAttribute('data-state', 'loading');

    await act(async () => finish!());

    // Ready: nothing visible changes, but our button steps back (no tab stop,
    // hidden from assistive tech) so Google's button gets click and focus.
    expect(overlay).toHaveAttribute('data-state', 'ready');
    expect(screen.queryByRole('button', { name: /continue with google/i })).not.toBeInTheDocument();
    const face = screen.getByText('Continue with Google').closest('button')!;
    expect(face).toHaveAttribute('tabindex', '-1');
    expect(face).toBeVisible();
  });

  test('an OAuth start failure is shown in the modal', async () => {
    loginWithOAuth.mockResolvedValueOnce({ error: { message: 'Unsupported provider: provider is not enabled' } });
    render(<AuthModal open onOpenChange={() => {}} />);
    await userEvent.click(await screen.findByRole('button', { name: /continue with google/i }));
    expect(await screen.findByText(/provider is not enabled/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continue with google/i })).toBeEnabled();
  });
});
