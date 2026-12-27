import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuthUser } from '../features/auth/useAuthUser';
import AuthModal from '../features/auth/AuthModal';
import {
  getGalleryStatus,
  isGalleryAdmin,
  listGalleryReview,
  moderateGallery,
  type ModerationAction,
  type ReviewEntry,
} from '../lib/gallery';
import { fetchPublished, type GalleryStatus, type PublishedRoom } from '../lib/publish';
import { SANDBOX_PERMISSIONS, buildReactSandboxDocument, buildSandboxDocument } from '../lib/sandbox';
import styles from './Gallery.module.scss';

const STATUS_LABEL: Record<GalleryStatus, string> = {
  none: 'Not submitted',
  pending: 'Waiting for review',
  listed: 'Listed',
  rejected: 'Rejected',
  hidden: 'Hidden',
};

const ACTIONS: Record<GalleryStatus, Array<{ action: ModerationAction; label: string; primary?: boolean }>> = {
  pending: [
    { action: 'approve', label: 'Approve', primary: true },
    { action: 'reject', label: 'Reject' },
    { action: 'hide', label: 'Hide' },
  ],
  listed: [
    { action: 'hide', label: 'Hide' },
    { action: 'unlist', label: 'Remove from gallery' },
  ],
  hidden: [
    { action: 'approve', label: 'List again', primary: true },
    { action: 'unlist', label: 'Remove from gallery' },
  ],
  rejected: [],
  none: [],
};

/**
 * /review and /review/:publishId -- the maintainer's gallery queue. Links in
 * the submission emails land here. Every action is checked server-side
 * (is_gallery_admin), so this page is only the interface.
 */
export default function Review() {
  const { publishId } = useParams<{ publishId?: string }>();
  const { userId, isAnonymous, loading } = useAuthUser();
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);

  useEffect(() => {
    if (loading) return;
    let active = true;
    setAdmin(null);
    if (!userId || isAnonymous) {
      setAdmin(false);
      return;
    }
    isGalleryAdmin().then((ok) => active && setAdmin(ok));
    return () => {
      active = false;
    };
  }, [userId, isAnonymous, loading]);

  return (
    <div className={styles.page}>
      <title>Gallery review · CodeShare</title>
      <meta name="robots" content="noindex" />
      <header className={styles.bar}>
        <Link to="/" className={styles.logo} aria-label="CodeShare home">
          <span className={styles.brace}>{'{'}</span>CodeShare<span className={styles.brace}>{'}'}</span>
        </Link>
        <Link to="/review" className={styles.barAction}>
          Queue
        </Link>
        <Link to="/explore" className={styles.barAction}>
          Explore
        </Link>
      </header>
      <main className={styles.main}>
        {(loading || admin === null) && <p className={styles.note}>Loading…</p>}
        {admin === false && (
          <div className={styles.gate}>
            <h1 className={styles.heading}>Gallery review</h1>
            <p className={styles.note}>Only the CodeShare maintainer can review gallery entries.</p>
            {(isAnonymous || !userId) && (
              <>
                <button type="button" className={styles.more} onClick={() => setLoginOpen(true)}>
                  Log in
                </button>
                <AuthModal open={loginOpen} onOpenChange={setLoginOpen} initialMode="login" />
              </>
            )}
          </div>
        )}
        {admin === true && (publishId ? <ReviewOne publishId={publishId} /> : <ReviewQueue />)}
      </main>
    </div>
  );
}

function ReviewQueue() {
  const [entries, setEntries] = useState<ReviewEntry[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    listGalleryReview()
      .then(setEntries)
      .catch(() => setError(true));
  }, []);

  return (
    <>
      <h1 className={styles.heading}>Gallery review</h1>
      {error && <p className={styles.note}>Couldn't load the queue.</p>}
      {entries && entries.length === 0 && <p className={styles.note}>Nothing waiting, nothing listed.</p>}
      {entries && entries.length > 0 && (
        <ul className={styles.queue}>
          {entries.map((entry) => (
            <li key={entry.id}>
              <Link to={`/review/${entry.id}`} className={styles.queueRow}>
                <span className={styles.cardTitle}>{entry.title.trim() || 'Untitled'}</span>
                <span className={styles.status} data-status={entry.status}>
                  {STATUS_LABEL[entry.status]}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ReviewOne({ publishId }: { publishId: string }) {
  const [room, setRoom] = useState<PublishedRoom | null | undefined>(undefined);
  const [status, setStatus] = useState<GalleryStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([fetchPublished(publishId), getGalleryStatus(publishId)])
      .then(([r, s]) => {
        if (!active) return;
        setRoom(r);
        setStatus(s);
      })
      .catch(() => active && setError("Couldn't load this entry."));
    return () => {
      active = false;
    };
  }, [publishId]);

  const srcDoc = useMemo(() => {
    if (!room) return '';
    return room.sessionType === 'react'
      ? buildReactSandboxDocument(room.appJsx, room.componentsJsx, room.reactCss)
      : buildSandboxDocument(room.html, room.css, room.js);
  }, [room]);

  async function act(action: ModerationAction) {
    setBusy(true);
    setError(null);
    try {
      setStatus(await moderateGallery(publishId, action));
    } catch {
      setError("That didn't work. It may have changed since this page loaded; refresh and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (room === null) return <p className={styles.note}>This entry no longer exists (it was unpublished).</p>;
  if (room === undefined) return error ? <p className={styles.note}>{error}</p> : <p className={styles.note}>Loading…</p>;

  return (
    <>
      <div className={styles.reviewHead}>
        <h1 className={styles.heading}>{room.title.trim() || 'Untitled'}</h1>
        {status && (
          <span className={styles.status} data-status={status}>
            {STATUS_LABEL[status]}
          </span>
        )}
      </div>
      <div className={styles.actions}>
        {status &&
          ACTIONS[status].map(({ action, label, primary }) => (
            <button
              key={action}
              type="button"
              className={primary ? styles.primaryButton : styles.more}
              onClick={() => act(action)}
              disabled={busy}
            >
              {label}
            </button>
          ))}
        <a className={styles.more} href={`/p/${publishId}`} target="_blank" rel="noreferrer">
          Open full page
        </a>
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <iframe className={styles.preview} title="Preview" srcDoc={srcDoc} sandbox={SANDBOX_PERMISSIONS} />
      <details className={styles.source}>
        <summary>Code</summary>
        {(room.sessionType === 'react'
          ? [
              ['App.jsx', room.appJsx],
              ['components.jsx', room.componentsJsx],
              ['styles.css', room.reactCss],
            ]
          : [
              ['index.html', room.html],
              ['style.css', room.css],
              ['script.js', room.js],
            ]
        )
          .filter(([, code]) => code.trim())
          .map(([name, code]) => (
            <div key={name}>
              <p className={styles.fileName}>{name}</p>
              <pre className={styles.code}>{code}</pre>
            </div>
          ))}
      </details>
    </>
  );
}
