import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const gallery = {
  listGallery: vi.fn(),
  isGalleryAdmin: vi.fn(),
  listGalleryReview: vi.fn(),
  getGalleryStatus: vi.fn(),
  moderateGallery: vi.fn(),
};
vi.mock('../lib/gallery', () => ({
  GALLERY_PAGE_SIZE: 2,
  listGallery: (...a: unknown[]) => gallery.listGallery(...a),
  isGalleryAdmin: (...a: unknown[]) => gallery.isGalleryAdmin(...a),
  listGalleryReview: (...a: unknown[]) => gallery.listGalleryReview(...a),
  getGalleryStatus: (...a: unknown[]) => gallery.getGalleryStatus(...a),
  moderateGallery: (...a: unknown[]) => gallery.moderateGallery(...a),
}));
const fetchPublished = vi.fn();
vi.mock('../lib/publish', () => ({ fetchPublished: (...a: unknown[]) => fetchPublished(...a) }));
const authState = { userId: 'u1', email: 'me@x.com', isAnonymous: false, loading: false };
vi.mock('../features/auth/useAuthUser', () => ({ useAuthUser: () => authState }));
vi.mock('../features/auth/AuthModal', () => ({ default: () => null }));

import Explore from './Explore';
import Review from './Review';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/explore" element={<Explore />} />
        <Route path="/review" element={<Review />} />
        <Route path="/review/:publishId" element={<Review />} />
      </Routes>
    </MemoryRouter>,
  );
}

const entry = (id: string, title: string, listedAt: string) => ({ id, title, sessionType: 'web', listedAt });

beforeEach(() => {
  Object.values(gallery).forEach((fn) => fn.mockReset());
  fetchPublished.mockReset();
  Object.assign(authState, { userId: 'u1', isAnonymous: false, loading: false });
});

describe('Explore', () => {
  test('lists entries as links to their pages and pages with Load more', async () => {
    gallery.listGallery
      .mockResolvedValueOnce([entry('aaaaaaaaaaaaaaaa', 'Snake', 't2'), entry('bbbbbbbbbbbbbbbb', 'Pong', 't1')])
      .mockResolvedValueOnce([entry('cccccccccccccccc', 'Tetris', 't0')]);
    renderAt('/explore');
    expect(await screen.findByRole('link', { name: /Snake/ })).toHaveAttribute('href', '/p/aaaaaaaaaaaaaaaa');
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('link', { name: /Tetris/ })).toBeInTheDocument();
    expect(gallery.listGallery).toHaveBeenLastCalledWith('t1', null);
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  test('says how to get in when empty', async () => {
    gallery.listGallery.mockResolvedValue([]);
    renderAt('/explore');
    expect(await screen.findByText(/Nothing here yet/)).toBeInTheDocument();
  });

  test('the Python filter lists only Python entries, and Load more keeps the filter', async () => {
    gallery.listGallery
      .mockResolvedValueOnce([entry('aaaaaaaaaaaaaaaa', 'Snake', 't2')])
      // A full page (the mocked GALLERY_PAGE_SIZE is 2), so Load more shows.
      .mockResolvedValueOnce([entry('pppppppppppppppp', 'Plot 0', 't9'), entry('qqqqqqqqqqqqqqqq', 'Plot 1', 't8')])
      .mockResolvedValueOnce([]);
    renderAt('/explore');
    await screen.findByRole('link', { name: /Snake/ });
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'Python' }));
    expect(screen.getByRole('button', { name: 'Python' })).toHaveAttribute('aria-pressed', 'true');
    expect(gallery.listGallery).toHaveBeenLastCalledWith(undefined, 'python');
    expect(await screen.findByRole('link', { name: /Plot 0/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(gallery.listGallery).toHaveBeenLastCalledWith('t8', 'python');
  });

  test('a ?type=python link opens filtered, with a Python-specific empty state', async () => {
    gallery.listGallery.mockResolvedValue([]);
    renderAt('/explore?type=python');
    expect(await screen.findByText(/No Python projects in the gallery yet/)).toBeInTheDocument();
    expect(gallery.listGallery).toHaveBeenCalledWith(undefined, 'python');
    expect(screen.getByRole('button', { name: 'Python' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('an unknown ?type falls back to All', async () => {
    gallery.listGallery.mockResolvedValue([]);
    renderAt('/explore?type=cobol');
    await screen.findByText(/Nothing here yet/);
    expect(gallery.listGallery).toHaveBeenCalledWith(undefined, null);
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Review', () => {
  test('a non-admin sees no queue', async () => {
    gallery.isGalleryAdmin.mockResolvedValue(false);
    renderAt('/review');
    expect(await screen.findByText(/Only the CodeShare maintainer/)).toBeInTheDocument();
    expect(gallery.listGalleryReview).not.toHaveBeenCalled();
  });

  test('an anonymous visitor is not even checked, and gets Log in', async () => {
    authState.isAnonymous = true;
    renderAt('/review/aaaaaaaaaaaaaaaa');
    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument();
    expect(gallery.isGalleryAdmin).not.toHaveBeenCalled();
  });

  test('the admin approves a pending entry', async () => {
    gallery.isGalleryAdmin.mockResolvedValue(true);
    fetchPublished.mockResolvedValue({
      id: 'aaaaaaaaaaaaaaaa', sessionType: 'web', title: 'Snake', html: '<p>s</p>', css: '', js: '', appJsx: '', componentsJsx: '', reactCss: '', updatedAt: 't',
    });
    gallery.getGalleryStatus.mockResolvedValue('pending');
    gallery.moderateGallery.mockResolvedValue('listed');
    renderAt('/review/aaaaaaaaaaaaaaaa');
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(gallery.moderateGallery).toHaveBeenCalledWith('aaaaaaaaaaaaaaaa', 'approve');
    expect(await screen.findByText('Listed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide' })).toBeInTheDocument();
  });

  test('the admin queue links to each entry', async () => {
    gallery.isGalleryAdmin.mockResolvedValue(true);
    gallery.listGalleryReview.mockResolvedValue([{ ...entry('aaaaaaaaaaaaaaaa', 'Snake', ''), status: 'pending', submittedAt: 't' }]);
    renderAt('/review');
    expect(await screen.findByRole('link', { name: /Snake/ })).toHaveAttribute('href', '/review/aaaaaaaaaaaaaaaa');
  });
});
