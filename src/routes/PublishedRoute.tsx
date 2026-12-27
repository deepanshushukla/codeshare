import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Code2, Flag, GitFork, Maximize2, Play, RotateCw, ShieldAlert, X } from 'lucide-react';
import { fetchPublished, type PublishedRoom } from '../lib/publish';
import { SANDBOX_PERMISSIONS, buildReactSandboxDocument, buildSandboxDocument } from '../lib/sandbox';
import { createRoom } from '../lib/rooms';
import { ensureAnonymousSession } from '../lib/supabase';
import { generateSessionId } from '../lib/randomId';
import FeedbackDialog from '../features/feedback/FeedbackDialog';
import NotFound from './NotFound';
import styles from './PublishedRoute.module.scss';

type LoadState = { kind: 'loading' } | { kind: 'missing' } | { kind: 'error' } | { kind: 'ready'; room: PublishedRoom };

function sourceFiles(room: PublishedRoom): Array<{ name: string; code: string }> {
  const files =
    room.sessionType === 'react'
      ? [
          { name: 'App.jsx', code: room.appJsx },
          { name: 'components.jsx', code: room.componentsJsx },
          { name: 'styles.css', code: room.reactCss },
        ]
      : [
          { name: 'index.html', code: room.html },
          { name: 'style.css', code: room.css },
          { name: 'script.js', code: room.js },
        ];
  return files.filter((file) => file.code.trim());
}

/**
 * /p/:publishId -- a published, read-only snapshot of a room: the output full
 * screen, with View code, Remix (copy into a new room of your own) and Report.
 * The code runs in the same sandboxed iframe as the editor's Output (see
 * OutputFrame.tsx for why SANDBOX_PERMISSIONS never includes allow-same-origin).
 */
export default function PublishedRoute() {
  const { publishId = '' } = useParams<{ publishId: string }>();
  const navigate = useNavigate();
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [runToken, setRunToken] = useState(0);
  // Nothing runs until the visitor presses Play: it gives the game keyboard
  // focus at a moment they chose, and keeps unasked-for code (alerts, sound)
  // from starting the instant someone opens a shared link.
  const [playing, setPlaying] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [activeFile, setActiveFile] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [remixing, setRemixing] = useState(false);
  const [remixError, setRemixError] = useState(false);

  useEffect(() => {
    let active = true;
    setState({ kind: 'loading' });
    fetchPublished(publishId)
      .then((room) => active && setState(room ? { kind: 'ready', room } : { kind: 'missing' }))
      .catch(() => active && setState({ kind: 'error' }));
    return () => {
      active = false;
    };
  }, [publishId]);

  const room = state.kind === 'ready' ? state.room : null;
  const srcDoc = useMemo(() => {
    if (!room) return '';
    return room.sessionType === 'react'
      ? buildReactSandboxDocument(room.appJsx, room.componentsJsx, room.reactCss)
      : buildSandboxDocument(room.html, room.css, room.js);
  }, [room]);
  const files = useMemo(() => (room ? sourceFiles(room) : []), [room]);

  async function remix() {
    if (!room || remixing) return;
    setRemixing(true);
    setRemixError(false);
    try {
      const userId = await ensureAnonymousSession();
      const id = generateSessionId();
      const code =
        room.sessionType === 'react'
          ? { app_jsx: room.appJsx, components_jsx: room.componentsJsx, react_css: room.reactCss }
          : { html: room.html, css: room.css, js: room.js };
      const { error } = await createRoom({
        id,
        session_type: room.sessionType,
        is_private: false,
        owner_id: userId,
        title: room.title,
        ...code,
      });
      if (error) throw new Error(error.message);
      navigate(`/code/${id}`);
    } catch (error) {
      console.error('codeshare: remix failed', error);
      setRemixError(true);
      setRemixing(false);
    }
  }

  function restart() {
    setPlaying(true);
    setRunToken((t) => t + 1);
  }

  function fullscreen() {
    setPlaying(true);
    stageRef.current?.requestFullscreen?.().catch(() => {});
  }

  if (state.kind === 'missing') return <NotFound />;

  const title = room?.title.trim() || 'Untitled';

  return (
    <div className={styles.page}>
      <title>{`${title} · CodeShare`}</title>
      {/* User-made content: keep it out of search results. */}
      <meta name="robots" content="noindex" />

      <header className={styles.bar}>
        <Link to="/" className={styles.logo} title="CodeShare home" aria-label="CodeShare home">
          <span className={styles.brace}>{'{'}</span>
          <span className={styles.wordmark}>CodeShare</span>
          <span className={styles.brace}>{'}'}</span>
        </Link>
        <h1 className={styles.title} title={title}>
          {room ? title : ''}
        </h1>
        <span
          className={styles.untrusted}
          title="Made by a CodeShare user, not by CodeShare. Never type passwords or payment details into it."
        >
          <ShieldAlert size={12} aria-hidden="true" />
          <span className={styles.untrustedText}>made by a user · don’t enter passwords</span>
        </span>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.button}
            onClick={restart}
            disabled={!room}
            aria-label="Restart"
            title="Restart"
          >
            <RotateCw size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.button}
            onClick={fullscreen}
            disabled={!room}
            aria-label="Fullscreen"
            title="Fullscreen"
          >
            <Maximize2 size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.button}
            onClick={() => setCodeOpen((o) => !o)}
            disabled={!room}
            aria-pressed={codeOpen}
            title="View code"
          >
            <Code2 size={15} aria-hidden="true" />
            <span className={styles.label}>Code</span>
          </button>
          <button
            type="button"
            className={styles.button}
            onClick={() => setReportOpen(true)}
            aria-label="Report this page"
            title="Report this page"
          >
            <Flag size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`${styles.button} ${styles.primary}`}
            onClick={remix}
            disabled={!room || remixing}
            title="Copy this into a new room of your own"
          >
            <GitFork size={15} aria-hidden="true" />
            <span>{remixing ? 'Remixing…' : 'Remix'}</span>
          </button>
        </div>
      </header>

      {remixError && (
        <p className={styles.banner} role="alert">
          Couldn't create your copy. Check your connection and try again.
        </p>
      )}

      <main className={styles.body}>
        {state.kind === 'error' && <p className={styles.message}>Couldn't load this page. Try refreshing.</p>}
        {room && (
          <div ref={stageRef} className={styles.stage}>
            {playing ? (
              <iframe
                key={runToken}
                className={styles.frame}
                title={title}
                srcDoc={srcDoc}
                sandbox={SANDBOX_PERMISSIONS}
                // Keyboard games get the arrow keys straight away.
                onLoad={(event) => event.currentTarget.focus()}
              />
            ) : (
              <div className={styles.cover}>
                <p className={styles.coverTitle}>{title}</p>
                <button type="button" className={styles.playButton} onClick={() => setPlaying(true)} autoFocus>
                  <Play size={22} aria-hidden="true" />
                  Play
                </button>
                <p className={styles.coverHint}>
                  {room.sessionType === 'react' ? 'React app' : 'HTML · CSS · JS'} made on CodeShare
                </p>
              </div>
            )}
          </div>
        )}

        {room && codeOpen && (
          <aside className={styles.code} aria-label="Source code">
            <div className={styles.codeTabs} role="tablist">
              {files.map((file, index) => (
                <button
                  key={file.name}
                  type="button"
                  role="tab"
                  aria-selected={index === activeFile}
                  className={styles.codeTab}
                  onClick={() => setActiveFile(index)}
                >
                  {file.name}
                </button>
              ))}
              <button type="button" className={styles.codeClose} onClick={() => setCodeOpen(false)} aria-label="Close code">
                <X size={14} aria-hidden="true" />
              </button>
            </div>
            <pre className={styles.codeBody}>
              <code>{files[Math.min(activeFile, files.length - 1)]?.code ?? '// No code.'}</code>
            </pre>
          </aside>
        )}
      </main>

      <FeedbackDialog open={reportOpen} onOpenChange={setReportOpen} mode="report" />
    </div>
  );
}
