import { afterEach, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const track = vi.fn();
vi.mock('@vercel/analytics/react', () => ({ track: (...a: unknown[]) => track(...a) }));

import SupportButton from './SupportButton';
import { supportChannels } from './supportLinks';

afterEach(() => {
  vi.unstubAllEnvs();
  track.mockReset();
});

test('keeps only links on each provider\'s own host', () => {
  const ids = (env: Record<string, string>) => supportChannels(env).map((c) => c.id);
  expect(ids({ VITE_SUPPORT_URL: 'https://rzp.io/rzp/codeshare' })).toEqual(['razorpay']);
  expect(ids({ VITE_SUPPORT_URL: 'https://pages.razorpay.com/codeshare' })).toEqual(['razorpay']);
  expect(ids({ VITE_SUPPORT_URL: 'https://buy.stripe.com/abc' })).toEqual(['razorpay']);
  expect(ids({ VITE_SUPPORT_URL: 'https://rzp.io.evil.example/x' })).toEqual([]);
  expect(ids({ VITE_SUPPORT_GITHUB_URL: 'https://github.com/sponsors/someone' })).toEqual(['github']);
  expect(ids({ VITE_SUPPORT_GITHUB_URL: 'https://github.com/someone' })).toEqual([]);
  expect(ids({ VITE_SUPPORT_PAYPAL_URL: 'https://paypal.me/someone' })).toEqual(['paypal']);
  expect(ids({ VITE_SUPPORT_PAYPAL_URL: 'http://paypal.me/someone' })).toEqual([]);
  expect(ids({})).toEqual([]);
});

test('renders nothing until a channel is configured', () => {
  const { container } = render(<SupportButton variant="room" />);
  expect(container).toBeEmptyDOMElement();
});

test('one channel: a direct link to it', async () => {
  vi.stubEnv('VITE_SUPPORT_URL', 'https://rzp.io/rzp/test123');
  render(<SupportButton variant="pill" />);
  const link = screen.getByRole('link', { name: /support codeshare/i });
  expect(link).toHaveAttribute('href', 'https://rzp.io/rzp/test123');
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  link.addEventListener('click', (e) => e.preventDefault());
  await userEvent.click(link);
  expect(track).toHaveBeenCalledWith('support_clicked', { from: 'landing', channel: 'razorpay' });
});

test('several channels: a menu listing each', async () => {
  vi.stubEnv('VITE_SUPPORT_URL', 'https://rzp.io/rzp/test123');
  vi.stubEnv('VITE_SUPPORT_GITHUB_URL', 'https://github.com/sponsors/someone');
  vi.stubEnv('VITE_SUPPORT_PAYPAL_URL', 'https://paypal.me/someone');
  render(<SupportButton variant="room" />);
  await userEvent.click(screen.getByRole('button', { name: /support codeshare/i }));
  const items = await screen.findAllByRole('menuitem');
  expect(items.map((i) => i.getAttribute('href'))).toEqual([
    'https://rzp.io/rzp/test123',
    'https://github.com/sponsors/someone',
    'https://paypal.me/someone',
  ]);
});
