import { afterEach, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const track = vi.fn();
vi.mock('@vercel/analytics/react', () => ({ track: (...a: unknown[]) => track(...a) }));

import SupportButton, { supportUrl } from './SupportButton';

afterEach(() => {
  vi.unstubAllEnvs();
  track.mockReset();
});

test('accepts only Razorpay or Stripe payment pages', () => {
  expect(supportUrl('https://rzp.io/rzp/codeshare')).toBe('https://rzp.io/rzp/codeshare');
  expect(supportUrl('https://pages.razorpay.com/codeshare')).toBe('https://pages.razorpay.com/codeshare');
  expect(supportUrl('https://razorpay.me/@codeshare')).toBe('https://razorpay.me/@codeshare');
  expect(supportUrl('https://rzp.io.evil.example/x')).toBeNull();
  expect(supportUrl('https://buy.stripe.com/abc123')).toBe('https://buy.stripe.com/abc123');
  expect(supportUrl(' https://donate.stripe.com/xyz ')).toBe('https://donate.stripe.com/xyz');
  expect(supportUrl('https://evil.example/pay')).toBeNull();
  expect(supportUrl('http://buy.stripe.com/abc')).toBeNull();
  expect(supportUrl('')).toBeNull();
  expect(supportUrl(undefined)).toBeNull();
});

test('renders nothing until the link is configured', () => {
  vi.stubEnv('VITE_SUPPORT_URL', '');
  const { container } = render(<SupportButton variant="room" />);
  expect(container).toBeEmptyDOMElement();
});

test('opens the payment page in a new tab and records the click', async () => {
  vi.stubEnv('VITE_SUPPORT_URL', 'https://rzp.io/rzp/test123');
  render(<SupportButton variant="pill" />);
  const link = screen.getByRole('link', { name: /support codeshare/i });
  expect(link).toHaveAttribute('href', 'https://rzp.io/rzp/test123');
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  link.addEventListener('click', (e) => e.preventDefault());
  await userEvent.click(link);
  expect(track).toHaveBeenCalledWith('support_clicked', { from: 'landing' });
});
