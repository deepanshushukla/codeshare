import { useEffect, useState } from 'react';
import { useTheme } from '../../features/theme/ThemeProvider';
import { tokenizeJs, tokenizePython, type Token } from '../../lib/highlightJs';
import styles from './OrbitVisual.module.scss';

// Translated from the design handoff's hero visual (`design_handoff_codeshare/
// CodeShare v2.dc.html` lines 89-113 / 331 / 443-446): an orbiting ring of
// file-type chips around a center "editor" card that types out a snippet
// one character at a time, then pauses (+50 extra ticks) and moves on to the
// next -- JavaScript, then Python (CodeShare's room types), then around.
const HERO = "function greet(name) {\n  console.log(`Hello, ${name}!`);\n}\n\ngreet('world');";
const HERO_PY = 'def greet(name):\n    print(f"Hello, {name}!")\n\ngreet("Python")';

const SNIPPETS = [
  { code: HERO, tokenize: tokenizeJs, output: 'Hello, world!' },
  { code: HERO_PY, tokenize: tokenizePython, output: 'Hello, Python!' },
];
const PAUSE_TICKS = 50;

// Token tag -> CSS custom property, matching tokens.scss's --tk-* syntax
// palette (same mapping EditorPane's CodeMirror theme draws from).
const TAG_COLOR: Record<NonNullable<Token['tag']>, string> = {
  com: 'var(--tk-com)',
  str: 'var(--tk-str)',
  key: 'var(--tk-key)',
  num: 'var(--tk-num)',
  fn: 'var(--tk-fn)',
};

type OrbitVisualProps = {
  room: string;
};

export default function OrbitVisual({ room }: OrbitVisualProps) {
  // This typing loop is driven in JS, so motion.scss's reduced-motion CSS
  // overrides (which handle every *CSS* animation on this page) cannot reach
  // it -- without this check it would be the one thing still animating,
  // forever, for a user who asked for reduced motion. `useTheme()` exposes
  // the live matchMedia value, so this also reacts to the OS preference
  // being changed while the page is open.
  const { reducedMotion } = useTheme();
  // Seeded from reducedMotion rather than always 0 so the full snippet is
  // already there on the very first paint, with no empty-then-filled flash.
  // One state for both values, so the snippet switch and the reset to 0
  // land in the same render.
  const [{ snippet, typed }, setProgress] = useState(() => ({ snippet: 0, typed: reducedMotion ? HERO.length : 0 }));

  // Ticks every 60ms (handoff line 445), incrementing `typed` until the
  // snippet's length + PAUSE_TICKS (a pause once it's fully shown), then
  // starts the next snippet from 0. Only runs while this component is
  // mounted, and only when the user hasn't asked for reduced motion (which
  // shows the JavaScript snippet, finished, and stays there).
  useEffect(() => {
    if (reducedMotion) {
      // Jump straight to the finished state (the caret still blinks, handled
      // in CSS by `.caret`'s --play-gated blink) and start no timer at all.
      setProgress({ snippet: 0, typed: HERO.length });
      return;
    }
    const id = setInterval(() => {
      setProgress((current) =>
        current.typed > SNIPPETS[current.snippet].code.length + PAUSE_TICKS
          ? { snippet: (current.snippet + 1) % SNIPPETS.length, typed: 0 }
          : { snippet: current.snippet, typed: current.typed + 1 },
      );
    }, 60);
    return () => clearInterval(id);
  }, [reducedMotion]);

  const current = SNIPPETS[snippet];
  const tokens = current.tokenize(current.code.slice(0, typed));
  const done = typed >= current.code.length;

  return (
    <div className={styles.orbit}>
      <div className={styles.ring} />
      <div className={styles.tickRing} />
      <div className={styles.glow} />

      <div className={styles.chipLayer}>
        <div className={styles.chipSlot} data-slot="top">
          <div className={styles.chip} data-color="html">
            &lt;html&gt;
          </div>
        </div>
        <div className={styles.chipSlot} data-slot="right">
          <div className={styles.chip} data-color="css">
            {'{ css }'}
          </div>
        </div>
        <div className={styles.chipSlot} data-slot="bottom">
          <div className={styles.chip} data-color="js">
            js()
          </div>
        </div>
        <div className={styles.chipSlot} data-slot="left">
          <div className={styles.chip} data-color="py">
            &gt;&gt;&gt; py
          </div>
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.cardTitleBar}>
          <span className={styles.cardDot} />
          room/{room}
          <span className={styles.equalizer}>
            <span className={styles.equalizerBar} data-delay="0" />
            <span className={styles.equalizerBar} data-delay="1" />
            <span className={styles.equalizerBar} data-delay="2" />
          </span>
        </div>
        <div className={styles.cardBody}>
          <pre className={styles.code}>
            {tokens.map((token, index) => (
              <span
                key={index}
                style={
                  token.tag
                    ? { color: TAG_COLOR[token.tag], fontStyle: token.tag === 'com' ? 'italic' : undefined }
                    : undefined
                }
              >
                {token.text}
              </span>
            ))}
            <span className={styles.caret} />
          </pre>
        </div>
        <div className={styles.cardFooter}>
          <span className={styles.prompt}>&#10095;</span>
          <span className={styles.footerOutput} style={{ opacity: done ? 1 : 0 }}>
            {current.output}
          </span>
        </div>
      </div>
    </div>
  );
}
