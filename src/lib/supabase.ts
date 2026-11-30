import { createClient } from '@supabase/supabase-js';
import { isSessionType } from '../features/session/sessionType';
import type { SessionType } from '../features/session/sessionType';

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
);

export async function ensureAnonymousSession(): Promise<string> {
  const { data: existing } = await supabase.auth.getSession();
  if (existing.session) {
    return existing.session.user.id;
  }
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.session) {
    throw new Error(`anonymous sign-in failed: ${error?.message ?? 'no session returned'}`);
  }
  return data.session.user.id;
}

async function isAnonymousSession(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  return Boolean(data.session?.user.is_anonymous);
}

// Every visitor already has an anonymous session (ensureAnonymousSession), and
// rooms they create are owned by that anonymous user id. Signing up therefore
// *converts* the anonymous user in place -- updateUser keeps the same id, so
// they keep owning those rooms and can make them private -- rather than
// signUp(), which would mint a brand-new user and orphan them. Supabase sends
// that verification as an email change (template: email_change), so the code
// is verified with type 'email_change'. The session stays anonymous until the
// code is verified, so both calls agree on which path is in use.
export async function signUpWithEmail(email: string, password: string): Promise<{ error: Error | null }> {
  if (await isAnonymousSession()) {
    const { error } = await supabase.auth.updateUser({ email, password });
    return { error };
  }
  const { error } = await supabase.auth.signUp({ email, password });
  return { error };
}

export async function verifySignupOtp(email: string, token: string): Promise<{ error: Error | null }> {
  const type = (await isAnonymousSession()) ? 'email_change' : 'signup';
  const { error } = await supabase.auth.verifyOtp({ email, token, type });
  return { error };
}

/** Fired on `window` after a login moved an anonymous user's rooms to the account. */
export const ROOMS_CLAIMED_EVENT = 'codeshare:rooms-claimed';
export type RoomsClaimedDetail = { roomIds: string[] };

// Logging in to an EXISTING account switches to a different user id, which
// would orphan every room the visitor created while anonymous (and take away
// their privacy switch). So, while still anonymous, get a one-time claim token
// for this anonymous user; once logged in, redeem it to move those rooms to
// the account (see 0007_claim_anonymous_rooms.sql). `makePrivateRoomId` is the
// room whose "Private" switch started the login: it goes private in the same
// transaction. The claim is best-effort -- a failure never fails the login.
export async function loginWithPassword(
  email: string,
  password: string,
  options: { makePrivateRoomId?: string } = {},
): Promise<{ error: Error | null; claimedRoomIds: string[] }> {
  clearPendingClaim();
  let claimToken: string | null = null;
  if (await isAnonymousSession()) {
    const { data, error } = await supabase.rpc('create_room_claim');
    if (error) console.error('codeshare: could not prepare room handover', error);
    else claimToken = (data as string | null) ?? null;
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !claimToken) return { error, claimedRoomIds: [] };
  return { error: null, claimedRoomIds: await redeemRoomClaim(claimToken, options.makePrivateRoomId) };
}

// "Sign in with Google" button (see googleIdentity.ts): Google gives the page
// an ID token in a popup, so -- unlike the redirect flow -- the page never
// reloads and the room handover runs in one go, exactly as for a password.
export async function loginWithGoogleIdToken(
  idToken: string,
  rawNonce: string,
  options: { makePrivateRoomId?: string } = {},
): Promise<{ error: Error | null; claimedRoomIds: string[] }> {
  clearPendingClaim();
  let claimToken: string | null = null;
  if (await isAnonymousSession()) {
    const { data, error } = await supabase.rpc('create_room_claim');
    if (error) console.error('codeshare: could not prepare room handover', error);
    else claimToken = (data as string | null) ?? null;
  }

  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken, nonce: rawNonce });
  if (error || !claimToken) return { error, claimedRoomIds: [] };
  return { error: null, claimedRoomIds: await redeemRoomClaim(claimToken, options.makePrivateRoomId) };
}

async function redeemRoomClaim(claimToken: string, makePrivateRoomId?: string): Promise<string[]> {
  const { data, error: claimError } = await supabase.rpc('claim_anonymous_rooms', {
    p_token: claimToken,
    p_make_private: makePrivateRoomId ?? null,
  });
  if (claimError) {
    console.error('codeshare: moving your rooms to this account failed', claimError);
    return [];
  }
  const claimedRoomIds = ((data as string[] | null) ?? []).map(String);
  if (claimedRoomIds.length > 0) {
    window.dispatchEvent(
      new CustomEvent<RoomsClaimedDetail>(ROOMS_CLAIMED_EVENT, { detail: { roomIds: claimedRoomIds } }),
    );
  }
  return claimedRoomIds;
}

export type OAuthProvider = 'google' | 'github';

// Google/GitHub sign-in leaves the page (provider consent screen) and comes
// back via a full reload, so the room handover that loginWithPassword does in
// one go is split across the redirect: the claim token is minted while still
// anonymous and parked in localStorage, then redeemed once the OAuth session
// lands (resumePendingRoomClaim below). No OTP is involved -- the provider has
// already verified the email. This works whether the provider account is new
// (Supabase creates the user) or already exists.
const PENDING_CLAIM_KEY = 'codeshare:pending-room-claim';
const CLAIM_TTL_MS = 60 * 60 * 1000; // matches room_claims' one-hour expiry
type PendingClaim = { token: string; makePrivateRoomId?: string; createdAt: number };

function readPendingClaim(): PendingClaim | null {
  try {
    const raw = window.localStorage.getItem(PENDING_CLAIM_KEY);
    if (!raw) return null;
    const pending = JSON.parse(raw) as PendingClaim;
    if (typeof pending.token !== 'string' || Date.now() - pending.createdAt > CLAIM_TTL_MS) {
      clearPendingClaim();
      return null;
    }
    return pending;
  } catch {
    return null;
  }
}

function clearPendingClaim(): void {
  try {
    window.localStorage.removeItem(PENDING_CLAIM_KEY);
  } catch {
    // storage unavailable: nothing to clear
  }
}

export async function loginWithOAuth(
  provider: OAuthProvider,
  options: { makePrivateRoomId?: string } = {},
): Promise<{ error: Error | null }> {
  clearPendingClaim();
  if (await isAnonymousSession()) {
    const { data, error } = await supabase.rpc('create_room_claim');
    if (error) console.error('codeshare: could not prepare room handover', error);
    else if (data) {
      const pending: PendingClaim = {
        token: String(data),
        makePrivateRoomId: options.makePrivateRoomId,
        createdAt: Date.now(),
      };
      try {
        window.localStorage.setItem(PENDING_CLAIM_KEY, JSON.stringify(pending));
      } catch {
        // storage unavailable: the login still works, the rooms just stay behind
      }
    }
  }
  // Return to this page minus any #fragment: Supabase appends
  // `#access_token=…` to redirectTo, so a stray `#` (e.g. `/#`) would yield
  // `/##access_token=…`, which supabase-js can't parse and the login is lost.
  const { origin, pathname, search } = window.location;
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${origin}${pathname}${search}` },
  });
  if (error) clearPendingClaim();
  return { error };
}

// Runs once per page load: when a real (non-anonymous) session shows up and a
// claim from an OAuth redirect is waiting, redeem it. Deferred with
// setTimeout because supabase-js deadlocks if an auth callback awaits another
// auth-bearing call directly.
function resumePendingRoomClaim(): void {
  supabase.auth.onAuthStateChange((_event, session) => {
    if (!session || session.user.is_anonymous) return;
    const pending = readPendingClaim();
    if (!pending) return;
    clearPendingClaim();
    setTimeout(() => void redeemRoomClaim(pending.token, pending.makePrivateRoomId), 0);
  });
}

if (typeof window !== 'undefined') resumePendingRoomClaim();

export async function requestPasswordReset(email: string): Promise<{ error: Error | null }> {
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  return { error };
}

export async function verifyPasswordResetOtp(email: string, token: string): Promise<{ error: Error | null }> {
  const { error } = await supabase.auth.verifyOtp({ email, token, type: 'recovery' });
  return { error };
}

export async function setNewPassword(password: string): Promise<{ error: Error | null }> {
  const { error } = await supabase.auth.updateUser({ password });
  return { error };
}

export async function logout(): Promise<void> {
  await supabase.auth.signOut();
}

export type SessionAccess = {
  exists: boolean;
  isPrivate: boolean;
  ownerId: string | null;
  sessionType: SessionType | null;
};

export async function fetchSessionAccess(sessionId: string): Promise<SessionAccess | null> {
  const { data, error } = await supabase.rpc('session_visibility', { p_id: sessionId });

  if (error || !data || !Array.isArray(data) || data.length === 0) {
    return null;
  }

  const row = data[0];
  const sessionType = isSessionType(row.session_type) ? row.session_type : null;

  return {
    exists: row.exists_ ?? false,
    isPrivate: row.is_private ?? false,
    ownerId: row.owner_id ?? null,
    sessionType,
  };
}
