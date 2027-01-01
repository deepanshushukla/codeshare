import { useState } from 'react';
import { Link } from 'react-router-dom';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ChevronRight, Compass, Heart, Sparkles, Terminal, X } from 'lucide-react';
import { track } from '@vercel/analytics/react';
import { supportChannels } from '../support/supportLinks';
import { ANNOUNCEMENT, type WhatsNewItemId } from './announcement';
import { dismiss, isDismissed } from './dismissal';
import styles from './WhatsNewBar.module.scss';

// A slim, dismissible "What's new" strip: on the landing page under its
// header, and in every room under the room header. "See what's new" opens a
// small panel with one card per feature. Only ✕ hides it (per browser, per
// announcement id -- see announcement.ts). In a room every link opens a new
// tab, so a live session is never navigated away from.

type Props = {
  from: 'landing' | 'room';
  // Where "Start a Python room" goes: a fresh room path (see lib/roomPath).
  pythonRoomHref: string;
};

const ICON: Record<WhatsNewItemId, typeof Terminal> = {
  python: Terminal,
  explore: Compass,
  support: Heart,
};

export default function WhatsNewBar({ from, pythonRoomHref }: Props) {
  const [hidden, setHidden] = useState(() => isDismissed(ANNOUNCEMENT.id));
  if (hidden) return null;

  const inRoom = from === 'room';
  const newTab = inRoom ? { target: '_blank', rel: 'noopener noreferrer' } : {};
  const channels = supportChannels();
  const clicked = (item: WhatsNewItemId) => track('whats_new_clicked', { item, from });

  function close() {
    dismiss(ANNOUNCEMENT.id);
    track('whats_new_dismissed', { from });
    setHidden(true);
  }

  return (
    <div className={styles.bar} role="region" aria-label="What's new">
      <Sparkles size={14} aria-hidden="true" className={styles.sparkle} />
      <span className={styles.text}>
        <span className={styles.long}>{ANNOUNCEMENT.barText}</span>
        <span className={styles.short}>{ANNOUNCEMENT.shortText}</span>
      </span>

      <DropdownMenu.Root modal={false} onOpenChange={(open) => open && track('whats_new_opened', { from })}>
        <DropdownMenu.Trigger className={styles.open}>
          See what&apos;s new
          <ChevronRight size={14} aria-hidden="true" />
        </DropdownMenu.Trigger>
        {/* Portaled: inline it would sit behind CodeMirror's stacking context. */}
        <DropdownMenu.Portal>
          <DropdownMenu.Content className={styles.panel} sideOffset={6} align="end" collisionPadding={12}>
            <DropdownMenu.Label className={styles.panelTitle}>What&apos;s new in CodeShare</DropdownMenu.Label>
            {ANNOUNCEMENT.items.map((item) => {
              if (item.id === 'support' && channels.length === 0) return null;
              const Icon = ICON[item.id];
              return (
                <section key={item.id} className={styles.card}>
                  <div className={styles.cardHead}>
                    <Icon size={16} aria-hidden="true" className={styles[item.id]} />
                    <span className={styles.cardTitle}>{item.title}</span>
                  </div>
                  <p className={styles.pitch}>{item.pitch}</p>
                  <div className={styles.actions}>
                    {item.id === 'python' && (
                      <DropdownMenu.Item asChild className={styles.action}>
                        {inRoom ? (
                          <a href={pythonRoomHref} {...newTab} onClick={() => clicked('python')}>
                            {item.action}
                          </a>
                        ) : (
                          <Link to={pythonRoomHref} onClick={() => clicked('python')}>
                            {item.action}
                          </Link>
                        )}
                      </DropdownMenu.Item>
                    )}
                    {item.id === 'explore' && (
                      <DropdownMenu.Item asChild className={styles.action}>
                        {inRoom ? (
                          <a href="/explore" {...newTab} onClick={() => clicked('explore')}>
                            {item.action}
                          </a>
                        ) : (
                          <Link to="/explore" onClick={() => clicked('explore')}>
                            {item.action}
                          </Link>
                        )}
                      </DropdownMenu.Item>
                    )}
                    {item.id === 'support' &&
                      channels.map((c) => (
                        <DropdownMenu.Item key={c.id} asChild className={styles.action}>
                          <a href={c.url} target="_blank" rel="noopener noreferrer" onClick={() => clicked('support')}>
                            {c.label}
                          </a>
                        </DropdownMenu.Item>
                      ))}
                  </div>
                </section>
              );
            })}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      <button type="button" className={styles.close} aria-label="Dismiss" title="Dismiss" onClick={close}>
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
