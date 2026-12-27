import { beforeEach, describe, expect, test, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('./supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args) },
}));

import { fetchPublished, fetchRoomPublication, publishRoom, unpublishRoom } from './publish';

beforeEach(() => {
  rpc.mockReset();
});

describe('publish', () => {
  test('saves the code on screen before taking the snapshot', async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: 'pub123', error: null });
    const id = await publishRoom('room1', { html: '<h1>x</h1>', css: '', js: 'go()' });
    expect(id).toBe('pub123');
    expect(rpc.mock.calls).toEqual([
      ['save_session', { p_id: 'room1', p_fields: { html: '<h1>x</h1>', css: '', js: 'go()' } }],
      ['publish_session', { p_session_id: 'room1' }],
    ]);
  });

  test('does not publish when saving fails', async () => {
    rpc.mockResolvedValueOnce({ data: false, error: null });
    await expect(publishRoom('room1', { html: '', css: '', js: '' })).rejects.toThrow();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  test('surfaces the server error message', async () => {
    rpc
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'already published by someone else' } });
    await expect(publishRoom('room1', { html: '', css: '', js: '' })).rejects.toThrow('already published by someone else');
  });

  test('reads a room publication, or null', async () => {
    rpc.mockResolvedValueOnce({ data: [{ id: 'p1', updated_at: 't', can_manage: true }], error: null });
    expect(await fetchRoomPublication('room1')).toEqual({ id: 'p1', updatedAt: 't', canManage: true, galleryStatus: 'none', canSubmit: false });
    rpc.mockResolvedValueOnce({ data: [{ id: 'p1', updated_at: 't', can_manage: true, gallery_status: 'listed', can_submit: false }], error: null });
    expect(await fetchRoomPublication('room1')).toMatchObject({ galleryStatus: 'listed' });
    rpc.mockResolvedValueOnce({ data: [], error: null });
    expect(await fetchRoomPublication('room1')).toBeNull();
  });

  test('maps a published row', async () => {
    rpc.mockResolvedValueOnce({
      data: [{ id: 'p1', session_type: 'react', title: 'T', html: '', css: '', js: '', app_jsx: 'A', components_jsx: 'C', react_css: 'R', updated_at: 't' }],
      error: null,
    });
    expect(await fetchPublished('p1')).toMatchObject({ sessionType: 'react', appJsx: 'A', componentsJsx: 'C', reactCss: 'R' });
    rpc.mockResolvedValueOnce({ data: [], error: null });
    expect(await fetchPublished('nope')).toBeNull();
  });

  test('unpublish calls the function', async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null });
    await unpublishRoom('room1');
    expect(rpc).toHaveBeenCalledWith('unpublish_session', { p_session_id: 'room1' });
  });
});
