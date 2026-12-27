import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const fetchRoomPublication = vi.fn();
const publishRoom = vi.fn();
const unpublishRoom = vi.fn();
vi.mock('../../lib/publish', () => ({
  fetchRoomPublication: (...args: unknown[]) => fetchRoomPublication(...args),
  publishRoom: (...args: unknown[]) => publishRoom(...args),
  unpublishRoom: (...args: unknown[]) => unpublishRoom(...args),
  publishedUrl: (id: string) => `https://codeshare.in/p/${id}`,
}));

import PublishDialog from './PublishDialog';

const CODE = { html: '<h1>hi</h1>', css: '', js: '' };
const onToast = vi.fn();

function renderDialog() {
  return render(<PublishDialog open onOpenChange={() => {}} roomId="room1" code={CODE} onToast={onToast} />);
}

beforeEach(() => {
  fetchRoomPublication.mockReset();
  publishRoom.mockReset();
  unpublishRoom.mockReset();
  onToast.mockReset();
});

describe('PublishDialog', () => {
  test('publishes the current code and shows the link', async () => {
    fetchRoomPublication.mockResolvedValue(null);
    publishRoom.mockResolvedValue('abc123');
    renderDialog();
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    expect(publishRoom).toHaveBeenCalledWith('room1', CODE);
    expect(await screen.findByLabelText('Published link')).toHaveValue('https://codeshare.in/p/abc123');
    expect(onToast).toHaveBeenCalledWith('Published');
  });

  test('a published room can be updated or unpublished by its publisher', async () => {
    fetchRoomPublication.mockResolvedValue({ id: 'abc123', updatedAt: 't', canManage: true });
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
    fetchRoomPublication.mockResolvedValue({ id: 'abc123', updatedAt: 't', canManage: false });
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
});
