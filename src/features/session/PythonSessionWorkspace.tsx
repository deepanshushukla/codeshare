import { useCallback, useEffect, useRef, useState } from 'react';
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
  const outputMounted = isMobile ? mobileTab === 'console' || mobileTab === 'output' : tabs.console || tabs.output;

  const outputFrameProps = {
    sessionType: 'python' as const,
    pythonCode: python_code,
    pythonPackages: python_packages,
    runToken,
    onWindowReady: (win: Window | null) => {
      iframeWindowRef.current = win;
    },
  };
  const visibleOutput = outputMounted && outputVisible ? <OutputPane {...outputFrameProps} onRun={handleRun} /> : null;
  const offscreenOutput =
    outputMounted && !outputVisible ? (
      <div className={styles.offscreenOutput} aria-hidden="true">
        <OutputFrame {...outputFrameProps} />
      </div>
    ) : null;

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
      {offscreenOutput}
    </div>
  );
}
