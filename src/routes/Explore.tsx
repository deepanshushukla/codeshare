import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageSeo from '../lib/seo';
import AdSlot from '../features/ads/AdSlot';
import { GALLERY_PAGE_SIZE, listGallery, type GalleryEntry } from '../lib/gallery';
import { avatarColorFor } from '../lib/avatarColor';
import { isSessionType, type SessionType } from '../features/session/sessionType';
import styles from './Gallery.module.scss';

// The type filter, kept in the URL (?type=python) so a filtered view can be
// linked to. The order matches the landing page's "Start with" choices.
const FILTERS: { type: SessionType | null; label: string; empty: string }[] = [
  { type: null, label: 'All', empty: '' },
  { type: 'web', label: 'Web', empty: 'No HTML · CSS · JS projects in the gallery yet.' },
  { type: 'react', label: 'React', empty: 'No React projects in the gallery yet.' },
  { type: 'python', label: 'Python', empty: 'No Python projects in the gallery yet.' },
];

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; entries: GalleryEntry[]; more: boolean };

/** /explore -- the public gallery of approved published rooms, newest first. */
export default function Explore() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const rawType = searchParams.get('type');
  const type: SessionType | null = rawType && isSessionType(rawType) ? rawType : null;
  const filter = FILTERS.find((f) => f.type === type) ?? FILTERS[0];

  useEffect(() => {
    let active = true;
    setState({ kind: 'loading' });
    listGallery(undefined, type)
      .then((entries) => active && setState({ kind: 'ready', entries, more: entries.length === GALLERY_PAGE_SIZE }))
      .catch(() => active && setState({ kind: 'error' }));
    return () => {
      active = false;
    };
  }, [type]);

  function chooseFilter(next: SessionType | null) {
    setSearchParams(next ? { type: next } : {}, { replace: true });
  }

  const loadMore = useCallback(async () => {
    if (state.kind !== 'ready' || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await listGallery(state.entries[state.entries.length - 1]?.listedAt, type);
      setState({ kind: 'ready', entries: [...state.entries, ...next], more: next.length === GALLERY_PAGE_SIZE });
    } catch {
      // Keep what's shown; the button stays for another try.
    } finally {
      setLoadingMore(false);
    }
  }, [state, loadingMore, type]);

  return (
    <div className={styles.page}>
      <PageSeo
        title="Explore — games and demos made on CodeShare"
        description="Play games and demos people built on CodeShare, read their code, and remix them into your own room."
        path="/explore"
      />
      <header className={styles.bar}>
        <Link to="/" className={styles.logo} aria-label="CodeShare home">
          <span className={styles.brace}>{'{'}</span>CodeShare<span className={styles.brace}>{'}'}</span>
        </Link>
        <Link to="/" className={styles.barAction}>
          New room
        </Link>
      </header>

      <main className={styles.main}>
        <h1 className={styles.heading}>Explore</h1>
        <p className={styles.lede}>Games and demos people made on CodeShare. Play them, read the code, remix them.</p>

        <div className={styles.filters} role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              type="button"
              className={styles.filter}
              aria-pressed={f.type === type}
              onClick={() => chooseFilter(f.type)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {state.kind === 'loading' && <p className={styles.note}>Loading…</p>}
        {state.kind === 'error' && <p className={styles.note}>Couldn't load the gallery. Try refreshing.</p>}
        {state.kind === 'ready' && state.entries.length === 0 && (
          <p className={styles.note}>
            {filter.empty ? `${filter.empty} ` : 'Nothing here yet. '}
            Build something, choose <strong>Publish</strong> in the room menu, then submit it to the gallery.
          </p>
        )}

        {state.kind === 'ready' && state.entries.length > 0 && (
          <ul className={styles.grid}>
            {state.entries.map((entry) => (
              <li key={entry.id}>
                <GalleryCard entry={entry} />
              </li>
            ))}
          </ul>
        )}

        {state.kind === 'ready' && state.more && (
          <button type="button" className={styles.more} onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? 'Loading…' : 'Load more'}
          </button>
        )}

        <AdSlot className={styles.adSlot} />
      </main>
    </div>
  );
}

function GalleryCard({ entry }: { entry: GalleryEntry }) {
  const title = entry.title.trim() || 'Untitled';
  const color = avatarColorFor(entry.id);
  return (
    <Link to={`/p/${entry.id}`} className={styles.card}>
      <span className={styles.tile} style={{ background: color.bg, color: color.ink }} aria-hidden="true">
        {Array.from(title)[0]?.toUpperCase()}
      </span>
      <span className={styles.cardBody}>
        <span className={styles.cardTitle}>{title}</span>
        <span className={styles.badge}>{entry.sessionType === 'react' ? 'React' : entry.sessionType === 'python' ? 'Python' : 'HTML · CSS · JS'}</span>
      </span>
    </Link>
  );
}
