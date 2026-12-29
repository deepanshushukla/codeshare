import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SANDBOX_PERMISSIONS, buildPythonSandboxDocument, buildReactSandboxDocument, buildSandboxDocument } from '../../lib/sandbox';

type Props =
  | { sessionType?: 'web'; html: string; css: string; js: string; runToken: number; onWindowReady: (win: Window | null) => void }
  | { sessionType: 'react'; appJsx: string; componentsJsx: string; reactCss: string; runToken: number; onWindowReady: (win: Window | null) => void }
  | {
      sessionType: 'python';
      pythonCode: string;
      pythonPackages: string;
      runToken: number;
      onWindowReady: (win: Window | null) => void;
      // A Run drew a matplotlib plot (not a quiet replay).
      onPlot?: () => void;
      // True while a run is loading/installing/executing (the header shows Stop).
      onBusyChange?: (busy: boolean) => void;
      // Bumped by Stop: the frame (and the program stuck in it) is replaced.
      stopToken?: number;
    };

// SECURITY: this is the single place user-authored JS runs. `srcDoc` is
// parsed by the browser into a brand-new, separately-sandboxed document --
// not evaluated by this app's JS -- and the SANDBOX_PERMISSIONS flags
// (with no `allow-same-origin`) gives that document an opaque origin, so it
// cannot reach this window's localStorage, cookies, or JS globals (e.g. the
// Supabase client) even if the postMessage bridge in sandbox.ts has a bug.
// `allow-modals` only re-enables alert/confirm/prompt -- expected to work in
// a code playground -- and only affects the tab of whoever clicked Run
// themselves: `runToken` is local React state (see SessionWorkspace.tsx),
// never broadcast, so one person's alert() can't block anyone else's Output.
// `allow-forms` is required for a <form>'s submit event to fire at all:
// without it the browser cancels submission *before* dispatching the event,
// so React's onSubmit / addEventListener('submit') handlers never ran. The
// bridge in sandbox.ts stops any un-prevented submit from navigating the frame.
//
// `runToken` is bumped by the Run button/Ctrl+Enter shortcut (see
// RunControls.tsx / SessionWorkspace.tsx) and used as the iframe's React
// `key`. That forces React to tear down and recreate the <iframe> element
// -- which is what actually re-executes the inline <script> -- rather than
// re-running on every keystroke the way reassigning `srcDoc` alone would
// not reliably do across browsers.
export default function OutputFrame(props: Props) {
  return props.sessionType === 'python' ? <PythonOutputFrame {...props} /> : <PageOutputFrame {...props} />;
}

type PythonProps = Extract<Props, { sessionType: 'python' }>;
type PageProps = Exclude<Props, PythonProps>;

// A Python room keeps one warm interpreter (see PYTHON_RUNNER_SCRIPT): the
// frame loads Pyodide as soon as it mounts, and each Run is posted to it as a
// `python-run` message instead of rebuilding the document. Python normally
// runs in a Web Worker the frame owns, which the frame stops and restarts
// itself (`python-stop`, or a Run while executing). Only a program on the
// frame's own thread (the 'page' engine: it uses the js module, or input()
// without JS Promise Integration) can't be interrupted -- then the frame is
// replaced (`generation`).
// A frame that mounts after a Run (moving between the off-screen mount and
// the visible Output pane) replays that run quietly, into its own terminal
// only, so the Output pane shows the result without doubling the Console.
function PythonOutputFrame({
  pythonCode,
  pythonPackages,
  runToken,
  onWindowReady,
  onPlot,
  onBusyChange,
  stopToken = 0,
}: PythonProps) {
  const onPlotRef = useRef(onPlot);
  const onBusyChangeRef = useRef(onBusyChange);
  useEffect(() => {
    onPlotRef.current = onPlot;
    onBusyChangeRef.current = onBusyChange;
  }, [onPlot, onBusyChange]);
  // The code a Run sends: whatever is current at that moment (this effect
  // is declared before the Run effect below, so it has already updated).
  const latest = useRef({ pythonCode, pythonPackages });
  useEffect(() => {
    latest.current = { pythonCode, pythonPackages };
  }, [pythonCode, pythonPackages]);
  const onWindowReadyRef = useRef(onWindowReady);
  useEffect(() => {
    onWindowReadyRef.current = onWindowReady;
  }, [onWindowReady]);

  const [generation, setGeneration] = useState(0);
  const srcDoc = useMemo(() => buildPythonSandboxDocument('', ''), []);
  const frameWindowRef = useRef<Window | null>(null);
  const executingRef = useRef(false);
  // What to send once the frame loads: a run ('loud' -- a real Run -- or
  // 'quiet', a replay), or the notice that the previous program was stopped.
  const pendingRef = useRef<'loud' | 'quiet' | 'stopped' | null>(runToken > 0 ? 'quiet' : null);

  const post = useCallback((mode: 'loud' | 'quiet' | 'stopped') => {
    const win = frameWindowRef.current;
    if (!win) {
      pendingRef.current = mode;
      return;
    }
    if (mode === 'stopped') {
      win.postMessage({ type: 'python-stopped' }, '*');
      return;
    }
    win.postMessage(
      { type: 'python-run', code: latest.current.pythonCode, requirements: latest.current.pythonPackages, quiet: mode === 'quiet' },
      '*',
    );
  }, []);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.source !== frameWindowRef.current) return;
      if (event.data?.type === 'python-state') {
        // Only a program on the frame's own thread ('page' engine) can block
        // it; a worker program is stopped/restarted by the frame itself.
        executingRef.current = Boolean(event.data.executing) && event.data.engine === 'page';
        onBusyChangeRef.current?.(event.data.state !== 'idle');
      }
      else if (event.data?.type === 'python-plot' && !event.data.quiet) onPlotRef.current?.();
    }
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Throws the frame away (with whatever program is stuck in it) and loads a
  // fresh one, which then receives `next`.
  const replaceFrame = useCallback((next: 'loud' | 'stopped') => {
    executingRef.current = false;
    onBusyChangeRef.current?.(false);
    pendingRef.current = next;
    frameWindowRef.current = null;
    onWindowReadyRef.current(null);
    setGeneration((g) => g + 1);
  }, []);

  const firstRunToken = useRef(runToken);
  useEffect(() => {
    if (runToken === 0 || runToken === firstRunToken.current) return;
    if (executingRef.current) replaceFrame('loud');
    else post('loud');
  }, [runToken, post, replaceFrame]);

  const firstStopToken = useRef(stopToken);
  useEffect(() => {
    if (stopToken === firstStopToken.current) return;
    if (executingRef.current) replaceFrame('stopped');
    else frameWindowRef.current?.postMessage({ type: 'python-stop' }, '*');
  }, [stopToken, replaceFrame]);

  useEffect(
    () => () => {
      onWindowReadyRef.current(null);
      frameWindowRef.current = null;
    },
    [],
  );

  return (
    <iframe
      key={generation}
      title="Output"
      srcDoc={srcDoc}
      sandbox={SANDBOX_PERMISSIONS}
      style={{ width: '100%', height: '100%', border: 0 }}
      onLoad={(e) => {
        frameWindowRef.current = e.currentTarget.contentWindow;
        onWindowReady(e.currentTarget.contentWindow);
        const pending = pendingRef.current;
        pendingRef.current = null;
        if (pending) post(pending);
      }}
    />
  );
}

function PageOutputFrame(props: PageProps) {
  const { runToken, onWindowReady } = props;

  // Read only at the moment of a Run, never as a reactive dependency: this
  // iframe stays mounted continuously (see SessionWorkspace's off-screen
  // wrapper) so Run/REPL work before the user ever opens the Output tab, but
  // that means `html`/`css`/`js` (or `appJsx`/`componentsJsx`/`reactCss` in
  // React mode) change on every keystroke. If `srcDoc` were recomputed from
  // those directly, the browser reloads the iframe's document on every
  // change -- rerunning the user's JS, mid-keystroke, against
  // invalid/incomplete syntax, flooding the Console with transient errors
  // nobody asked for. The ref decouples "latest content" from "when we
  // actually (re)run": only a runToken change rebuilds srcDoc, and it reads
  // whatever content was current at that instant.
  const latestContentRef = useRef(props);
  latestContentRef.current = props;

  const srcDoc = useMemo(() => {
    const current = latestContentRef.current;
    if (current.sessionType === 'react') {
      // Before the first Run, show an empty (but still bridge-scripted, so
      // Run/REPL work immediately) document rather than auto-running on load.
      if (runToken === 0) return buildReactSandboxDocument('', '', '');
      return buildReactSandboxDocument(current.appJsx, current.componentsJsx, current.reactCss);
    }
    // Before the first Run, show an empty (but still bridge-scripted, so
    // Run/REPL work immediately) document rather than auto-running on load.
    if (runToken === 0) return buildSandboxDocument('', '', '');
    return buildSandboxDocument(current.html, current.css, current.js);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runToken]);

  const onWindowReadyRef = useRef(onWindowReady);
  useEffect(() => {
    onWindowReadyRef.current = onWindowReady;
  }, [onWindowReady]);

  // Live HTML/CSS preview, decoupled from Run: frameWindowRef is only set
  // once this exact iframe instance has fired onLoad (so its bridge script's
  // message listener actually exists), and is nulled again whenever runToken
  // replaces the element -- so a stray postMessage can never reach a
  // destroyed iframe or race a not-yet-loaded one. JS is deliberately not a
  // dependency here: it only ever takes effect via the runToken-gated srcDoc
  // rebuild above (an explicit Run), because unlike HTML/CSS -- which a
  // browser parses leniently, mid-keystroke, with no errors -- JS throws on
  // incomplete syntax, which is the exact bug this split fixes (see
  // sandbox.ts's 'update' handler for the receiving end).
  //
  // React mode has no live-patch path at all (per the Run-model decision for
  // React sessions): every change there only takes effect on the next
  // explicit Run, so this effect is skipped entirely for `sessionType ===
  // 'react'` -- it never posts an 'update' message.
  const frameWindowRef = useRef<Window | null>(null);
  const isWeb = props.sessionType !== 'react';
  const html = isWeb ? props.html : undefined;
  const css = isWeb ? props.css : undefined;
  useEffect(() => {
    if (!isWeb) return;
    frameWindowRef.current?.postMessage({ type: 'update', html, css }, '*');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWeb, html, css]);

  // Hand back a null window whenever the <iframe> this component owns goes
  // away -- both on unmount and when a Run bumps `runToken` and so replaces
  // the element. The parent otherwise keeps a handle on a destroyed window and
  // posts REPL input into the void.
  useEffect(
    () => () => {
      onWindowReadyRef.current(null);
      frameWindowRef.current = null;
    },
    [runToken],
  );

  return (
    <iframe
      key={runToken}
      title="Output"
      srcDoc={srcDoc}
      sandbox={SANDBOX_PERMISSIONS}
      style={{ width: '100%', height: '100%', border: 0 }}
      onLoad={(e) => {
        frameWindowRef.current = e.currentTarget.contentWindow;
        onWindowReady(e.currentTarget.contentWindow);
      }}
    />
  );
}
