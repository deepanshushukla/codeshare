import { Heart } from 'lucide-react';
import { track } from '@vercel/analytics/react';
import styles from './SupportButton.module.scss';

// "Support CodeShare": opens a hosted pay-what-you-want page -- a Razorpay
// Payment Page (or a Stripe Payment Link) with a minimum amount set there.
// The provider hosts the whole checkout (cards, UPI, wallets, receipts, the
// minimum), so the app needs no keys and no backend.
//
// The link is public config, not a secret: VITE_SUPPORT_URL in the Vercel
// project env. Until it is set to one of the hosts below the button doesn't
// render, so nothing half-wired ships and a typo can't send people elsewhere.
const PAYMENT_PAGE = /^https:\/\/(rzp\.io|pages\.razorpay\.com|razorpay\.me|buy\.stripe\.com|donate\.stripe\.com)\/\S+$/;

export function supportUrl(raw: string | undefined = import.meta.env.VITE_SUPPORT_URL): string | null {
  const url = raw?.trim();
  return url && PAYMENT_PAGE.test(url) ? url : null;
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
      title="Support CodeShare — chip in any amount"
      aria-label="Support CodeShare (opens a payment page)"
      onClick={() => track('support_clicked', { from: variant === 'room' ? 'room' : 'landing' })}
    >
      <Heart size={variant === 'room' ? 16 : 14} aria-hidden="true" className={styles.heart} />
      <span className={styles.label}>Support</span>
    </a>
  );
}
