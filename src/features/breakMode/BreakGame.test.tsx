import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BreakGame from './BreakGame';
import { closeBreakMode, openBreakMode } from './breakModeStore';
import ConnectionBanner from '../session/ConnectionBanner';
import { durationBucket, runsBucket } from './breakAnalytics';

const track = vi.fn();
vi.mock('@vercel/analytics/react', () => ({ track: (...args: unknown[]) => track(...args) }));

beforeEach(() => track.mockClear());

afterEach(() => {
  act(() => closeBreakMode());
});

describe('BreakGame', () => {
  test('renders nothing until opened', () => {
    render(<BreakGame />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('opens on the ready screen with the playfield focused', () => {
    render(<BreakGame />);
    act(() => openBreakMode());
    expect(screen.getByRole('dialog', { name: 'Take a break' })).toBeInTheDocument();
    expect(screen.getByText('Fly the cursor through the gaps.')).toBeInTheDocument();
    expect(screen.getByRole('application')).toHaveFocus();
  });

  test('Escape closes it', async () => {
    const user = userEvent.setup();
    render(<BreakGame />);
    act(() => openBreakMode());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('the close button closes it', async () => {
    const user = userEvent.setup();
    render(<BreakGame />);
    act(() => openBreakMode());
    await user.click(screen.getByRole('button', { name: 'Close break mode' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('ConnectionBanner break-mode offer', () => {
  test('is offered while reconnecting and opens the game', async () => {
    const user = userEvent.setup();
    render(
      <>
        <ConnectionBanner status="reconnecting" />
        <BreakGame />
      </>,
    );
    await user.click(screen.getByRole('button', { name: /play a quick game/i }));
    expect(screen.getByRole('dialog', { name: 'Take a break' })).toBeInTheDocument();
  });

  test('is not offered for save failures', () => {
    render(<ConnectionBanner status="write-failed" />);
    expect(screen.queryByRole('button', { name: /play a quick game/i })).not.toBeInTheDocument();
  });
});

describe('analytics', () => {
  test('reports how a break was opened and how long it lasted', async () => {
    const user = userEvent.setup();
    render(
      <>
        <ConnectionBanner status="reconnecting" />
        <BreakGame />
      </>,
    );
    await user.click(screen.getByRole('button', { name: /play a quick game/i }));
    expect(track).toHaveBeenCalledWith('break_opened', { source: 'reconnecting' });

    await user.keyboard(' '); // one run
    await user.keyboard('{Escape}');
    expect(track).toHaveBeenCalledWith(
      'break_closed',
      expect.objectContaining({ source: 'reconnecting', duration: '<10s', runs: '1' }),
    );
    expect(track).toHaveBeenCalledTimes(2);
  });

  test('reports a close when the tab goes away mid-break, only once', () => {
    render(<BreakGame />);
    act(() => openBreakMode('menu'));
    window.dispatchEvent(new Event('pagehide'));
    act(() => closeBreakMode());
    const closes = track.mock.calls.filter(([name]) => name === 'break_closed');
    expect(closes).toHaveLength(1);
    expect(closes[0][1]).toMatchObject({ source: 'menu', runs: '0' });
  });

  test('buckets', () => {
    expect(durationBucket(5_000)).toBe('<10s');
    expect(durationBucket(45_000)).toBe('30-60s');
    expect(durationBucket(120_000)).toBe('1-3m');
    expect(durationBucket(20 * 60_000)).toBe('10m+');
    expect(runsBucket(0)).toBe('0');
    expect(runsBucket(4)).toBe('2-5');
    expect(runsBucket(50)).toBe('20+');
  });
});
