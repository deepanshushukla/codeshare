import { flushPersisted, readPersisted, writePersisted } from '../../lib/persistedState';

// The bar stays hidden for the announcement the visitor closed; a new
// announcement id shows it again. persistedState swallows storage errors,
// so blocked storage just means "never dismissed".
export function isDismissed(id: string): boolean {
  return readPersisted().whatsNewDismissed === id;
}

export function dismiss(id: string): void {
  writePersisted({ whatsNewDismissed: id });
  flushPersisted();
}
