import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const rpc = vi.fn();
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));
vi.mock('@vercel/analytics/react', () => ({ track: vi.fn() }));

import BreakGame from './BreakGame';
import BreakButton from './BreakButton';
import { closeBreakMode } from './breakModeStore';
import { fetchGlobalBest, readCachedGlobalBest, submitScore } from './globalBest';

beforeEach(() => {
  localStorage.clear();
  rpc.mockReset();
  act(() => closeBreakMode());
});

describe('globalBest', () => {
  test('fetches and caches the global best', async () => {
    rpc.mockResolvedValue({ data: 42, error: null });
    expect(await fetchGlobalBest()).toBe(42);
    expect(rpc).toHaveBeenCalledWith('break_global_best');
    expect(readCachedGlobalBest()).toBe(42);
  });

  test('offline: returns null and keeps the cached value', async () => {
    localStorage.setItem('codeshare.break.globalBest', '17');
    rpc.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await fetchGlobalBest()).toBeNull();
    expect(readCachedGlobalBest()).toBe(17);
  });

  test('submits only real scores', async () => {
    rpc.mockResolvedValue({ data: 9, error: null });
    expect(await submitScore(0)).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
    expect(await submitScore(9)).toBe(9);
    expect(rpc).toHaveBeenCalledWith('submit_break_score', { p_score: 9 });
  });
});

describe('header button + scoreboard', () => {
  test('is highlighted until first played, then opens the game showing your and the global best', async () => {
    const user = userEvent.setup();
    localStorage.setItem('codeshare.break.best', '5');
    rpc.mockResolvedValue({ data: 31, error: null });
    render(
      <>
        <BreakButton />
        <BreakGame />
      </>,
    );
    const button = screen.getByRole('button', { name: /take a break/i });
    expect(button).toHaveAttribute('data-fresh');

    await user.click(button);
    expect(button).not.toHaveAttribute('data-fresh');
    expect(localStorage.getItem('codeshare.break.seen')).toBe('1');

    const dialog = screen.getByRole('dialog', { name: 'Take a break' });
    expect(dialog).toHaveTextContent(/your best\s*5/i);
    // Personal best is pushed up on open (it may have been set offline).
    expect(rpc).toHaveBeenCalledWith('submit_break_score', { p_score: 5 });
    expect(await screen.findByText('31')).toBeInTheDocument();
    expect(screen.getByText('Can you beat the global best of 31?')).toBeInTheDocument();
  });
});

describe('sharing', () => {
  test('after a run with a best score, share buttons open the right networks with the score', async () => {
    const { shareLinks, shareText, shareUrl, cardPath } = await import('./ShareScore');
    const text = shareText(14, 31);
    expect(text).toBe('I shipped 14 lines in CodeShare’s break game. The global best is 31. Can you beat it?');
    expect(shareUrl(14, 31)).toBe('https://codeshare.in/s/14?g=31');
    expect(shareUrl(14, 0)).toBe('https://codeshare.in/s/14');
    expect(cardPath(14, 31)).toBe('/api/score-card?s=14&g=31');
    const links = shareLinks(text, shareUrl(14, 31));
    expect(links.x).toContain('twitter.com/intent/tweet?text=I%20shipped%2014');
    expect(links.x).toContain(encodeURIComponent('https://codeshare.in/s/14?g=31'));
    expect(links.linkedin).toContain('linkedin.com/sharing/share-offsite/?url=');
    expect(links.facebook).toContain('facebook.com/sharer/sharer.php?u=');
    expect(shareText(40, 40)).toContain('That’s the global best!');
  });

  test('ShareScore buttons open a share window', async () => {
    const user = userEvent.setup();
    const { default: ShareScore } = await import('./ShareScore');
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<ShareScore score={3} globalBest={10} />);
    await user.click(screen.getByRole('button', { name: /share on linkedin/i }));
    expect(open).toHaveBeenCalledWith(expect.stringContaining('linkedin.com'), '_blank', expect.any(String));
    await user.click(screen.getByRole('button', { name: /share on x/i }));
    await user.click(screen.getByRole('button', { name: /share on facebook/i }));
    expect(open).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('link', { name: /save score card image/i })).toHaveAttribute('href', '/api/score-card?s=3&g=10');
    open.mockRestore();
  });
});

test('shares the run just played, not the all-time best', async () => {
  const user = userEvent.setup();
  const { default: ShareScore } = await import('./ShareScore');
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  render(<ShareScore score={12} globalBest={69} />);
  expect(screen.getByText('Share this score')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /share on x/i }));
  expect(open.mock.calls[0][0]).toContain(encodeURIComponent('I shipped 12 lines'));
  expect(open.mock.calls[0][0]).toContain(encodeURIComponent('https://codeshare.in/s/12?g=69'));
  expect(screen.getByRole('link', { name: /save score card image/i })).toHaveAttribute('href', '/api/score-card?s=12&g=69');
  open.mockRestore();
});
