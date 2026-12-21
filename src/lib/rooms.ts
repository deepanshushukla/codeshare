import { supabase } from './supabase';

// Room reads and writes for whoever has the link. Since 0011 the sessions
// table itself is owner-only (so nobody can list or bulk-edit other people's
// public rooms); everyone else goes through exact-id functions. See
// supabase/migrations/0011_rooms_by_exact_id.sql.

export type RoomRow = Record<string, unknown> & { id: string };
type DbError = { message: string; code?: string } | null;

/** The room with this exact id, if it's public or yours. */
export async function fetchRoom(id: string): Promise<{ data: RoomRow | null; error: DbError }> {
  const { data, error } = await supabase.rpc('get_session', { p_id: id });
  if (error) return { data: null, error };
  const row = Array.isArray(data) ? (data[0] as RoomRow | undefined) : (data as RoomRow | null);
  return { data: row ?? null, error: null };
}

/**
 * Creates a room. A plain insert, never an upsert: an upsert over a room that
 * already exists would overwrite its code with the starter template.
 */
export async function createRoom(row: RoomRow): Promise<{ error: DbError }> {
  const { error } = await supabase.from('sessions').insert(row);
  return { error };
}

/** Saves code fields (and the derived title) of one room. */
export async function saveRoomFields(id: string, fields: Record<string, string>): Promise<{ error: DbError }> {
  const { data, error } = await supabase.rpc('save_session', { p_id: id, p_fields: fields });
  if (error) return { error };
  // false: the room is gone, or turned private by its owner.
  if (data === false) return { error: { message: 'room not found or not editable' } };
  return { error: null };
}
