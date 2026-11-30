import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  signUpWithEmail,
  verifySignupOtp,
  loginWithPassword,
  requestPasswordReset,
  verifyPasswordResetOtp,
  setNewPassword as setNewPasswordRequest,
  loginWithOAuth,
  loginWithGoogleIdToken,
  type OAuthProvider,
} from '../../lib/supabase';
import { renderGoogleButton } from '../../lib/googleIdentity';
import styles from './AuthModal.module.scss';

type Mode = 'login' | 'signup' | 'forgot';

// Against the local Supabase CLI stack no email ever leaves the machine:
// every auth email (signup and reset codes) is caught by Mailpit. Without
// saying so, "I never got the code" is the first thing anyone hits locally.
const LOCAL_MAILBOX_URL =
  import.meta.env.DEV && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(import.meta.env.VITE_SUPABASE_URL ?? '')
    ? 'http://127.0.0.1:54324'
    : null;
type Step = 'form' | 'otp' | 'reset';

export type AuthModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode?: 'login' | 'signup';
  // Which flow finished. Signup converts the anonymous user in place; login
  // switches to another account, moving the anonymous user's rooms over (see
  // loginWithPassword) -- `claimedRoomIds` says which rooms moved.
  onSuccess?: (how: 'login' | 'signup' | 'reset', details?: { claimedRoomIds: string[] }) => void;
  // The room whose Private switch opened this modal. If the visitor logs in
  // instead of signing up, that room goes private as part of the handover.
  makePrivateRoomId?: string;
};

/**
 * One modal covering three auth flows -- log in, sign up (with OTP email
 * verification), and forgot/reset password (also OTP-based) -- all against
 * the thin wrappers in `lib/supabase.ts`. Follows `ThemeDrawer`'s controlled
 * Dialog.Root/Portal/Content convention, adapted to this component's own
 * `open`/`onOpenChange` prop pair (its locked interface -- see the task
 * brief -- since `AccessDenied`, `AccountMenu`, and `Landing` all render it).
 *
 * `mode` picks the flow (seeded from `initialMode`; `'forgot'` is reached
 * only via the in-modal "Forgot password?" link, never via the prop) and
 * `step` picks where within that flow the user is. Every transition between
 * steps clears `errorMessage` so a stale error from a previous step never
 * lingers; an error on the *current* step's submit sets it and leaves
 * `mode`/`step` untouched, so the user retries in place rather than bouncing
 * back to the first step.
 */
export default function AuthModal({ open, onOpenChange, initialMode = 'login', onSuccess, makePrivateRoomId }: AuthModalProps) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [step, setStep] = useState<Step>('form');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fieldId = useId();

  // Reopening the modal (without a full remount -- consumers hold it mounted
  // and just flip `open`, same as ThemeDrawer's callers) starts the chosen
  // flow fresh rather than resuming wherever a previous session left off
  // (mid-OTP, a stale error, typed-but-abandoned fields).
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current) {
      setMode(initialMode);
      setStep('form');
      setEmail('');
      setPassword('');
      setCode('');
      setNewPassword('');
      setErrorMessage(null);
    setNotice(null);
    }
    wasOpen.current = open;
  }, [open, initialMode]);

  function goToForgotPassword(): void {
    setErrorMessage(null);
    setNotice(null);
    setMode('forgot');
    setStep('form');
  }

  function goToSignup(): void {
    setErrorMessage(null);
    setNotice(null);
    setMode('signup');
    setStep('form');
  }

  function backToLogin(): void {
    setErrorMessage(null);
    setNotice(null);
    setMode('login');
    setStep('form');
  }

  async function handleLoginSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setErrorMessage(null);
    setNotice(null);
    setSubmitting(true);
    const { error, claimedRoomIds } = await loginWithPassword(email, password, { makePrivateRoomId });
    setSubmitting(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    onSuccess?.('login', { claimedRoomIds });
    onOpenChange(false);
  }

  // Google/GitHub need no password or OTP: the provider vouches for the email.
  // On success the browser leaves for the provider and comes back with a
  // session, so there is nothing to do here but surface a failure to start.
  async function handleOAuth(provider: OAuthProvider): Promise<void> {
    setErrorMessage(null);
    setNotice(null);
    setSubmitting(true);
    const { error } = await loginWithOAuth(provider, { makePrivateRoomId });
    if (error) {
      setSubmitting(false);
      setErrorMessage(error.message);
    }
  }

  // Google's ID token from its own button (see googleIdentity.ts): no page
  // reload, so the login (and room handover) completes right here.
  async function handleGoogleCredential(idToken: string, rawNonce: string): Promise<void> {
    setErrorMessage(null);
    setNotice(null);
    setSubmitting(true);
    const { error, claimedRoomIds } = await loginWithGoogleIdToken(idToken, rawNonce, { makePrivateRoomId });
    setSubmitting(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    onSuccess?.('login', { claimedRoomIds });
    onOpenChange(false);
  }
  const handleGoogleCredentialRef = useRef(handleGoogleCredential);
  handleGoogleCredentialRef.current = handleGoogleCredential;

  // Our own "Continue with Google" button is always what's on screen, styled
  // like GitHub's. Google's official button, once its script loads, is laid
  // over it nearly transparent, so the click reaches Google (popup on
  // codeshare.in's origin -> ID token). Showing Google's button itself
  // stuttered: on every open it first painted a generic button, then animated
  // to "Continue as <name>" inside its own iframe, which we can't control.
  // If the script never loads (e.g. blocked), our button underneath starts
  // the redirect flow instead.
  // A callback ref (state), not useRef: the dialog content mounts after this
  // component's first effects, so the effect must re-run once the slot exists.
  const [googleSlot, setGoogleSlot] = useState<HTMLDivElement | null>(null);
  const [googleButton, setGoogleButton] = useState<'loading' | 'ready' | 'failed'>('loading');
  const showOAuth = step === 'form' && mode !== 'forgot';
  useEffect(() => {
    const slot = googleSlot;
    if (!open || !showOAuth || !slot) return;
    let cancelled = false;
    setGoogleButton((state) => (state === 'failed' ? state : 'loading'));
    renderGoogleButton(
      slot,
      { theme: 'outline', width: Math.min(400, Math.max(200, Math.round(slot.clientWidth) || 320)) },
      (idToken, rawNonce) => void handleGoogleCredentialRef.current(idToken, rawNonce),
    )
      .then(() => {
        if (!cancelled) setGoogleButton('ready');
      })
      .catch((error: unknown) => {
        console.warn('codeshare: Google button unavailable, using redirect sign-in', error);
        if (!cancelled) setGoogleButton('failed');
      });
    return () => {
      cancelled = true;
    };
  }, [open, showOAuth, googleSlot]);
  const googleOverlayActive = googleButton === 'ready';

  const oauthButtons = (
    <>
      <div className={styles.oauth}>
        <div className={styles.googleWrap} data-busy={submitting || undefined}>
          <button
            type="button"
            className={styles.oauthButton}
            onClick={() => void handleOAuth('google')}
            disabled={submitting}
            // While Google's button sits on top it takes the clicks and the
            // keyboard focus; this one is then only the visible face.
            tabIndex={googleOverlayActive ? -1 : undefined}
            aria-hidden={googleOverlayActive || undefined}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.09 3.57-5.16 3.57-8.81z" />
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.92l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24z" />
            <path fill="#FBBC05" d="M5.29 14.28A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.28v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l4-3.1z" />
            <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.43-3.43A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.29 6.62l4 3.1C6.23 6.88 8.88 4.77 12 4.77z" />
          </svg>
            Continue with Google
          </button>
          <div
            ref={setGoogleSlot}
            className={styles.googleOverlay}
            data-state={googleButton}
            hidden={googleButton === 'failed'}
          />
        </div>
        <button type="button" className={styles.oauthButton} onClick={() => void handleOAuth('github')} disabled={submitting}>
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
            <path d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57v-2.23c-3.34.73-4.03-1.42-4.03-1.42-.55-1.39-1.33-1.76-1.33-1.76-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.8 1.3 3.49 1 .1-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.1-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22v3.29c0 .31.21.69.82.57A12 12 0 0 0 12 .3" />
          </svg>
          Continue with GitHub
        </button>
      </div>
      <div className={styles.divider}><span>or use email</span></div>
    </>
  );

  async function handleSignupSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setErrorMessage(null);
    setNotice(null);
    setSubmitting(true);
    const { error } = await signUpWithEmail(email, password);
    setSubmitting(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    setStep('otp');
  }

  // Codes expire (otp_expiry) and emails get lost; re-running the request
  // that sent the code is all a resend needs -- for signup that is the same
  // signUpWithEmail call (anonymous conversion re-sends the email-change
  // code), for a reset the same resetPasswordForEmail.
  async function handleResendCode(): Promise<void> {
    setErrorMessage(null);
    setNotice(null);
    setSubmitting(true);
    const { error } = mode === 'signup' ? await signUpWithEmail(email, password) : await requestPasswordReset(email);
    setSubmitting(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    setCode('');
    setNotice(`New code sent to ${email}.`);
  }

  const codeHelp = (
    <>
      {notice && <p className={styles.notice}>{notice}</p>}
      {LOCAL_MAILBOX_URL && (
        <p className={styles.hint}>
          Running locally: emails don&rsquo;t go to a real inbox. Find the code in Mailpit at{' '}
          <a href={LOCAL_MAILBOX_URL} target="_blank" rel="noreferrer">
            {LOCAL_MAILBOX_URL.replace(/^https?:\/\//, '')}
          </a>
          .
        </p>
      )}
    </>
  );

  const resendLink = (
    <button type="button" className={styles.linkButton} onClick={handleResendCode} disabled={submitting}>
      Resend code
    </button>
  );

  async function handleVerifySignupOtp(event: FormEvent): Promise<void> {
    event.preventDefault();
    setErrorMessage(null);
    setNotice(null);
    setSubmitting(true);
    const { error } = await verifySignupOtp(email, code);
    setSubmitting(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    onSuccess?.('signup');
    onOpenChange(false);
  }

  async function handleRequestPasswordReset(event: FormEvent): Promise<void> {
    event.preventDefault();
    setErrorMessage(null);
    setNotice(null);
    setSubmitting(true);
    const { error } = await requestPasswordReset(email);
    setSubmitting(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    setStep('reset');
  }

  async function handleResetPassword(event: FormEvent): Promise<void> {
    event.preventDefault();
    setErrorMessage(null);
    setNotice(null);
    setSubmitting(true);
    const { error: otpError } = await verifyPasswordResetOtp(email, code);
    if (otpError) {
      setSubmitting(false);
      setErrorMessage(otpError.message);
      return;
    }
    const { error: passwordError } = await setNewPasswordRequest(newPassword);
    setSubmitting(false);
    if (passwordError) {
      setErrorMessage(passwordError.message);
      return;
    }
    onSuccess?.('reset');
    onOpenChange(false);
  }

  const title =
    mode === 'login' ? 'Log in'
    : mode === 'signup' ? (step === 'otp' ? 'Verify your email' : 'Sign up')
    : step === 'reset' ? 'Reset password'
    : 'Forgot password';

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.content} aria-describedby={undefined}>
          <div className={styles.header}>
            <Dialog.Title className={styles.title}>{title}</Dialog.Title>
            <Dialog.Close className={styles.close} aria-label="Close">
              <svg width="14" height="14" viewBox="0 0 24 24" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' }}>
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </Dialog.Close>
          </div>

          {mode === 'login' && (
            <form className={styles.form} onSubmit={handleLoginSubmit}>
              {oauthButtons}
              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${fieldId}-email`}>Email</label>
                <input
                  id={`${fieldId}-email`}
                  className={styles.input}
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${fieldId}-password`}>Password</label>
                <input
                  id={`${fieldId}-password`}
                  className={styles.input}
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </div>
              {errorMessage && <p className={styles.error}>{errorMessage}</p>}
              <button type="submit" className={styles.submit} disabled={submitting}>Log in</button>
              <div className={styles.linkRow}>
                <button type="button" className={styles.linkButton} onClick={goToSignup}>New here? Create an account</button>
                <button type="button" className={styles.linkButton} onClick={goToForgotPassword}>Forgot password?</button>
              </div>
            </form>
          )}

          {mode === 'signup' && step === 'form' && (
            <form className={styles.form} onSubmit={handleSignupSubmit}>
              {oauthButtons}
              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${fieldId}-email`}>Email</label>
                <input
                  id={`${fieldId}-email`}
                  className={styles.input}
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${fieldId}-password`}>Password</label>
                <input
                  id={`${fieldId}-password`}
                  className={styles.input}
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </div>
              {errorMessage && <p className={styles.error}>{errorMessage}</p>}
              <button type="submit" className={styles.submit} disabled={submitting}>Sign up</button>
              <div className={styles.linkRow}>
                <button type="button" className={styles.linkButton} onClick={backToLogin}>Already have an account? Log in</button>
              </div>
            </form>
          )}

          {mode === 'signup' && step === 'otp' && (
            <form className={styles.form} onSubmit={handleVerifySignupOtp}>
              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${fieldId}-email`}>Email</label>
                <input id={`${fieldId}-email`} className={styles.input} type="email" value={email} disabled readOnly />
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${fieldId}-code`}>Code</label>
                <input
                  id={`${fieldId}-code`}
                  className={styles.input}
                  type="text"
                  inputMode="numeric"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  required
                />
              </div>
              {errorMessage && <p className={styles.error}>{errorMessage}</p>}
              {codeHelp}
              <button type="submit" className={styles.submit} disabled={submitting}>Verify</button>
              <div className={styles.linkRow}>{resendLink}</div>
            </form>
          )}

          {mode === 'forgot' && step === 'form' && (
            <form className={styles.form} onSubmit={handleRequestPasswordReset}>
              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${fieldId}-email`}>Email</label>
                <input
                  id={`${fieldId}-email`}
                  className={styles.input}
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </div>
              {errorMessage && <p className={styles.error}>{errorMessage}</p>}
              <button type="submit" className={styles.submit} disabled={submitting}>Send code</button>
              <div className={styles.linkRow}>
                <button type="button" className={styles.linkButton} onClick={backToLogin}>Back to log in</button>
              </div>
            </form>
          )}

          {mode === 'forgot' && step === 'reset' && (
            <form className={styles.form} onSubmit={handleResetPassword}>
              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${fieldId}-code`}>Code</label>
                <input
                  id={`${fieldId}-code`}
                  className={styles.input}
                  type="text"
                  inputMode="numeric"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  required
                />
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${fieldId}-new-password`}>New password</label>
                <input
                  id={`${fieldId}-new-password`}
                  className={styles.input}
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  required
                />
              </div>
              {errorMessage && <p className={styles.error}>{errorMessage}</p>}
              {codeHelp}
              <button type="submit" className={styles.submit} disabled={submitting}>Reset password</button>
              <div className={styles.linkRow}>
                {resendLink}
                <button type="button" className={styles.linkButton} onClick={backToLogin}>Back to log in</button>
              </div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
