import type { SessionType } from '../features/session/sessionType';

// `?private=0|1` is always present (not just when private) -- SessionRoute
// reads it as an explicit hint for a room that doesn't exist yet (see its
// `rawPrivate` parsing), so a brand-new anonymous-visitor room needs the
// explicit "0" rather than an absent param that could be read as "unknown."
export function buildRoomPath(roomId: string, type: SessionType, isPrivateRoom: boolean): string {
  const params = [];
  if (type !== 'web') params.push(`type=${type}`);
  params.push(`private=${isPrivateRoom ? 1 : 0}`);
  return `/code/${roomId}?${params.join('&')}`;
}
