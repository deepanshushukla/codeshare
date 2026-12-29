import { supabase } from './supabase';
import type { GalleryStatus } from './publish';
import type { SessionType } from '../features/session/sessionType';

// The public gallery (/explore) and its review queue (/review). Entries are
// listed only after the maintainer approves them; see
// supabase/migrations/0013_gallery.sql.

export type GalleryEntry = { id: string; title: string; sessionType: SessionType; listedAt: string };
export type ReviewEntry = GalleryEntry & { status: GalleryStatus; submittedAt: string | null };
export type ModerationAction = 'approve' | 'reject' | 'hide' | 'unlist';

export const GALLERY_PAGE_SIZE = 24;

type Row = Record<string, string | null>;
const sessionTypeOf = (value: string | null): SessionType => (value === 'react' || value === 'python' ? value : 'web');

function friendlySubmitError(message: string): string {
  if (message.includes('account required')) return 'Log in to submit to the gallery.';
  if (message.includes('republish before resubmitting')) return 'Update the published version before submitting it again.';
  if (message.includes('too many pending')) return 'You already have 3 entries waiting for review. Try again once they are reviewed.';
  if (message.includes('too many submissions')) return "You've submitted a lot today. Try again tomorrow.";
  return "Couldn't submit right now. Try again.";
}

/** Queues the room's publication for review and emails the maintainer. */
export async function requestGalleryListing(sessionId: string, publishId: string): Promise<void> {
  const { error } = await supabase.rpc('request_gallery_listing', { p_session_id: sessionId });
  if (error) throw new Error(friendlySubmitError(error.message));
  void notifyMaintainer(publishId);
}

async function notifyMaintainer(publishId: string): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    await fetch('/api/gallery-notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ id: publishId }),
      keepalive: true,
    });
  } catch {
    // Still queued; the maintainer sees it on /review even without the email.
  }
}

export async function withdrawGalleryListing(sessionId: string): Promise<void> {
  const { error } = await supabase.rpc('withdraw_gallery_listing', { p_session_id: sessionId });
  if (error) throw new Error(error.message);
}

/**
 * One page of listed entries, newest first. Pass the last entry's listedAt
 * for the next page, and a session type to list only that kind (Explore's
 * filter; migration 0015). The type is only sent when given, so the
 * unfiltered list doesn't depend on that migration.
 */
export async function listGallery(before?: string, sessionType?: SessionType | null): Promise<GalleryEntry[]> {
  const { data, error } = await supabase.rpc('list_gallery', {
    p_before: before ?? null,
    p_limit: GALLERY_PAGE_SIZE,
    ...(sessionType ? { p_session_type: sessionType } : {}),
  });
  if (error) throw new Error(error.message);
  return ((data as Row[] | null) ?? []).map((row) => ({
    id: row.id ?? '',
    title: row.title ?? '',
    sessionType: sessionTypeOf(row.session_type),
    listedAt: row.listed_at ?? '',
  }));
}

export async function isGalleryAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_gallery_admin');
  if (error) return false;
  return data === true;
}

export async function listGalleryReview(): Promise<ReviewEntry[]> {
  const { data, error } = await supabase.rpc('list_gallery_review');
  if (error) throw new Error(error.message);
  return ((data as Row[] | null) ?? []).map((row) => ({
    id: row.id ?? '',
    title: row.title ?? '',
    sessionType: sessionTypeOf(row.session_type),
    status: (row.gallery_status ?? 'none') as GalleryStatus,
    submittedAt: row.submitted_at,
    listedAt: row.listed_at ?? '',
  }));
}

export async function getGalleryStatus(publishId: string): Promise<GalleryStatus | null> {
  const { data, error } = await supabase.rpc('get_gallery_status', { p_id: publishId });
  if (error) throw new Error(error.message);
  return (data as GalleryStatus | null) ?? null;
}

export async function moderateGallery(publishId: string, action: ModerationAction): Promise<GalleryStatus> {
  const { data, error } = await supabase.rpc('moderate_gallery', { p_id: publishId, p_action: action });
  if (error) throw new Error(error.message);
  return data as GalleryStatus;
}
