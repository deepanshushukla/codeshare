import { useState } from 'react';
import { Gamepad2 } from 'lucide-react';
import { openBreakMode, useBreakModeOpen } from './breakModeStore';
import styles from './BreakButton.module.scss';

// Header entry point for Break mode. Until someone has played once it wears
// a label and a pulsing dot so it's discoverable; after that it settles into
// a quiet icon button (the label returns on wide screens).
const SEEN_KEY = 'codeshare.break.seen';

function readSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export default function BreakButton() {
  const [seen, setSeen] = useState(readSeen);
  const open = useBreakModeOpen();

  return (
    <button
      type="button"
      className={styles.button}
      data-fresh={seen ? undefined : ''}
      aria-pressed={open}
      aria-label="Take a break — play a quick game"
      title="Take a break — play a quick game"
      onClick={() => {
        if (!seen) {
          setSeen(true);
          try {
            localStorage.setItem(SEEN_KEY, '1');
          } catch {
            // fine: it just stays highlighted
          }
        }
        openBreakMode('header');
      }}
    >
      <Gamepad2 size={16} aria-hidden="true" />
      <span className={styles.label}>Take a break</span>
      {!seen && (
        <span className={styles.dot} aria-hidden="true">
          <span className={styles.dotPing} />
        </span>
      )}
    </button>
  );
}
