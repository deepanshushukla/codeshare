import { useEffect, useId, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Link } from 'react-router-dom';
import { Copy, ExternalLink } from 'lucide-react';
import { requestGalleryListing, withdrawGalleryListing } from '../../lib/gallery';
import {
  fetchPublished,
  fetchRoomPublication,
  publishRoom,
  publishedUrl,
  unpublishRoom,
  type Publication,
  type PublishedRoom,
  type RoomCodeFields,
} from '../../lib/publish';
import dialogStyles from '../feedback/FeedbackDialog.module.scss';
import styles from './PublishDialog.module.scss';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roomId: string;
  code: RoomCodeFields;
  isAnonymous: boolean;
  onToast: (message: string) => void;
};

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; publication: Publication | null }
  | { kind: 'error'; message: string };

/** True when the room's code matches what's on the published page. */
export function matchesPublished(code: RoomCodeFields, published: PublishedRoom): boolean {
  if ('python_code' in code) {
    return code.python_code === published.pythonCode && code.python_packages === published.pythonPackages;
  }
  if ('app_jsx' in code) {
    return (
      code.app_jsx === published.appJsx &&
      code.components_jsx === published.componentsJsx &&
      code.react_css === published.reactCss
    );
  }
  return code.html === published.html && code.css === published.css && code.js === published.js;
}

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
export default function PublishDialog({ open, onOpenChange, roomId, code, isAnonymous, onToast }: Props) {
  const id = useId();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // What the published page currently runs, to tell the user when the room
  // has changes that aren't on it yet. null: unknown (not loaded or failed).
  const [published, setPublished] = useState<PublishedRoom | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setState({ kind: 'loading' });
    setActionError(null);
    setPublished(null);
    fetchRoomPublication(roomId)
      .then(async (publication) => {
        if (!active) return;
        setState({ kind: 'ready', publication });
        if (publication) {
          const snapshot = await fetchPublished(publication.id).catch(() => null);
          if (active) setPublished(snapshot);
        }
      })
      .catch(() => active && setState({ kind: 'error', message: "Couldn't check whether this room is published." }));
    return () => {
      active = false;
    };
  }, [open, roomId]);

  const publication = state.kind === 'ready' ? state.publication : null;
  const link = publication ? publishedUrl(publication.id) : '';
  const outdated = Boolean(publication && published && !matchesPublished(code, published));

  async function handlePublish() {
    setBusy(true);
    setActionError(null);
    try {
      const wasPublished = Boolean(publication);
      const publishedId = await publishRoom(roomId, code);
      // Re-read: republishing a gallery entry sends it back for review.
      setState({ kind: 'ready', publication: await fetchRoomPublication(roomId) });
      setPublished(await fetchPublished(publishedId).catch(() => null));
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

  async function handleGallery(action: 'submit' | 'withdraw') {
    if (!publication) return;
    setBusy(true);
    setActionError(null);
    try {
      if (action === 'submit') await requestGalleryListing(roomId, publication.id);
      else await withdrawGalleryListing(roomId);
      setState({ kind: 'ready', publication: await fetchRoomPublication(roomId) });
      onToast(action === 'submit' ? 'Submitted for the gallery' : 'Removed from the gallery');
    } catch (error) {
      setActionError(error instanceof Error && action === 'submit' ? error.message : "Couldn't update the gallery right now. Try again.");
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
                  Share a read-only copy of this room at its own link. People can run it full screen, view the code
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
                  Anyone with this link can run it, view the code and remix it. They can't edit this room.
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
                {publication.canManage && outdated && (
                  <p className={styles.outdated} role="status">
                    This room has changes that aren't on the published page yet.
                  </p>
                )}
                {publication.canManage && published && !outdated && (
                  <p className={dialogStyles.hint}>The published page is up to date with this room.</p>
                )}
                {publication.canManage ? (
                  <>
                    <button
                      type="button"
                      className={outdated || !published ? dialogStyles.submit : styles.secondary}
                      onClick={handlePublish}
                      disabled={busy}
                    >
                      {busy ? 'Publishing…' : outdated ? 'Publish changes' : 'Update with current code'}
                    </button>
                    <button type="button" className={styles.danger} onClick={handleUnpublish} disabled={busy}>
                      Unpublish
                    </button>
                    <GallerySection
                      publication={publication}
                      isAnonymous={isAnonymous}
                      busy={busy}
                      onSubmit={() => handleGallery('submit')}
                      onWithdraw={() => handleGallery('withdraw')}
                    />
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

const GALLERY_TEXT: Record<Publication['galleryStatus'], string> = {
  none: 'Want more people to find it? Submit it to the public gallery. It shows up there after a quick review.',
  pending: 'Waiting for review. It will appear in the gallery once approved.',
  listed: 'Listed in the gallery. Updating the published version sends it back for review.',
  rejected: "Not accepted for the gallery. You can update it and submit again.",
  hidden: 'Hidden from the gallery after a report. You can update it and submit again.',
};

function GallerySection({
  publication,
  isAnonymous,
  busy,
  onSubmit,
  onWithdraw,
}: {
  publication: Publication;
  isAnonymous: boolean;
  busy: boolean;
  onSubmit: () => void;
  onWithdraw: () => void;
}) {
  const status = publication.galleryStatus;
  const needsAccount = isAnonymous && status === 'none';
  return (
    <section className={styles.gallery} aria-label="Gallery">
      <p className={styles.galleryTitle}>
        Gallery
        {status === 'listed' && (
          <Link to="/explore" className={styles.galleryLink}>
            View gallery
          </Link>
        )}
      </p>
      <p className={dialogStyles.hint}>
        {needsAccount ? 'Log in (menu → Log in) to submit it to the public gallery.' : GALLERY_TEXT[status]}
      </p>
      {publication.canSubmit && (
        <button type="button" className={styles.secondary} onClick={onSubmit} disabled={busy}>
          Submit to gallery
        </button>
      )}
      {(status === 'pending' || status === 'listed') && (
        <button type="button" className={styles.secondary} onClick={onWithdraw} disabled={busy}>
          {status === 'pending' ? 'Withdraw' : 'Remove from gallery'}
        </button>
      )}
    </section>
  );
}
