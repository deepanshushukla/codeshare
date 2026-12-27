import { useEffect, useId, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Copy, ExternalLink } from 'lucide-react';
import {
  fetchRoomPublication,
  publishRoom,
  publishedUrl,
  unpublishRoom,
  type Publication,
  type RoomCodeFields,
} from '../../lib/publish';
import dialogStyles from '../feedback/FeedbackDialog.module.scss';
import styles from './PublishDialog.module.scss';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roomId: string;
  code: RoomCodeFields;
  onToast: (message: string) => void;
};

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; publication: Publication | null }
  | { kind: 'error'; message: string };

function friendlyError(message: string): string {
  if (message.includes('already published by someone else')) {
    return 'Someone else in this room already published it. Only they or the room owner can update it.';
  }
  return "Couldn't publish right now. Check your connection and try again.";
}

/**
 * Publish this room as a frozen, read-only copy at /p/:id: full-screen output
 * with View code and Remix, so a finished game or demo can be shared without
 * handing out the editable room link.
 */
export default function PublishDialog({ open, onOpenChange, roomId, code, onToast }: Props) {
  const id = useId();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setState({ kind: 'loading' });
    setActionError(null);
    fetchRoomPublication(roomId)
      .then((publication) => active && setState({ kind: 'ready', publication }))
      .catch(() => active && setState({ kind: 'error', message: "Couldn't check whether this room is published." }));
    return () => {
      active = false;
    };
  }, [open, roomId]);

  const publication = state.kind === 'ready' ? state.publication : null;
  const link = publication ? publishedUrl(publication.id) : '';

  async function handlePublish() {
    setBusy(true);
    setActionError(null);
    try {
      const wasPublished = Boolean(publication);
      const publishedId = await publishRoom(roomId, code);
      setState({ kind: 'ready', publication: { id: publishedId, updatedAt: new Date().toISOString(), canManage: true } });
      onToast(wasPublished ? 'Published version updated' : 'Published');
    } catch (error) {
      setActionError(friendlyError(error instanceof Error ? error.message : ''));
    } finally {
      setBusy(false);
    }
  }

  async function handleUnpublish() {
    setBusy(true);
    setActionError(null);
    try {
      await unpublishRoom(roomId);
      setState({ kind: 'ready', publication: null });
      onToast('Unpublished. The link no longer works');
    } catch {
      setActionError("Couldn't unpublish right now. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(link);
      onToast('Published link copied');
    } catch {
      onToast("Couldn't copy. Select the link and copy it instead");
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={dialogStyles.overlay} />
        <Dialog.Content className={dialogStyles.content} aria-describedby={`${id}-desc`}>
          <div className={dialogStyles.header}>
            <Dialog.Title className={dialogStyles.title}>{publication ? 'Published' : 'Publish'}</Dialog.Title>
            <Dialog.Close className={dialogStyles.close} aria-label="Close">
              <svg width="14" height="14" viewBox="0 0 24 24" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' }}>
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </Dialog.Close>
          </div>

          <div className={dialogStyles.form}>
            {state.kind === 'loading' && (
              <p id={`${id}-desc`} className={dialogStyles.hint}>
                Checking…
              </p>
            )}

            {state.kind === 'error' && (
              <p id={`${id}-desc`} className={dialogStyles.error} role="alert">
                {state.message}
              </p>
            )}

            {state.kind === 'ready' && !publication && (
              <>
                <p id={`${id}-desc`} className={dialogStyles.hint}>
                  Share a read-only copy of this room at its own link. People can play it full screen, view the code
                  and remix it, but they can't change yours. Edits you make here later only show up there when you publish again.
                </p>
                <button type="button" className={dialogStyles.submit} onClick={handlePublish} disabled={busy}>
                  {busy ? 'Publishing…' : 'Publish'}
                </button>
              </>
            )}

            {state.kind === 'ready' && publication && (
              <>
                <p id={`${id}-desc`} className={dialogStyles.hint}>
                  Anyone with this link can play it, view the code and remix it. They can't edit this room.
                </p>
                <div className={styles.linkRow}>
                  <input
                    className={dialogStyles.input}
                    value={link}
                    readOnly
                    aria-label="Published link"
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <button type="button" className={styles.iconButton} onClick={handleCopy} aria-label="Copy published link" title="Copy link">
                    <Copy size={15} aria-hidden="true" />
                  </button>
                  <a className={styles.iconButton} href={link} target="_blank" rel="noreferrer" aria-label="Open published page" title="Open">
                    <ExternalLink size={15} aria-hidden="true" />
                  </a>
                </div>
                {publication.canManage ? (
                  <>
                    <button type="button" className={dialogStyles.submit} onClick={handlePublish} disabled={busy}>
                      {busy ? 'Working…' : 'Update with current code'}
                    </button>
                    <button type="button" className={styles.danger} onClick={handleUnpublish} disabled={busy}>
                      Unpublish
                    </button>
                  </>
                ) : (
                  <p className={dialogStyles.hint}>Published by someone else in this room.</p>
                )}
              </>
            )}

            {actionError && (
              <p className={dialogStyles.error} role="alert">
                {actionError}
              </p>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
