import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Globe, Trophy, X } from 'lucide-react';
import {
  PLAYER_SIZE,
  PLAYER_X,
  WALL_W,
  WORLD_H,
  WORLD_W,
  createGame,
  flap,
  readBest,
  step,
  writeBest,
  type GameState,
  type Phase,
} from './flapGame';
import { breakChallenge, breakModeSource, closeBreakMode, useBreakModeOpen } from './breakModeStore';
import { trackBreakClosed, trackBreakOpened } from './breakAnalytics';
import { fetchGlobalBest, readCachedGlobalBest, submitScore } from './globalBest';
import ShareScore from './ShareScore';
import styles from './BreakGame.module.scss';

// After a crash, ignore input briefly so the flap that caused the crash (or
// the one right after it) doesn't instantly throw away the result screen.
const RESTART_COOLDOWN_MS = 450;

type Palette = {
  bg: string;
  line: string;
  wall: string;
  wallEdge: string;
  acc: string;
  accInk: string;
  glow: string;
  err: string;
  font: string;
  tokens: string[];
};

function readPalette(el: Element): Palette {
  const css = getComputedStyle(el);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    bg: v('--ed', '#0d1a1c'),
    line: v('--line', 'rgba(80,220,200,0.12)'),
    wall: v('--bg3', '#1d2e31'),
    wallEdge: v('--line2', 'rgba(80,220,200,0.24)'),
    acc: v('--acc', '#4fd8c8'),
    accInk: v('--acc-ink', '#06201d'),
    glow: v('--glow', 'rgba(80,220,200,0.45)'),
    err: v('--err', '#f07a6a'),
    font: v('--font-mono', 'ui-monospace, monospace'),
    tokens: ['--tk-key', '--tk-str', '--tk-fn', '--tk-attr', '--tk-num', '--tk-com'].map((n) => v(n, '#888')),
  };
}

function draw(ctx: CanvasRenderingContext2D, s: GameState, p: Palette) {
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  // Faint editor gutter lines, scrolling with the walls so there's a sense
  // of speed even between walls.
  ctx.fillStyle = p.line;
  const offset = s.phase === 'playing' || s.phase === 'over' ? (s.t * 150) % 24 : 0;
  for (let x = -offset; x < WORLD_W; x += 24) ctx.fillRect(x, 0, 1, WORLD_H);

  for (const w of s.walls) {
    const gapTop = w.gapY - w.gap / 2;
    const gapBottom = w.gapY + w.gap / 2;
    drawStack(ctx, w.x, 0, gapTop, w.lines, p, 0);
    drawStack(ctx, w.x, gapBottom, WORLD_H - gapBottom, w.lines, p, 17);
  }

  // "Faster" flash when the difficulty steps up: fades out over ~1.2s.
  if (s.phase === 'playing' && s.levelUpT !== null) {
    const age = s.t - s.levelUpT;
    if (age < 1.2) {
      ctx.save();
      ctx.globalAlpha = 1 - age / 1.2;
      ctx.fillStyle = p.acc;
      ctx.font = `700 15px ${p.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('faster ›', WORLD_W / 2, 34 - age * 10);
      ctx.restore();
    }
  }

  // The player: a "{}" block with a glow, tilted by vertical speed.
  const tilt = s.phase === 'ready' ? 0 : Math.max(-0.45, Math.min(0.9, s.vy / 700));
  const bob = s.phase === 'ready' ? Math.sin(s.t * 4) * 6 : 0;
  ctx.save();
  ctx.translate(PLAYER_X, s.y + bob);
  ctx.rotate(tilt);
  ctx.shadowColor = s.phase === 'over' ? p.err : p.glow;
  ctx.shadowBlur = 16;
  ctx.fillStyle = s.phase === 'over' ? p.err : p.acc;
  roundRect(ctx, -PLAYER_SIZE / 2, -PLAYER_SIZE / 2, PLAYER_SIZE, PLAYER_SIZE, 6);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = p.accInk;
  ctx.font = `700 12px ${p.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('{}', 0, 1);
  ctx.restore();
}

// One half of a wall: a dark slab filled with minimap-style "code lines".
function drawStack(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  h: number,
  lines: number[],
  p: Palette,
  seedOffset: number,
) {
  if (h <= 0) return;
  ctx.fillStyle = p.wall;
  ctx.fillRect(x, y, WALL_W, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, WALL_W, h);
  ctx.clip();
  ctx.globalAlpha = 0.75;
  const rowH = 11;
  for (let i = 0; i * rowH < h; i += 1) {
    const width = lines[(i + seedOffset) % lines.length];
    const indent = ((i + seedOffset) % 4 === 0 ? 0 : 6) + 6;
    ctx.fillStyle = p.tokens[(i + seedOffset) % p.tokens.length];
    ctx.fillRect(x + indent, y + i * rowH + 4, (WALL_W - indent - 6) * width, 4);
  }
  ctx.restore();
  ctx.strokeStyle = p.wallEdge;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, WALL_W - 1, h - 1);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Break mode: a one-button mini game in a modal over the room. Nothing in the
 * room is touched -- editors, presence and sync keep running underneath.
 *
 * It's bundled with the room (no lazy chunk, no assets, no network), so it
 * still opens after the connection has dropped, which is exactly when the
 * "Reconnecting…" banner offers it.
 */
export default function BreakGame() {
  const open = useBreakModeOpen();
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && closeBreakMode()}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        {open && <BreakGameContent />}
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function BreakGameContent() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<GameState>(createGame());
  const overAtRef = useRef(0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(readBest);
  const [newBest, setNewBest] = useState(false);
  const [globalBest, setGlobalBest] = useState(readCachedGlobalBest);
  const [newGlobal, setNewGlobal] = useState(false);
  const [beat] = useState(breakChallenge);
  const globalBestRef = useRef(globalBest);
  const runsRef = useRef(0);

  const applyGlobal = useCallback((n: number | null) => {
    if (n === null) return;
    globalBestRef.current = Math.max(globalBestRef.current, n);
    setGlobalBest(globalBestRef.current);
  }, []);

  // Fetch the global best on open, and push this browser's personal best up
  // in case it was set offline and never reached the server.
  useEffect(() => {
    let cancelled = false;
    const mine = readBest();
    void (mine > 0 ? submitScore(mine) : fetchGlobalBest()).then((n) => {
      if (!cancelled) applyGlobal(n);
    });
    return () => {
      cancelled = true;
    };
  }, [applyGlobal]);

  const doFlap = useCallback(() => {
    const g = gameRef.current;
    if (g.phase === 'over' && performance.now() - overAtRef.current < RESTART_COOLDOWN_MS) return;
    if (g.phase === 'over') {
      setNewBest(false);
      setNewGlobal(false);
    }
    if (g.phase !== 'playing') runsRef.current += 1;
    gameRef.current = flap(g);
  }, []);

  // Analytics: one `break_opened` when this mounts, one `break_closed` when
  // it goes away -- closed normally, or the whole tab closed mid-break
  // (pagehide), whichever comes first.
  useEffect(() => {
    const source = breakModeSource();
    const openedAt = Date.now();
    let reported = false;
    const reportClose = () => {
      if (reported) return;
      reported = true;
      trackBreakClosed(source, Date.now() - openedAt, runsRef.current, readBest());
    };
    trackBreakOpened(source);
    window.addEventListener('pagehide', reportClose);
    return () => {
      window.removeEventListener('pagehide', reportClose);
      reportClose();
    };
  }, []);

  // The render loop. React state is only touched when phase/score change, so
  // the modal re-renders a few times per run, not 60 times a second.
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return; // jsdom, or a browser with canvas disabled

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = WORLD_W * dpr;
    canvas.height = WORLD_H * dpr;
    ctx.scale(dpr, dpr);
    const palette = readPalette(canvas);

    let raf = 0;
    let last = performance.now();
    let shownPhase: Phase = 'ready';
    let shownScore = 0;

    const frame = (now: number) => {
      const prev = gameRef.current;
      const next = step(prev, (now - last) / 1000);
      last = now;
      gameRef.current = next;

      if (next.score !== shownScore) {
        shownScore = next.score;
        setScore(next.score);
      }
      if (next.phase !== shownPhase) {
        shownPhase = next.phase;
        setPhase(next.phase);
        if (next.phase === 'over') {
          overAtRef.current = now;
          const previousBest = readBest();
          if (next.score > previousBest) {
            writeBest(next.score);
            setBest(next.score);
            setNewBest(true);
            if (next.score > globalBestRef.current) {
              setNewGlobal(true);
              applyGlobal(next.score);
            }
            void submitScore(next.score).then(applyGlobal);
          }
        }
      }

      draw(ctx, next, palette);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [applyGlobal]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== ' ' && event.key !== 'ArrowUp' && event.key !== 'w' && event.key !== 'W') return;
    // Let Space keep activating the close button when it has focus.
    if ((event.target as HTMLElement).closest('button')) return;
    event.preventDefault();
    if (!event.repeat) doFlap();
  };

  return (
    <Dialog.Content
      className={styles.content}
      aria-describedby={undefined}
      onKeyDown={onKeyDown}
      onOpenAutoFocus={(event) => {
        // Focus the playfield, not the close button, so the first Space flies.
        event.preventDefault();
        stageRef.current?.focus();
      }}
    >
      <div className={styles.header}>
        <Dialog.Title className={styles.title}>Take a break</Dialog.Title>
        <Dialog.Close className={styles.close} aria-label="Close break mode">
          <X size={16} aria-hidden="true" />
        </Dialog.Close>
      </div>

      <dl className={styles.stats}>
        <div className={styles.stat}>
          <dt>Score</dt>
          <dd className={styles.statScore} aria-live="polite">
            {score}
          </dd>
        </div>
        <div className={styles.stat}>
          <dt>
            <Trophy size={12} aria-hidden="true" />
            Your best
          </dt>
          <dd>{best}</dd>
        </div>
        <div className={styles.stat}>
          <dt>
            <Globe size={12} aria-hidden="true" />
            Global best
          </dt>
          <dd title="The highest score anyone on CodeShare has reached">{globalBest > 0 ? globalBest : '—'}</dd>
        </div>
      </dl>

      <div
        ref={stageRef}
        className={styles.stage}
        tabIndex={0}
        role="application"
        aria-label="Flappy cursor game. Press Space, up arrow or tap to fly."
        onPointerDown={(event) => {
          event.preventDefault();
          stageRef.current?.focus();
          doFlap();
        }}
      >
        <canvas ref={canvasRef} className={styles.canvas} />

        {phase === 'ready' && (
          <div className={styles.message}>
            {beat ? (
              <>
                <p className={styles.challengeBig}>Challenge: beat {beat}</p>
                <p className={styles.lead}>Someone shipped {beat} {beat === 1 ? 'line' : 'lines'}. Fly through the gaps to top it.</p>
              </>
            ) : (
              <>
                <p className={styles.lead}>Fly the cursor through the gaps.</p>
                {globalBest > 0 && <p className={styles.challenge}>Can you beat the global best of {globalBest}?</p>}
              </>
            )}
            <p className={styles.hint}>
              <kbd>Space</kbd> or tap to fly
            </p>
          </div>
        )}
        {phase === 'over' && (
          <div className={styles.message}>
            <p className={styles.error}>
              Uncaught CollisionError
              <span>at line {score + 1}</span>
            </p>
            <p className={styles.lead}>
              {newGlobal
                ? `New global record: ${score}!`
                : newBest
                  ? `New personal best: ${score}!`
                  : `${score} shipped · best ${best}`}
            </p>
            {beat && score > beat ? (
              <p className={styles.challengeBig}>Challenge won! You beat {beat}</p>
            ) : beat ? (
              <p className={styles.challenge}>
                {beat - score + 1} more to beat the challenge ({beat})
              </p>
            ) : (
              !newGlobal &&
              globalBest > score && <p className={styles.challenge}>{globalBest - score} short of the global best</p>
            )}
            <p className={styles.hint}>
              <kbd>Space</kbd> or tap to retry
            </p>
          </div>
        )}
      </div>

      {/* Same slot either way, so the dialog doesn't change height when a
          run ends. */}
      {phase === 'over' && score > 0 ? (
        <ShareScore score={score} globalBest={globalBest} />
      ) : (
        <p className={styles.footnote}>Your room stays open underneath. Press Esc to get back to it.</p>
      )}
    </Dialog.Content>
  );
}
