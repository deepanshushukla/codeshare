import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { CodeXml, CreditCard, Heart, Wallet } from 'lucide-react';
import { track } from '@vercel/analytics/react';
import { supportChannels, type SupportChannel } from './supportLinks';
import styles from './SupportButton.module.scss';

// "Support CodeShare". Opens a hosted pay-what-you-want page (see
// supportLinks.ts for the channels and their env vars). One channel
// configured: the button is a plain link. Several: a small menu to pick one.
// None: nothing renders, so nothing half-wired ships.

type Props = {
  // 'room': the editor header's 36px control. 'pill': the landing header.
  variant: 'room' | 'pill';
};

const ICON: Record<SupportChannel['id'], typeof CreditCard> = {
  razorpay: CreditCard,
  github: CodeXml,
  paypal: Wallet,
};

export default function SupportButton({ variant }: Props) {
  const channels = supportChannels();
  if (channels.length === 0) return null;

  const from = variant === 'room' ? 'room' : 'landing';
  const className = variant === 'room' ? styles.room : styles.pill;
  const face = (
    <>
      <Heart size={variant === 'room' ? 16 : 14} aria-hidden="true" className={styles.heart} />
      <span className={styles.label}>Support</span>
    </>
  );

  if (channels.length === 1) {
    const [only] = channels;
    return (
      <a
        href={only.url}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        title="Support CodeShare — chip in any amount"
        aria-label="Support CodeShare (opens a payment page)"
        onClick={() => track('support_clicked', { from, channel: only.id })}
      >
        {face}
      </a>
    );
  }

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger className={className} title="Support CodeShare — chip in any amount" aria-label="Support CodeShare">
        {face}
      </DropdownMenu.Trigger>
      {/* Portaled: inline it would sit behind CodeMirror's stacking context. */}
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={styles.menu} sideOffset={8} align="end">
          <DropdownMenu.Label className={styles.menuTitle}>Support CodeShare</DropdownMenu.Label>
          <p className={styles.menuNote}>Keeps it free and ad-free. Any amount helps.</p>
          {channels.map((c) => {
            const Icon = ICON[c.id];
            return (
              <DropdownMenu.Item key={c.id} className={styles.menuItem} asChild>
                <a
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => track('support_clicked', { from, channel: c.id })}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span className={styles.menuText}>
                    <span>{c.label}</span>
                    <span className={styles.menuHint}>{c.hint}</span>
                  </span>
                </a>
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
