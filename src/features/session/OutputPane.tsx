import { RotateCw, ShieldAlert } from 'lucide-react';
import OutputFrame from './OutputFrame';
import { runShortcutLabel } from '../../lib/platform';
import styles from './OutputPane.module.scss';

type OutputFrameProps =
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
    };

// Wraps OutputFrame (the sandboxed <iframe> -- see OutputFrame.tsx for the
// security rationale) with the 36px pane header the
// design handoff gives every pane: a glyph, a label, and (here) a reload
// button in place of the line-count/clear affordances the editor/console
// panes show. `onRun` is the same callback RunControls' Run button already
// calls (SessionWorkspace's handleRun, which bumps runToken) -- passed in
// rather than reimplemented, so "Run" and this reload button always do
// exactly the same thing.
//
// This component is ONLY for the visible, on-tab Output pane.
// SessionWorkspace's off-screen mount (which keeps the sandboxed iframe alive
// so Run/REPL work before the Output tab is ever opened) continues to render
// the bare OutputFrame directly -- there is no visible chrome to put a header
// on there, and that mount must stay exactly as it is.
export default function OutputPane({
  onRun,
  frameSlot,
  ...frameProps
}: OutputFrameProps & {
  onRun: () => void;
  // When given, the pane leaves an empty slot here instead of rendering the
  // frame itself, and the caller positions a frame it keeps mounted elsewhere
  // over it (Python rooms: moving an iframe in the DOM reloads it, which
  // would restart Python). See PythonSessionWorkspace.
  frameSlot?: (el: HTMLDivElement | null) => void;
}) {
  return (
    <div className={styles.pane}>
      <div className={styles.header}>
        <span className={styles.glyph} style={{ color: 'oklch(0.78 0.15 150)' }}>
          ▶
        </span>
        <span>output</span>
        {/* Anyone can put a convincing fake login form in a shared room, so
            say plainly whose page this is. */}
        <span
          className={styles.untrusted}
          title="This preview runs code written by people in this room, not by CodeShare. Never type passwords or payment details into it."
        >
          <ShieldAlert size={12} aria-hidden="true" />
          <span className={styles.untrustedText}>user code · don’t enter passwords</span>
        </span>
        <button type="button" className={styles.reloadButton} title="Reload" aria-label="Reload" onClick={onRun}>
          <RotateCw size={13} />
        </button>
      </div>
      <div className={styles.frameHost}>
        {frameSlot ? <div ref={frameSlot} className={styles.frameSlot} /> : <OutputFrame {...frameProps} />}
        {frameProps.runToken === 0 && (
          <div className={styles.emptyState} aria-live="polite">
            {frameProps.sessionType === 'python' ? (
              <>
                <div>// Press Run or {runShortcutLabel().text} to run main.py.</div>
                <div>// print() output shows here and in the Console.</div>
              </>
            ) : frameProps.sessionType === 'react' ? (
              <div>// Press Run or {runShortcutLabel().text} to render your app.</div>
            ) : (
              <>
                <div>// HTML/CSS update live as you type.</div>
                <div>// Press Run or {runShortcutLabel().text} to run your JS.</div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
