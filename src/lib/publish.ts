import { supabase } from './supabase';
import { saveRoomFields } from './rooms';
import { isSessionType, type SessionType } from '../features/session/sessionType';

// Publish: a frozen, read-only snapshot of a room at /p/:id. All access goes
// through exact-id functions; see supabase/migrations/0012_published_rooms.sql.

export type GalleryStatus = 'none' | 'pending' | 'listed' | 'rejected' | 'hidden';

export type Publication = {
  id: string;
  updatedAt: string;
  canManage: boolean;
  galleryStatus: GalleryStatus;
  /** May ask to list it in the gallery now (has an account, not already queued). */
  canSubmit: boolean;
};

export type PublishedRoom = {
  id: string;
  sessionType: SessionType;
  title: string;
  html: string;
  css: string;
  js: string;
  appJsx: string;
  componentsJsx: string;
  reactCss: string;
  pythonCode: string;
  pythonPackages: string;
  updatedAt: string;
};

/** The room's current code, as the save_session field names. */
export type RoomCodeFields =
  | { html: string; css: string; js: string }
  | { app_jsx: string; components_jsx: string; react_css: string }
  | { python_code: string; python_packages: string };

export function publishedUrl(id: string): string {
  return `${window.location.origin}/p/${id}`;
}

export function firstRow<T>(data: unknown): T | null {
  if (Array.isArray(data)) return (data[0] as T | undefined) ?? null;
  return (data as T | null) ?? null;
}

/** This room's publication, if it has one. */
export async function fetchRoomPublication(sessionId: string): Promise<Publication | null> {
  const { data, error } = await supabase.rpc('get_session_publication', { p_session_id: sessionId });
  if (error) throw new Error(error.message);
  const row = firstRow<{ id: string; updated_at: string; can_manage: boolean; gallery_status?: GalleryStatus; can_submit?: boolean }>(data);
  return row
    ? {
        id: row.id,
        updatedAt: row.updated_at,
        canManage: row.can_manage,
        galleryStatus: row.gallery_status ?? 'none',
        canSubmit: Boolean(row.can_submit),
      }
    : null;
}

/**
 * Publishes (or republishes) the room. The snapshot is taken from the saved
 * row, so the code on screen is saved first: edits are otherwise debounced
 * and the last keystrokes could miss the snapshot.
 */
export async function publishRoom(sessionId: string, code: RoomCodeFields): Promise<string> {
  const saved = await saveRoomFields(sessionId, code);
  if (saved.error) throw new Error(saved.error.message);
  const { data, error } = await supabase.rpc('publish_session', { p_session_id: sessionId });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function unpublishRoom(sessionId: string): Promise<void> {
  const { error } = await supabase.rpc('unpublish_session', { p_session_id: sessionId });
  if (error) throw new Error(error.message);
}

/** A publication by exact id, or null if there's none (or it was unpublished). */
export async function fetchPublished(id: string): Promise<PublishedRoom | null> {
  const { data, error } = await supabase.rpc('get_published', { p_id: id });
  if (error) throw new Error(error.message);
  const row = firstRow<Record<string, string>>(data);
  if (!row) return null;
  return {
    id: row.id,
    sessionType: isSessionType(row.session_type ?? '') ? (row.session_type as PublishedRoom['sessionType']) : 'web',
    title: row.title ?? '',
    html: row.html ?? '',
    css: row.css ?? '',
    js: row.js ?? '',
    appJsx: row.app_jsx ?? '',
    componentsJsx: row.components_jsx ?? '',
    reactCss: row.react_css ?? '',
    pythonCode: row.python_code ?? '',
    pythonPackages: row.python_packages ?? '',
    updatedAt: row.updated_at,
  };
}
