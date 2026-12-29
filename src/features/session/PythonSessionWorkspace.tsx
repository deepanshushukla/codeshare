import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { useSession, type ConnectionStatus } from './useSession';
import { useSessionChannel } from './useSessionChannel';
import { PYTHON_TAB_KEYS, usePythonTabsQueryParam, type PythonTabsState } from './usePythonTabsQueryParam';
import { usePresence } from './usePresence';
import { useBreakpoint } from './useBreakpoint';
import EditorPane from './EditorPane';
import OutputFrame from './OutputFrame';
import OutputPane from './OutputPane';
import ConsolePanel from './ConsolePanel';
import Header from './Header';
import PythonTabBar from './PythonTabBar';
import PythonMobileTabBar from './PythonMobileTabBar';
import ConnectionBanner from './ConnectionBanner';
import StatusBar from './StatusBar';
import styles from './SessionWorkspace.module.scss';

// A Run on mobile moves from an editor pane to the Console: Python output is
// text, so the Console (not the Output preview) is where it is read.
const MOBILE_EDITOR_TABS: (keyof PythonTabsState)[] = ['mainPy', 'packages'];

const CONSOLE_PLACEHOLDER = 'Run Python here after Run: main.py’s variables are available. Enter to run';

/**
 * A Python room: main.py, the Packages tab (requirements.txt), Console and
 * Output. Same shape as ReactSessionWorkspace -- see SessionWorkspace.tsx for
 * the invariants it reproduces (one sandboxed iframe, mounted visibly or
 * off-screen; runToken only changes on an explicit Run).
 */
export default function PythonSessionWorkspace({
  sessionId,
  userId,
  isAnonymous,
  privacyHint,
  nameHint = null,
  initialIsPrivate = false,
  onAccessRevoked = () => {},
}: {
  sessionId: string;
  userId: string | null;
  isAnonymous: boolean;
  privacyHint: boolean | null;
  nameHint?: string | null;
  initialIsPrivate?: boolean;
  onAccessRevoked?: () => void;
}) {
  const { tabs, toggleTab } = usePythonTabsQueryParam();
  const { isMobile } = useBreakpoint();
  const [mobileTab, setMobileTab] = useState<keyof PythonTabsState>('mainPy');
  const [channelPrivate, setChannelPrivate] = useState(initialIsPrivate);
  // Join the live channel only once the room row exists: Realtime checks
  // the room in Postgres at join time, so joining while a brand-new room is
  // still being created is refused ("Unauthorized"), which flashed the
  // Reconnecting banner and pushed the panes down until the retry.
  const [channelRoom, setChannelRoom] = useState<string | null>(null);
  const { channel, status: channelStatus } = useSessionChannel(
    sessionId,
    channelRoom === sessionId ? userId : null,
    channelPrivate,
  );
  const {
    python_code,
    python_packages,
    connectionStatus,
    updateField,
    isPrivate,
    ownerId,
    title,
    setPrivacy,
    loading,
    accessRevoked,
  } = useSession(sessionId, userId, isAnonymous, channel, channelStatus, 'python', privacyHint, nameHint);
  const { users, name, setName } = usePresence(userId, channel);
  useEffect(() => {
    if (loading) return;
    setChannelPrivate(isPrivate);
    setChannelRoom(sessionId);
  }, [loading, isPrivate, sessionId]);
  useEffect(() => {
    if (accessRevoked) onAccessRevoked();
  }, [accessRevoked, onAccessRevoked]);

  const [runToken, setRunToken] = useState(0);
  const iframeWindowRef = useRef<Window | null>(null);

  const handleRun = useCallback(() => {
    setRunToken((t) => t + 1);
    if (!isMobile) return;
    setMobileTab((current) => (MOBILE_EDITOR_TABS.includes(current) ? 'console' : current));
  }, [isMobile]);

  function handleRepl(code: string) {
    iframeWindowRef.current?.postMessage({ type: 'repl', code }, '*');
  }

  const outputVisible = isMobile ? mobileTab === 'output' : tabs.output;

  // The one sandboxed iframe -- and the Python inside it -- stays mounted at a
  // fixed spot in the DOM for the life of the room: moving an iframe reloads
  // it, which would restart Python and reinstall every package each time the
  // Output pane opened. When the pane is visible it leaves an empty slot, and
  // the frame is laid over that slot (position: fixed, kept in sync with the
  // slot's box); otherwise it sits off-screen, still running the Console.
  const [frameSlot, setFrameSlot] = useState<HTMLDivElement | null>(null);
  const [slotRect, setSlotRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    if (!frameSlot) {
      setSlotRect(null);
      return;
    }
    const measure = () => {
      const r = frameSlot.getBoundingClientRect();
      setSlotRect((prev) =>
        prev && prev.top === r.top && prev.left === r.left && prev.width === r.width && prev.height === r.height
          ? prev
          : { top: r.top, left: r.left, width: r.width, height: r.height },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frameSlot);
    observer.observe(document.documentElement);
    window.addEventListener('resize', measure);
    // Panes scale in when they open (a transform, which ResizeObserver
    // doesn't see), so measure again once that animation settles.
    window.addEventListener('animationend', measure, true);
    window.addEventListener('transitionend', measure, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('animationend', measure, true);
      window.removeEventListener('transitionend', measure, true);
    };
    // Other panes opening/closing can move the slot without resizing it.
  }, [frameSlot, tabs, isMobile]);

  // The first plot of a run opens the Output pane (closed by default, since
  // text output is already in the Console). On mobile, only when the user is
  // on the Console -- where a Run takes them -- not mid-edit.
  const outputOpen = tabs.output;
  const handlePlot = useCallback(() => {
    if (isMobile) {
      setMobileTab((current) => (current === 'console' ? 'output' : current));
    } else if (!outputOpen) {
      toggleTab('output');
    }
  }, [isMobile, outputOpen, toggleTab]);

  // Stop: shown in place of Run while a program runs. Replacing the frame is
  // the only way to end a loop that never yields (Python can't be
  // interrupted from outside its thread here).
  const [running, setRunning] = useState(false);
  const [stopToken, setStopToken] = useState(0);
  const handleStop = useCallback(() => setStopToken((t) => t + 1), []);

  const outputFrameProps = {
    sessionType: 'python' as const,
    onPlot: handlePlot,
    onBusyChange: setRunning,
    stopToken,
    pythonCode: python_code,
    pythonPackages: python_packages,
    runToken,
    onWindowReady: (win: Window | null) => {
      iframeWindowRef.current = win;
    },
  };
  const visibleOutput = outputVisible ? (
    <OutputPane {...outputFrameProps} onRun={handleRun} frameSlot={setFrameSlot} />
  ) : null;
  const overlay = outputVisible && slotRect;
  const persistentOutput = (
    <div
      className={overlay ? styles.frameOverlay : styles.offscreenOutput}
      aria-hidden={overlay ? undefined : true}
      // Before the first Run the pane's own "Press Run" hint shows through.
      style={overlay ? { ...slotRect, visibility: runToken === 0 ? 'hidden' : 'visible' } : undefined}
    >
      <OutputFrame {...outputFrameProps} />
    </div>
  );

  const bannerStatus: ConnectionStatus = connectionStatus;
  const openCount = PYTHON_TAB_KEYS.filter((key) => tabs[key]).length;

  const mainEditor = (
    <EditorPane
      title="main.py"
      language="python"
      fileName="main.py"
      value={python_code}
      onChange={(v) => updateField('python_code', v)}
    />
  );
  const packagesEditor = (
    <EditorPane
      title="Packages"
      language="requirements"
      fileName="requirements.txt"
      value={python_packages}
      onChange={(v) => updateField('python_packages', v)}
    />
  );
  const consolePanel = <ConsolePanel onRepl={handleRepl} placeholder={CONSOLE_PLACEHOLDER} />;

  return (
    <div className={styles.workspace}>
      <title>{title || 'CodeShare'}</title>
      <Header
        roomId={sessionId}
        tabBar={<PythonTabBar tabs={tabs} toggleTab={toggleTab} />}
        users={users}
        currentUserId={userId}
        name={name}
        onNameChange={setName}
        onRun={handleRun}
        onStop={handleStop}
        running={running}
        exportContent={{ sessionType: 'python', pythonCode: python_code, pythonPackages: python_packages }}
        isPrivate={isPrivate}
        isOwner={ownerId !== null && ownerId === userId}
        isAnonymous={isAnonymous}
        onTogglePrivacy={() => setPrivacy(!isPrivate)}
        onMakePrivate={() => setPrivacy(true)}
      />
      <ConnectionBanner status={bannerStatus} />
      {isMobile ? (
        <div className={styles.mobilePane}>
          {mobileTab === 'mainPy' && mainEditor}
          {mobileTab === 'packages' && packagesEditor}
          {mobileTab === 'console' && consolePanel}
          {visibleOutput}
        </div>
      ) : (
        // Not keyed on the open panes: remounting would rebuild the Output
        // iframe and rerun the program.
        <Group orientation="horizontal" className={styles.panes}>
          {tabs.mainPy && <Panel>{mainEditor}</Panel>}
          {tabs.mainPy && (tabs.packages || tabs.console || tabs.output) && <Separator className={styles.separator} />}
          {tabs.packages && <Panel>{packagesEditor}</Panel>}
          {tabs.packages && (tabs.console || tabs.output) && <Separator className={styles.separator} />}
          {tabs.console && <Panel>{consolePanel}</Panel>}
          {tabs.console && tabs.output && <Separator className={styles.separator} />}
          {visibleOutput && <Panel>{visibleOutput}</Panel>}
        </Group>
      )}
      {!isMobile && <StatusBar openCount={openCount} status={bannerStatus} paneCount={PYTHON_TAB_KEYS.length} />}
      {isMobile && <PythonMobileTabBar active={mobileTab} onSelect={setMobileTab} />}
      {persistentOutput}
    </div>
  );
}
