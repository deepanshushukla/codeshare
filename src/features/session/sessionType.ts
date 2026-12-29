export type SessionType = 'web' | 'react' | 'python';

export function isSessionType(value: string): value is SessionType {
  return value === 'web' || value === 'react' || value === 'python';
}
