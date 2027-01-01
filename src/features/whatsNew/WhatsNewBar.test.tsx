import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const track = vi.fn();
vi.mock('@vercel/analytics/react', () => ({ track: (...a: unknown[]) => track(...a) }));

import WhatsNewBar from './WhatsNewBar';
import { ANNOUNCEMENT } from './announcement';
import { isDismissed } from './dismissal';

const PY = '/code/xyz?type=python&private=0';

function renderBar(from: 'landing' | 'room') {
  return render(
    <MemoryRouter>
      <WhatsNewBar from={from} pythonRoomHref={PY} />
    </MemoryRouter>,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllEnvs();
  track.mockReset();
});

test('shows the bar until it is dismissed', () => {
  renderBar('room');
  expect(screen.getByRole('button', { name: "See what's new" })).toBeInTheDocument();
});

test('dismiss hides it, remembers it, and is tracked', async () => {
  const { unmount } = renderBar('room');
  await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
  expect(screen.queryByRole('button', { name: "See what's new" })).not.toBeInTheDocument();
  expect(isDismissed(ANNOUNCEMENT.id)).toBe(true);
  expect(track).toHaveBeenCalledWith('whats_new_dismissed', { from: 'room' });
  unmount();
  renderBar('room');
  expect(screen.queryByRole('button', { name: "See what's new" })).not.toBeInTheDocument();
});

test('a new announcement shows again for someone who dismissed the last one', () => {
  localStorage.setItem('codeshare.v2', JSON.stringify({ whatsNewDismissed: 'an-older-one' }));
  renderBar('room');
  expect(screen.getByRole('button', { name: "See what's new" })).toBeInTheDocument();
});

test('in a room, the panel opens Python and Explore in a new tab', async () => {
  renderBar('room');
  await userEvent.click(screen.getByRole('button', { name: "See what's new" }));
  const python = await screen.findByRole('menuitem', { name: /start a python room/i });
  const explore = screen.getByRole('menuitem', { name: /browse the gallery/i });
  expect(python).toHaveAttribute('href', PY);
  expect(explore).toHaveAttribute('href', '/explore');
  expect(python).toHaveAttribute('target', '_blank');
  expect(explore).toHaveAttribute('target', '_blank');
  expect(track).toHaveBeenCalledWith('whats_new_opened', { from: 'room' });
});

test('on the landing page, Python and Explore open in place', async () => {
  renderBar('landing');
  await userEvent.click(screen.getByRole('button', { name: "See what's new" }));
  const python = await screen.findByRole('menuitem', { name: /start a python room/i });
  expect(python).not.toHaveAttribute('target');
  expect(screen.getByRole('menuitem', { name: /browse the gallery/i })).not.toHaveAttribute('target');
});

test('the Support card only appears when a support link is configured', async () => {
  const { unmount } = renderBar('room');
  await userEvent.click(screen.getByRole('button', { name: "See what's new" }));
  await screen.findByRole('menuitem', { name: /start a python room/i });
  expect(screen.queryByText('Support CodeShare')).not.toBeInTheDocument();
  unmount();

  vi.stubEnv('VITE_SUPPORT_URL', 'https://rzp.io/rzp/test123');
  renderBar('room');
  await userEvent.click(screen.getByRole('button', { name: "See what's new" }));
  const support = await screen.findByRole('menuitem', { name: /upi, cards & netbanking/i });
  expect(support).toHaveAttribute('href', 'https://rzp.io/rzp/test123');
  expect(support).toHaveAttribute('target', '_blank');
});
