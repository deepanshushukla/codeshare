import { Heart } from 'lucide-react';
import { track } from '@vercel/analytics/react';
import styles from './SupportButton.module.scss';

// "Support CodeShare": opens a Stripe Payment Link set to "customer chooses
// what to pay" with a $1 minimum. Stripe hosts the whole checkout (cards,
// wallets, receipts, the minimum), so the app needs no keys and no backend.
//
// The link is public config, not a secret: VITE_SUPPORT_URL in the Vercel
// project env. Until it is set (or if it isn't a Stripe link) the button
// doesn't render, so nothing half-wired ships.
const STRIPE_LINK = /^https:\/\/(buy|donate)\.stripe\.com\/[A-Za-z0-9_]+/;

export function supportUrl(raw: string | undefined = import.meta.env.VITE_SUPPORT_URL): string | null {
  const url = raw?.trim();
  return url && STRIPE_LINK.test(url) ? url : null;
}

type Props = {
  // 'room': the editor header's 36px control. 'pill': the landing header.
  variant: 'room' | 'pill';
};

export default function SupportButton({ variant }: Props) {
  const url = supportUrl();
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={variant === 'room' ? styles.room : styles.pill}
      title="Support CodeShare — chip in from $1"
      aria-label="Support CodeShare (opens Stripe checkout)"
      onClick={() => track('support_clicked', { from: variant === 'room' ? 'room' : 'landing' })}
    >
      <Heart size={variant === 'room' ? 16 : 14} aria-hidden="true" className={styles.heart} />
      <span className={styles.label}>Support</span>
    </a>
  );
}
