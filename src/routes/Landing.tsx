import { Link, useNavigate } from 'react-router-dom';
import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { ArrowRight, ChevronDown, Compass, Gamepad2, GitFork, Play, Rocket, Globe, Lock, MessageSquareText, Plus, RefreshCw, ShieldCheck, Trophy, UserX, WifiOff } from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { generateSessionId } from '../lib/randomId';
import type { SessionType } from '../features/session/sessionType';
import ThemeButton from '../features/theme/ThemeButton';
import ThemeDrawer from '../features/theme/ThemeDrawer';
import { useRoomTransition } from '../features/transition/RoomTransitionProvider';
import { useAuthUser } from '../features/auth/useAuthUser';
import AccountMenu from '../features/auth/AccountMenu';
import AuthModal from '../features/auth/AuthModal';
import FeedbackDialog from '../features/feedback/FeedbackDialog';
import SupportButton from '../features/support/SupportButton';
import AdSlot from '../features/ads/AdSlot';
import OrbitVisual from './Landing/OrbitVisual';
import BreakGame from '../features/breakMode/BreakGame';
import { openBreakMode, useBreakModeOpen } from '../features/breakMode/breakModeStore';
import { fetchGlobalBest, readCachedGlobalBest } from '../features/breakMode/globalBest';
import PageSeo from '../lib/seo';
import styles from './Landing.module.scss';

const JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'CodeShare',
  url: 'https://codeshare.in/',
  description:
    "Write and run HTML, CSS, JavaScript, React and Python together in real time. Share one link, see everyone's edits and the output live.",
  applicationCategory: 'DeveloperApplication',
  operatingSystem: 'Any',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
};

const FEATURES = [
  {
    n: '01',
    title: 'Remote pair programming',
    description: 'Work through a problem together in the same editor, in real time.',
    tag: 'pair',
  },
  {
    n: '02',
    title: 'Interviews & tests',
    description: 'A clean, distraction-free room for live coding interviews.',
    tag: 'hire',
  },
  {
    n: '03',
    title: 'Share instantly',
    description: 'Send a link — no account, no install, no setup for your collaborators.',
    tag: 'link',
  },
  {
    n: '04',
    title: 'Export your work',
    description: 'Download the finished code as a standalone HTML file or a zip.',
    tag: 'save',
  },
  {
    n: '05',
    title: 'Study groups & workshops',
    description: 'Run a seminar, meetup, or study session with everyone coding along.',
    tag: 'learn',
  },
  {
    n: '06',
    title: 'Troubleshooting & support',
    description: 'Look over someone’s shoulder and fix it together, from anywhere.',
    tag: 'fix',
  },
  {
    n: '07',
    title: 'Bookmark it for later',
    description: 'Save the room link — no account needed. Come back anytime and your code is exactly as you left it.',
    tag: 'mark',
  },
  {
    n: '08',
    title: 'Nothing expires',
    description: 'No timers, no cleanup job, no "session ended." Every room stays available permanently.',
    tag: 'perm',
  },
  {
    n: '09',
    title: 'Build with React',
    description: 'Switch a room to React mode for JSX, hooks and real component state — live preview, no setup, no build step.',
    tag: 'react',
  },
  {
    n: '10',
    title: 'Run Python',
    description:
      'Start a Python room: list packages like numpy, pandas or matplotlib, press Run, and see output and plots in the browser — nothing to install.',
    tag: 'python',
  },
  {
    n: '11',
    title: 'Take a break',
    description: 'Stuck, waiting on a teammate, or offline? Play a quick game right in the room and chase the global best.',
    tag: 'play',
  },
];

// The ticker is rendered as this list twice back-to-back so @keyframes
// marquee's -50% translate loops seamlessly. Every item -- including the last
// of each half, i.e. the looping seam -- gets a trailing diamond separator.
const TICKER_WORDS = ['HTML', 'CSS', 'JavaScript', 'React', 'Python', 'Console', 'Output', 'One link'];

// `?private=0|1` is always present (not just when private) -- SessionRoute
// reads it as an explicit hint for a room that doesn't exist yet (see its
// `rawPrivate` parsing), so a brand-new anonymous-visitor room needs the
// explicit "0" rather than an absent param that could be read as "unknown."
function buildRoomPath(roomId: string, type: SessionType, isPrivateRoom: boolean): string {
  const params = [];
  if (type !== 'web') params.push(`type=${type}`);
  params.push(`private=${isPrivateRoom ? 1 : 0}`);
  return `/code/${roomId}?${params.join('&')}`;
}

export default function Landing() {
  const newRoomId = useMemo(() => generateSessionId(), []);
  // Plain derived const, not memoized -- cheap to recompute, and every
  // consumer (the three `Link to={roomHref}` call sites below, plus
  // enterRoom's `navigate(roomHref)`) just reads this one variable, so it
  // automatically picks up a sessionType change on the next render.
  const [sessionType, setSessionType] = useState<SessionType>('web');
  const { isAnonymous } = useAuthUser();
  // `null` until the visitor explicitly picks a segment.
  const [privacyOverride, setPrivacyOverride] = useState<boolean | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  // Every room starts Public, logged in or not; choosing Private is always an
  // explicit act (and, while anonymous, opens AuthModal first -- see
  // handleVisibilitySelect).
  const isPrivate = privacyOverride ?? false;
  const roomHref = buildRoomPath(newRoomId, sessionType, isPrivate);
  const [themeDrawerOpen, setThemeDrawerOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const navigate = useNavigate();
  const { start } = useRoomTransition();
  const breakOpen = useBreakModeOpen();
  const [globalBest, setGlobalBest] = useState(readCachedGlobalBest);
  // A shared score link (codeshare.in/?play=1) lands here with the game open.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('play') !== '1') return;
    const beat = Number(params.get('beat'));
    openBreakMode('shared', Number.isInteger(beat) && beat > 0 && beat <= 2000 ? beat : null);
    params.delete('play');
    params.delete('beat');
    const rest = params.toString();
    window.history.replaceState(window.history.state, '', window.location.pathname + (rest ? `?${rest}` : ''));
  }, []);
  useEffect(() => {
    let cancelled = false;
    void fetchGlobalBest().then((n) => {
      if (!cancelled && n !== null) setGlobalBest(n);
    });
    return () => {
      cancelled = true;
    };
  }, [breakOpen]);

  // Shared by every entry point into a room: the hero/footer CTAs (which
  // read the hero toggle's `sessionType` via `enterRoom()` below) and the
  // header's own Web/React dropdown (which picks the type explicitly,
  // independent of the toggle -- so the choice is available right at that
  // click point without first scrolling to the hero).
  function enterRoomAs(type: SessionType, privateRoom: boolean = isPrivate) {
    // Close the theme drawer first if it happens to be open -- the "N"
    // shortcut can fire while it is, and leaving it mounted mid-transition
    // would abandon it half-open over the iris wipe. Matches the design
    // handoff's own newRoom(), which sets `themeOpen: false`.
    setThemeDrawerOpen(false);
    const href = buildRoomPath(newRoomId, type, privateRoom);
    start(newRoomId, () => navigate(href));
  }

  // The Private mode section's CTA. A real account goes straight into a new
  // private room. An anonymous visitor needs an account first, so it opens
  // signup and remembers the intent: once signup succeeds they land in the
  // private room they asked for, not back on this page.
  const [privateRoomPending, setPrivateRoomPending] = useState(false);
  const privateRoomHref = buildRoomPath(newRoomId, sessionType, true);
  function handlePrivateRoomClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    enterRoomAs(sessionType, true);
  }
  function startPrivateRoomSignup() {
    setPrivateRoomPending(true);
    setAuthModalOpen(true);
  }

  function enterRoom() {
    enterRoomAs(sessionType);
  }

  // Public always just sets the override. Private either sets it directly
  // (a real account) or, for an anonymous visitor, opens AuthModal instead of
  // changing any state -- the link keeps carrying `private=0` until a login
  // actually succeeds (see the AuthModal `onSuccess` below).
  function handleVisibilitySelect(option: 'public' | 'private') {
    if (option === 'public') {
      setPrivacyOverride(false);
      return;
    }
    if (isAnonymous) {
      setPrivateRoomPending(false);
      setAuthModalOpen(true);
      return;
    }
    setPrivacyOverride(true);
  }

  function handleCreateClick(event: MouseEvent<HTMLAnchorElement>) {
    // Anything other than a plain, unmodified left click (middle-click,
    // ctrl/cmd/shift/alt-click) is a request for the browser's native
    // anchor behavior (new tab, new window, etc.) -- leave it alone.
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    enterRoom();
  }

  // "N" is the keyboard shortcut for "Create New Room" (handoff's "or press
  // N" hint). Guarded against INPUT/TEXTAREA focus so typing into a form
  // field elsewhere on the page can't accidentally trigger it -- there are
  // no such fields on Home today, but the guard costs nothing and matches
  // the handoff's own behavior.
  useEffect(() => {
    function handleKeydown(event: KeyboardEvent) {
      if (event.key !== 'n' && event.key !== 'N') {
        return;
      }
      // Cmd+N (Mac "new browser window") / Ctrl+N (Windows "new window") must
      // not also fire our in-app shortcut -- matches the design handoff's own
      // keydown handler exactly (`!e.metaKey && !e.ctrlKey`).
      if (event.ctrlKey || event.metaKey) {
        return;
      }
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        return;
      }
      // Mid-game, N is just a key -- not "leave and make a room".
      if (breakOpen) {
        return;
      }
      enterRoom();
    }
    window.addEventListener('keydown', handleKeydown);
    return () => window.removeEventListener('keydown', handleKeydown);
  }, [newRoomId, navigate, roomHref, start, breakOpen]);

  return (
    <div className={styles.page}>
      <PageSeo
        title="CodeShare — Real-Time Collaborative Code Editor Online"
        description="Write and run HTML, CSS, JavaScript, React and Python together in real time. Share one link, see everyone's edits and the output live — no sign-up required."
        path="/"
        jsonLd={JSON_LD}
      />
      <div className={styles.gridBackground} aria-hidden="true" />

      <header className={styles.header}>
        <div className={styles.headerInner}>
          <span className={styles.brand}>
            <span className={styles.brandBracket}>{'{'}</span>
            CodeShare
            <span className={styles.brandBracket}>{'}'}</span>
          </span>

          <Link to="/explore" className={styles.feedbackButton}>
            <Compass size={14} aria-hidden="true" />
            Explore
          </Link>

          <SupportButton variant="pill" />

          <button type="button" className={styles.feedbackButton} onClick={() => setFeedbackOpen(true)}>
            <MessageSquareText size={14} aria-hidden="true" />
            Feedback
          </button>

          <ThemeButton variant="pill" onOpenDrawer={() => setThemeDrawerOpen(true)} />

          {/* Self-contained -- reads useAuthUser() itself, no props to wire. */}
          <AccountMenu />

          {/* A dropdown rather than a plain link: the choice of Web vs React
              used to live only in the hero toggle further down the page, so
              clicking this button before ever scrolling there silently
              created a Web room. This puts the same choice right at the
              click point -- see `enterRoomAs` above. */}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger className={styles.headerCta}>
              <Plus size={14} />
              New Room
              <ChevronDown size={13} aria-hidden="true" />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className={styles.headerCtaContent} sideOffset={6} align="end">
                <DropdownMenu.Item className={styles.headerCtaItem} onSelect={() => enterRoomAs('web')}>
                  New Web Room
                </DropdownMenu.Item>
                <DropdownMenu.Item className={styles.headerCtaItem} onSelect={() => enterRoomAs('react')}>
                  New React Room
                </DropdownMenu.Item>
                <DropdownMenu.Item className={styles.headerCtaItem} onSelect={() => enterRoomAs('python')}>
                  New Python Room
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </header>

      <ThemeDrawer open={themeDrawerOpen} onClose={() => setThemeDrawerOpen(false)} />
      <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />

      {/*
        Opened only by selecting "Private" while anonymous (see
        handleVisibilitySelect above) -- not AccountMenu's own login modal.
        Opens on sign-in like every other entry point; first-time visitors
        pick Google/GitHub or "Create an account" from there. `onSuccess` is what
        actually flips the toggle: until a login genuinely succeeds, the
        link keeps carrying `private=0`.
      */}
      <AuthModal
        open={authModalOpen}
        onOpenChange={setAuthModalOpen}
        initialMode="login"
        onSuccess={() => {
          setPrivacyOverride(true);
          if (privateRoomPending) {
            setPrivateRoomPending(false);
            enterRoomAs(sessionType, true);
          }
        }}
      />

      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>
            <span className={styles.eyebrowDot}>
              <span className={styles.eyebrowDotCore} />
              <span className={styles.eyebrowDotPing} />
            </span>
            FREE &middot; NO SIGN-UP REQUIRED
          </p>
          <h1>
            <span className={styles.riseSpan}>Share code in</span>{' '}
            <span className={styles.riseSpan}>
              <span className={styles.highlight}>real-time</span>
            </span>{' '}
            <span className={styles.riseSpan}>with CodeShare</span>
          </h1>
          <p className={styles.heroSubtitle}>
            Open a workspace, send the link, and start collaborating on HTML, CSS and
            JavaScript — or build it with React, or run Python — together, live, in the browser.
          </p>
          {/*
            Styling lives in Landing.module.scss (.typeToggle/.typeOption) like
            every other control on this page -- including the :focus-visible
            ring the earlier inline-styled version had no way to express.
            The selected segment is painted off `aria-pressed`, so there is one
            source of truth for which option is active. A visible label above
            the toggle (rather than just the aria-label) is what makes this
            read as "a choice you're making" instead of decorative chrome --
            the original bare pill was easy to miss entirely.
          */}
          <p className={styles.typeToggleLabel} id="session-type-label">
            Start with:
          </p>
          <div role="group" aria-labelledby="session-type-label" className={styles.typeToggle}>
            {(['web', 'react', 'python'] as const).map((option) => (
              <button
                key={option}
                type="button"
                className={styles.typeOption}
                aria-pressed={sessionType === option}
                onClick={() => setSessionType(option)}
              >
                {option === 'web' ? 'Web' : option === 'react' ? 'React' : 'Python'}
                {/* aria-hidden: decorative emphasis only -- the button's accessible
                    name must stay exactly "React", which existing tests query by. */}
                {option === 'python' && (
                  <span className={styles.typeOptionBadge} aria-hidden="true">
                    New
                  </span>
                )}
              </button>
            ))}
          </div>

          {/*
            Second, independent segmented toggle, same pattern as the Web/
            React one above (role="group" + aria-pressed is the one source of
            truth). `isPrivate` already folds in both the logged-in default
            and any explicit override -- see its computation above -- so this
            just renders off that one boolean plus `isAnonymous` to decide
            whether picking "Private" can take effect directly or has to go
            through AuthModal first.
          */}
          <p className={styles.typeToggleLabel} id="visibility-label">
            Room visibility:
          </p>
          <div role="group" aria-labelledby="visibility-label" className={styles.typeToggle}>
            {(['public', 'private'] as const).map((option) => (
              <button
                key={option}
                type="button"
                className={styles.typeOption}
                aria-pressed={isPrivate === (option === 'private')}
                onClick={() => handleVisibilitySelect(option)}
              >
                {option === 'private' && <Lock size={14} aria-hidden="true" />}
                {option === 'public' ? 'Public' : 'Private'}
                {/* aria-hidden for the same reason as the React badge above:
                    the accessible name must stay exactly "Private". */}
                {option === 'private' && (
                  <span className={styles.typeOptionBadge} aria-hidden="true">
                    New
                  </span>
                )}
              </button>
            ))}
          </div>
          <p className={styles.visibilityHint}>
            Rooms start public. Choose Private and only you can open it.
          </p>

          <div className={styles.heroActions}>
            <Link to={roomHref} className={styles.ctaButton} onClick={handleCreateClick}>
              Create New Room
              <span className={styles.ctaIcon}>
                <ArrowRight size={20} />
              </span>
            </Link>
            <span className={styles.kbdHint}>
              or press <span className={styles.kbdKey}>N</span>
            </span>
          </div>
        </div>

        <div className={styles.heroVisual} aria-hidden="true">
          <OrbitVisual room={newRoomId} />
        </div>
      </section>

      <div className={styles.ticker}>
        <div className={styles.tickerTrack}>
          {[...TICKER_WORDS, ...TICKER_WORDS].map((word, index) => (
            <span key={index} className={styles.tickerItem}>
              {word}
              <span className={styles.tickerDiamond} />
            </span>
          ))}
        </div>
      </div>

      <section className={styles.privateMode} aria-labelledby="private-mode-title">
        <div className={styles.privateModeInner}>
          <div className={styles.privateModeCopy}>
            <p className={styles.privateModeEyebrow}>
              <span className={styles.privateModeBadge}>New</span>
              Private mode
            </p>
            <h2 id="private-mode-title">
              Private mode. <span className={styles.privateModeAccent}>Your code, your eyes only.</span>
            </h2>
            <p className={styles.privateModeLead}>
              Every room begins public, so sharing is just a link. When you&rsquo;d rather keep one to yourself, make it
              private &mdash; here, or with one click inside the room.
            </p>
            <ul className={styles.privateModeList}>
              <li>
                <ShieldCheck size={20} aria-hidden="true" />
                <span>
                  <strong>Only you can open it.</strong> Anyone else with the link sees &ldquo;This room is
                  private&rdquo;.
                </span>
              </li>
              <li>
                <UserX size={20} aria-hidden="true" />
                <span>
                  <strong>Viewers lose access instantly.</strong> People already in the room stop seeing your changes
                  the moment you switch.
                </span>
              </li>
              <li>
                <RefreshCw size={20} aria-hidden="true" />
                <span>
                  <strong>Back to public anytime.</strong> Flip the Public/Private toggle in the room.
                </span>
              </li>
            </ul>
            <div className={styles.privateModeActions}>
              {isAnonymous ? (
                <button type="button" className={`${styles.ctaButton} ${styles.privateModeCta}`} onClick={startPrivateRoomSignup}>
                  <Lock size={18} aria-hidden="true" />
                  Create a private room
                </button>
              ) : (
                <Link to={privateRoomHref} className={`${styles.ctaButton} ${styles.privateModeCta}`} onClick={handlePrivateRoomClick}>
                  <Lock size={18} aria-hidden="true" />
                  Create a private room
                </Link>
              )}
              {isAnonymous && <span className={styles.kbdHint}>Free account &mdash; just an email.</span>}
            </div>
          </div>

          <div className={styles.privateModeVisual} aria-hidden="true">
            <div className={styles.lockCard}>
              <div className={styles.lockCardBar}>
                <span className={styles.lockCardDots}>
                  <i />
                  <i />
                  <i />
                </span>
                <span className={styles.lockCardPath}>/code/{newRoomId}</span>
                <span className={styles.lockCardPill}>
                  <Lock size={11} />
                  Private
                </span>
              </div>
              <div className={styles.lockCardCode}>
                <span style={{ width: '62%' }} />
                <span style={{ width: '44%' }} />
                <span style={{ width: '78%' }} />
                <span style={{ width: '36%' }} />
                <span style={{ width: '55%' }} />
              </div>
              <div className={styles.lockBadge}>
                <span className={styles.lockRing} />
                <span className={`${styles.lockRing} ${styles.lockRingDelayed}`} />
                <span className={styles.lockCore}>
                  <Lock size={30} />
                </span>
              </div>
              <div className={styles.lockViewers}>
                <span className={styles.viewerOwner}>You</span>
                <span className={styles.viewerBlocked}>Guest</span>
                <span className={styles.viewerBlocked}>Guest</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.breakMode} aria-labelledby="break-mode-title">
        <div className={`${styles.privateModeInner} ${styles.breakModeInner}`}>
          <div className={styles.breakVisual} aria-hidden="true">
            <div className={styles.breakCard}>
              <div className={styles.breakCardBar}>
                <span>Take a break</span>
                <span className={styles.breakCardScore}>
                  <Globe size={11} />
                  {globalBest > 0 ? globalBest : '—'}
                </span>
              </div>
              <div className={styles.breakField}>
                <span className={styles.breakWalls}>
                  {[0, 1, 2, 3].map((i) => (
                    <span key={i} className={styles.breakWall} style={{ ['--gap' as string]: i % 2 ? '44%' : '26%' }}>
                      <i />
                      <i />
                    </span>
                  ))}
                </span>
                <span className={styles.breakPlayer}>{'{}'}</span>
              </div>
            </div>
          </div>

          <div className={styles.privateModeCopy}>
            <p className={styles.privateModeEyebrow}>
              <span className={styles.privateModeBadge}>New</span>
              Break mode
            </p>
            <h2 id="break-mode-title">
              Take a break. <span className={styles.privateModeAccent}>Beat the global best.</span>
            </h2>
            <p className={styles.privateModeLead}>
              A one-button game built into every room. Fly the cursor through stacks of code &mdash; your room stays
              open underneath, and everyone else keeps coding.
            </p>
            <ul className={styles.privateModeList}>
              <li>
                <Trophy size={20} aria-hidden="true" />
                <span>
                  <strong>Compete with everyone.</strong> Your best score sits next to the best anyone on CodeShare
                  has reached{globalBest > 0 ? <> &mdash; currently <strong>{globalBest}</strong></> : null}.
                </span>
              </li>
              <li>
                <WifiOff size={20} aria-hidden="true" />
                <span>
                  <strong>Works offline.</strong> Connection dropped? The &ldquo;Reconnecting&rdquo; banner offers a
                  round while you wait.
                </span>
              </li>
              <li>
                <Gamepad2 size={20} aria-hidden="true" />
                <span>
                  <strong>Space, arrow or tap.</strong> Plays on desktop and phone alike.
                </span>
              </li>
            </ul>
            <div className={styles.privateModeActions}>
              <button
                type="button"
                className={`${styles.ctaButton} ${styles.privateModeCta}`}
                onClick={() => openBreakMode('landing')}
              >
                <Gamepad2 size={18} aria-hidden="true" />
                Play now
              </button>
              <span className={styles.kbdHint}>Or find it in any room&rsquo;s header.</span>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.publishMode} aria-labelledby="publish-mode-title">
        <div className={`${styles.privateModeInner} ${styles.publishModeInner}`}>
          <div className={styles.privateModeCopy}>
            <p className={styles.privateModeEyebrow}>
              <span className={styles.privateModeBadge}>New</span>
              Publish &amp; Explore
            </p>
            <h2 id="publish-mode-title">
              Built something fun? <span className={styles.privateModeAccent}>Publish it.</span>
            </h2>
            <p className={styles.privateModeLead}>
              Turn any room into a read-only page with its own link. People press Run to try it full screen, read
              the code and remix their own copy, while your room stays yours.
            </p>
            <ul className={styles.privateModeList}>
              <li>
                <Rocket size={20} aria-hidden="true" />
                <span>
                  <strong>One-click publish.</strong> Menu &rarr; Publish in any room. Keep editing, then publish your
                  changes when you&rsquo;re ready.
                </span>
              </li>
              <li>
                <GitFork size={20} aria-hidden="true" />
                <span>
                  <strong>Look, try, remix.</strong> Visitors run it, view the source, and copy it into a new room of
                  their own. Nobody can change yours.
                </span>
              </li>
              <li>
                <Compass size={20} aria-hidden="true" />
                <span>
                  <strong>Get featured in Explore.</strong> Submit it to the public gallery. Every entry is reviewed
                  before it&rsquo;s listed.
                </span>
              </li>
            </ul>
            <div className={styles.privateModeActions}>
              <Link to="/explore" className={`${styles.ctaButton} ${styles.privateModeCta}`}>
                <Compass size={18} aria-hidden="true" />
                Explore the gallery
              </Link>
              <span className={styles.kbdHint}>Or start a room and find Publish in its menu.</span>
            </div>
          </div>

          <div className={styles.publishVisual} aria-hidden="true">
            <div className={styles.publishCard}>
              <div className={styles.breakCardBar}>
                <span>codeshare.in/p/…</span>
                <span className={styles.breakCardScore}>Remix</span>
              </div>
              <div className={styles.publishCover}>
                <span className={styles.publishTitle}>Arrow Dash</span>
                <span className={styles.publishPlay}>
                  <Play size={14} />
                  Run
                </span>
                <span className={styles.publishHint}>made on CodeShare</span>
              </div>
            </div>
            <div className={styles.publishTiles}>
              {['S', 'P', 'T'].map((letter, i) => (
                <span key={letter} className={styles.publishTile} style={{ ['--hue' as string]: String(150 + i * 70) }}>
                  {letter}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <BreakGame />

      <section className={styles.features}>
        <div className={styles.featuresHeader}>
          <h2>Let&rsquo;s code together</h2>
          <span className={styles.featuresCount}>{FEATURES.length} use cases</span>
        </div>
        <div className={styles.featureGrid}>
          {FEATURES.map(({ n, title, description, tag }) => (
            <div className={styles.featureCard} key={title}>
              <div className={styles.featureCardTop}>
                <span className={styles.featureIndex}>{n}</span>
                <span className={styles.featureTag}>{tag}</span>
              </div>
              <h3>{title}</h3>
              <p>{description}</p>
            </div>
          ))}
        </div>
      </section>

      <AdSlot className={styles.adSlot} />

      <section className={styles.ctaSection}>
        <Link to={roomHref} className={styles.ctaBlock} onClick={handleCreateClick}>
          <span className={styles.ctaBlockInner}>
            <span className={styles.ctaBlockText}>Create New Room</span>
            <span className={styles.ctaBlockIcon} aria-hidden="true">
              <ArrowRight size={28} />
            </span>
          </span>
        </Link>
      </section>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <span>{'{CodeShare}'}</span>
          <span className={styles.footerLinks}>
            <Link to="/explore">Explore</Link>
            <Link to="/javascript-compiler">JavaScript Compiler</Link>
            <Link to="/react-playground">React Playground</Link>
            <Link to="/python-online-compiler">Python Compiler</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <button type="button" className={styles.footerLinkButton} onClick={() => setFeedbackOpen(true)}>
              Feedback
            </button>
          </span>
          <span>© 2026 CodeShare</span>
        </div>
      </footer>
    </div>
  );
}
