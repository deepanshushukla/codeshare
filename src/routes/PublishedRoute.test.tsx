import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const fetchPublished = vi.fn();
vi.mock('../lib/publish', () => ({ fetchPublished: (...args: unknown[]) => fetchPublished(...args) }));
const createRoom = vi.fn();
vi.mock('../lib/rooms', () => ({ createRoom: (...args: unknown[]) => createRoom(...args) }));
vi.mock('../lib/supabase', () => ({
  ensureAnonymousSession: vi.fn(async () => 'user-9'),
  supabase: { rpc: vi.fn(), auth: { getSession: vi.fn() } },
}));
vi.mock('../lib/randomId', () => ({ generateSessionId: () => 'newroom12345' }));

import PublishedRoute from './PublishedRoute';
import { SANDBOX_PERMISSIONS } from '../lib/sandbox';

const ROOM = {
  id: 'pub1',
  sessionType: 'web' as const,
  title: 'Snake',
  html: '<canvas id="c"></canvas>',
  css: 'body{margin:0}',
  js: 'start()',
  appJsx: '',
  componentsJsx: '',
  reactCss: '',
  updatedAt: 't',
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/p/:publishId" element={<PublishedRoute />} />
        <Route path="/code/:sessionId" element={<p>room page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  fetchPublished.mockReset();
  createRoom.mockReset().mockResolvedValue({ error: null });
});

describe('PublishedRoute', () => {
  test('runs the snapshot in the sandboxed iframe', async () => {
    fetchPublished.mockResolvedValue(ROOM);
    renderAt('/p/pub1');
    await screen.findByRole('heading', { name: 'Snake' });
    // Nothing runs until Play.
    expect(document.querySelector('iframe')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    const frame = document.querySelector('iframe')!;
    expect(fetchPublished).toHaveBeenCalledWith('pub1');
    expect(frame.getAttribute('sandbox')).toBe(SANDBOX_PERMISSIONS);
    expect(frame.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(frame.getAttribute('srcdoc')).toContain('start()');
    expect(screen.getByRole('heading', { name: 'Snake' })).toBeInTheDocument();
  });

  test('shows 404 for an unknown or unpublished link', async () => {
    fetchPublished.mockResolvedValue(null);
    renderAt('/p/gone');
    expect(await screen.findByText('404')).toBeInTheDocument();
  });

  test('View code shows only the non-empty files', async () => {
    fetchPublished.mockResolvedValue({ ...ROOM, css: '' });
    renderAt('/p/pub1');
    await userEvent.click(await screen.findByRole('button', { name: /code/i }));
    expect(screen.getByRole('tab', { name: 'index.html' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'style.css' })).toBeNull();
    await userEvent.click(screen.getByRole('tab', { name: 'script.js' }));
    expect(screen.getByText('start()')).toBeInTheDocument();
  });

  test('Remix copies the code into a new room the visitor owns', async () => {
    fetchPublished.mockResolvedValue(ROOM);
    renderAt('/p/pub1');
    await userEvent.click(await screen.findByRole('button', { name: /remix/i }));
    expect(await screen.findByText('room page')).toBeInTheDocument();
    expect(createRoom).toHaveBeenCalledWith({
      id: 'newroom12345',
      session_type: 'web',
      is_private: false,
      owner_id: 'user-9',
      title: 'Snake',
      html: ROOM.html,
      css: ROOM.css,
      js: ROOM.js,
    });
  });

  test('a failed remix stays on the page and says so', async () => {
    fetchPublished.mockResolvedValue(ROOM);
    createRoom.mockResolvedValue({ error: { message: 'nope' } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderAt('/p/pub1');
    await userEvent.click(await screen.findByRole('button', { name: /remix/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't create your copy");
  });
});
