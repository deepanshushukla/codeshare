// Where the header "Support" button can send people. Each is a hosted page
// on the provider (no keys, no backend), configured by a public env var.
// A channel whose URL is missing or not on its provider's host is left out,
// so a typo can never send money somewhere else.
//
//   VITE_SUPPORT_URL         Razorpay Payment Page (or a Stripe Payment Link)
//                            -- India: UPI, cards, netbanking; foreign cards
//                            once Razorpay international payments is on
//   VITE_SUPPORT_GITHUB_URL  GitHub Sponsors profile -- 0% fees, needs a
//                            GitHub account to pay
//   VITE_SUPPORT_PAYPAL_URL  PayPal.me link -- anyone abroad, any card

export type SupportChannel = {
  id: 'razorpay' | 'github' | 'paypal';
  url: string;
  label: string;
  hint: string;
};

const RAZORPAY_OR_STRIPE = /^https:\/\/(rzp\.io|pages\.razorpay\.com|razorpay\.me|buy\.stripe\.com|donate\.stripe\.com)\/\S+$/;
const GITHUB_SPONSORS = /^https:\/\/github\.com\/sponsors\/[A-Za-z0-9-]+\/?(\?\S*)?$/;
const PAYPAL_ME = /^https:\/\/(www\.)?paypal\.me\/[A-Za-z0-9_.-]+(\/\S*)?$/;

type Env = {
  VITE_SUPPORT_URL?: string;
  VITE_SUPPORT_GITHUB_URL?: string;
  VITE_SUPPORT_PAYPAL_URL?: string;
};

function valid(raw: string | undefined, pattern: RegExp): string | null {
  const url = raw?.trim();
  return url && pattern.test(url) ? url : null;
}

export function supportChannels(env: Env = import.meta.env as Env): SupportChannel[] {
  const channels: SupportChannel[] = [];
  const razorpay = valid(env.VITE_SUPPORT_URL, RAZORPAY_OR_STRIPE);
  if (razorpay) {
    channels.push({ id: 'razorpay', url: razorpay, label: 'UPI, cards & netbanking', hint: 'India + international cards' });
  }
  const github = valid(env.VITE_SUPPORT_GITHUB_URL, GITHUB_SPONSORS);
  if (github) {
    channels.push({ id: 'github', url: github, label: 'GitHub Sponsors', hint: 'One-time or monthly' });
  }
  const paypal = valid(env.VITE_SUPPORT_PAYPAL_URL, PAYPAL_ME);
  if (paypal) {
    channels.push({ id: 'paypal', url: paypal, label: 'PayPal', hint: 'Any country' });
  }
  return channels;
}
