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

test('accepts only Stripe payment links', () => {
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

test('opens the Stripe link in a new tab and records the click', async () => {
  vi.stubEnv('VITE_SUPPORT_URL', 'https://buy.stripe.com/test_123');
  render(<SupportButton variant="pill" />);
  const link = screen.getByRole('link', { name: /support codeshare/i });
  expect(link).toHaveAttribute('href', 'https://buy.stripe.com/test_123');
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  link.addEventListener('click', (e) => e.preventDefault());
  await userEvent.click(link);
  expect(track).toHaveBeenCalledWith('support_clicked', { from: 'landing' });
});
