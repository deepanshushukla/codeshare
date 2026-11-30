// Google Identity Services ("Sign in with Google" button).
//
// Why not supabase.auth.signInWithOAuth('google')? That redirect flow sends
// Google back to <project>.supabase.co, so Google's consent screen reads
// "continue to xbfkwyvgqskjhgwaahty.supabase.co" -- which looks like phishing.
// With GIS the popup runs on codeshare.in's own origin, Google hands the page
// an ID token, and supabase.auth.signInWithIdToken exchanges it for a session.
// The redirect flow is kept only as a fallback if this script can't load.

export const GOOGLE_CLIENT_ID: string =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ??
  '481297731190-eac8547n4q7b2nturgcdhc5oc8uha37m.apps.googleusercontent.com';

const GIS_SRC = 'https://accounts.google.com/gsi/client';

type CredentialResponse = { credential: string };

export type GoogleButtonOptions = {
  theme: 'outline' | 'filled_black';
  width: number;
};

type GoogleAccountsId = {
  initialize(config: {
    client_id: string;
    callback: (response: CredentialResponse) => void;
    nonce: string;
    use_fedcm_for_button?: boolean;
  }): void;
  renderButton(
    parent: HTMLElement,
    options: GoogleButtonOptions & { type: 'standard'; size: 'large'; text: 'continue_with'; shape: 'rectangular'; logo_alignment: 'center' },
  ): void;
};

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleAccountsId } };
  }
}

let loading: Promise<GoogleAccountsId> | null = null;

/** Loads the GIS script once; rejects if it is blocked or fails (callers fall back to the redirect flow). */
export function loadGoogleIdentity(): Promise<GoogleAccountsId> {
  const ready = window.google?.accounts?.id;
  if (ready) return Promise.resolve(ready);
  if (loading) return loading;
  loading = new Promise<GoogleAccountsId>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => {
      const id = window.google?.accounts?.id;
      if (id) resolve(id);
      else reject(new Error('Google Identity Services did not initialise'));
    };
    script.onerror = () => reject(new Error('Google Identity Services failed to load'));
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    loading = null; // allow a retry on the next modal open
    throw error;
  });
  return loading;
}

/**
 * A fresh nonce pair: Google embeds the SHA-256 `hashed` value in the ID
 * token, and Supabase is given the `raw` value to check it against, so a
 * stolen token can't be replayed into another sign-in.
 */
export async function createNonce(): Promise<{ raw: string; hashed: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const raw = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return { raw, hashed };
}

/**
 * Renders Google's official button into `parent`; `onCredential` receives the
 * ID token plus the raw nonce it was issued for.
 */
export async function renderGoogleButton(
  parent: HTMLElement,
  options: GoogleButtonOptions,
  onCredential: (idToken: string, rawNonce: string) => void,
): Promise<void> {
  const [id, nonce] = await Promise.all([loadGoogleIdentity(), createNonce()]);
  id.initialize({
    client_id: GOOGLE_CLIENT_ID,
    callback: (response) => onCredential(response.credential, nonce.raw),
    nonce: nonce.hashed,
    use_fedcm_for_button: true,
  });
  parent.replaceChildren();
  id.renderButton(parent, {
    ...options,
    type: 'standard',
    size: 'large',
    text: 'continue_with',
    shape: 'rectangular',
    logo_alignment: 'center',
  });
  await iframePainted(parent);
}

// renderButton returns before Google's iframe has loaded its content (which
// first paints a generic button, then the personalised "Continue as …" one).
// Resolve once it has loaded -- capped, so a slow iframe never hides the
// button for long -- letting the caller reveal it without a visible swap.
function iframePainted(parent: HTMLElement, maxWaitMs = 1500): Promise<void> {
  const iframe = parent.querySelector('iframe');
  if (!iframe) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      // one extra frame for the iframe's first paint
      requestAnimationFrame(() => resolve());
    };
    const timer = setTimeout(done, maxWaitMs);
    iframe.addEventListener('load', done, { once: true });
  });
}
