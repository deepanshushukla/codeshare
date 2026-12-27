import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const fetchRoomPublication = vi.fn();
const fetchPublished = vi.fn();
const publishRoom = vi.fn();
const unpublishRoom = vi.fn();
vi.mock('../../lib/publish', () => ({
  fetchRoomPublication: (...args: unknown[]) => fetchRoomPublication(...args),
  fetchPublished: (...args: unknown[]) => fetchPublished(...args),
  publishRoom: (...args: unknown[]) => publishRoom(...args),
  unpublishRoom: (...args: unknown[]) => unpublishRoom(...args),
  publishedUrl: (id: string) => `https://codeshare.in/p/${id}`,
}));

const requestGalleryListing = vi.fn();
const withdrawGalleryListing = vi.fn();
vi.mock('../../lib/gallery', () => ({
  requestGalleryListing: (...args: unknown[]) => requestGalleryListing(...args),
  withdrawGalleryListing: (...args: unknown[]) => withdrawGalleryListing(...args),
}));

import { MemoryRouter } from 'react-router-dom';
import PublishDialog from './PublishDialog';

const CODE = { html: '<h1>hi</h1>', css: '', js: '' };
const onToast = vi.fn();

function renderDialog(isAnonymous = false) {
  return render(
    <MemoryRouter>
      <PublishDialog open onOpenChange={() => {}} roomId="room1" code={CODE} isAnonymous={isAnonymous} onToast={onToast} />
    </MemoryRouter>,
  );
}

const pub = (over: Record<string, unknown> = {}) => ({
  id: 'abc123',
  updatedAt: 't',
  canManage: true,
  galleryStatus: 'none',
  canSubmit: true,
  ...over,
});

beforeEach(() => {
  fetchRoomPublication.mockReset();
  fetchPublished.mockReset().mockResolvedValue(null);
  publishRoom.mockReset();
  unpublishRoom.mockReset();
  onToast.mockReset();
  requestGalleryListing.mockReset();
  withdrawGalleryListing.mockReset();
});

describe('PublishDialog', () => {
  test('publishes the current code and shows the link', async () => {
    fetchRoomPublication.mockResolvedValueOnce(null).mockResolvedValue(pub());
    publishRoom.mockResolvedValue('abc123');
    renderDialog();
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    expect(publishRoom).toHaveBeenCalledWith('room1', CODE);
    expect(await screen.findByLabelText('Published link')).toHaveValue('https://codeshare.in/p/abc123');
    expect(onToast).toHaveBeenCalledWith('Published');
  });

  test('a published room can be updated or unpublished by its publisher', async () => {
    fetchRoomPublication.mockResolvedValue(pub());
    publishRoom.mockResolvedValue('abc123');
    unpublishRoom.mockResolvedValue(undefined);
    renderDialog();
    await userEvent.click(await screen.findByRole('button', { name: 'Update with current code' }));
    expect(onToast).toHaveBeenCalledWith('Published version updated');
    await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }));
    expect(unpublishRoom).toHaveBeenCalledWith('room1');
    expect(await screen.findByRole('button', { name: 'Publish' })).toBeInTheDocument();
  });

  test('someone else in the room sees the link but no controls', async () => {
    fetchRoomPublication.mockResolvedValue(pub({ canManage: false, canSubmit: false }));
    renderDialog();
    expect(await screen.findByText('Published by someone else in this room.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Unpublish' })).toBeNull();
  });

  test('explains when someone else already published it', async () => {
    fetchRoomPublication.mockResolvedValue(null);
    publishRoom.mockRejectedValue(new Error('already published by someone else'));
    renderDialog();
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else in this room already published it');
  });

  test('submits to the gallery, then shows it waiting for review', async () => {
    fetchRoomPublication.mockResolvedValueOnce(pub()).mockResolvedValue(pub({ galleryStatus: 'pending', canSubmit: false }));
    requestGalleryListing.mockResolvedValue(undefined);
    renderDialog();
    await userEvent.click(await screen.findByRole('button', { name: 'Submit to gallery' }));
    expect(requestGalleryListing).toHaveBeenCalledWith('room1', 'abc123');
    expect(await screen.findByText(/Waiting for review/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeInTheDocument();
  });

  test('an anonymous publisher is told to log in to submit', async () => {
    fetchRoomPublication.mockResolvedValue(pub({ canSubmit: false }));
    renderDialog(true);
    expect(await screen.findByText(/Log in .* to submit it to the public gallery/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit to gallery' })).toBeNull();
  });

  test('a listed entry can be removed from the gallery', async () => {
    fetchRoomPublication.mockResolvedValueOnce(pub({ galleryStatus: 'listed', canSubmit: false })).mockResolvedValue(pub());
    withdrawGalleryListing.mockResolvedValue(undefined);
    renderDialog();
    await userEvent.click(await screen.findByRole('button', { name: 'Remove from gallery' }));
    expect(withdrawGalleryListing).toHaveBeenCalledWith('room1');
    expect(onToast).toHaveBeenCalledWith('Removed from the gallery');
  });

  test('says when the room has changes the published page lacks, and publishes them', async () => {
    const snapshot = (html: string) => ({ id: 'abc123', sessionType: 'web', title: '', html, css: '', js: '', appJsx: '', componentsJsx: '', reactCss: '', updatedAt: 't' });
    fetchRoomPublication.mockResolvedValue(pub());
    fetchPublished.mockResolvedValueOnce(snapshot('<h1>old</h1>')).mockResolvedValue(snapshot(CODE.html));
    publishRoom.mockResolvedValue('abc123');
    renderDialog();
    expect(await screen.findByText(/changes that aren't on the published page/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Publish changes' }));
    expect(publishRoom).toHaveBeenCalledWith('room1', CODE);
    expect(await screen.findByText('The published page is up to date with this room.')).toBeInTheDocument();
  });
});
