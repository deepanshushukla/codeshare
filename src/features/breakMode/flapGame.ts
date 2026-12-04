// Pure game logic for Break mode's one-button flyer: a cursor that flaps
// through gaps between stacks of code. No DOM, no canvas, no timers -- the
// component owns the loop and rendering, and this file is unit-testable.
//
// All units are logical pixels in a fixed WORLD_W x WORLD_H playfield; the
// renderer scales that to whatever size the canvas actually is.

export const WORLD_W = 360;
export const WORLD_H = 480;

export const PLAYER_X = 90;
export const PLAYER_SIZE = 22;

const GRAVITY = 1500; // px/s^2
const FLAP_VELOCITY = -430; // px/s
const MAX_FALL = 620; // px/s terminal velocity, so a long drop stays readable

export const WALL_W = 58;
export const GAP_H = 138;
const WALL_SPEED = 150; // px/s
const WALL_SPACING = 205; // px between consecutive walls' left edges
const GAP_MARGIN = 50; // keep the gap this far from the top/bottom edge
// Max vertical jump between one gap's centre and the next, so a run never
// asks for a move that can't physically be made.
const MAX_GAP_SHIFT = 150;

export type Phase = 'ready' | 'playing' | 'over';

export type Wall = {
  x: number;
  gapY: number; // centre of the gap
  // Per-wall "code line" widths (0..1), so each stack looks like a different
  // file. Generated once at spawn so the art doesn't flicker frame to frame.
  lines: number[];
  passed: boolean;
};

export type GameState = {
  phase: Phase;
  y: number; // player centre
  vy: number;
  walls: Wall[];
  score: number;
  // Seconds since the run started; drives the idle bob on the ready screen.
  t: number;
};

export function createGame(): GameState {
  return { phase: 'ready', y: WORLD_H / 2, vy: 0, walls: [], score: 0, t: 0 };
}

function makeWall(x: number, prevGapY: number | null, rand: () => number): Wall {
  const min = GAP_MARGIN + GAP_H / 2;
  const max = WORLD_H - GAP_MARGIN - GAP_H / 2;
  let lo = min;
  let hi = max;
  if (prevGapY !== null) {
    lo = Math.max(min, prevGapY - MAX_GAP_SHIFT);
    hi = Math.min(max, prevGapY + MAX_GAP_SHIFT);
  }
  const lines = Array.from({ length: 40 }, () => 0.3 + rand() * 0.6);
  return { x, gapY: lo + rand() * (hi - lo), lines, passed: false };
}

/** Space / tap. Starts a run from `ready`, restarts from `over`, flaps while playing. */
export function flap(state: GameState, rand: () => number = Math.random): GameState {
  if (state.phase === 'over') return flap(createGame(), rand);
  if (state.phase === 'ready') {
    return {
      ...state,
      phase: 'playing',
      vy: FLAP_VELOCITY,
      walls: [makeWall(WORLD_W + 40, null, rand)],
      t: 0,
    };
  }
  return { ...state, vy: FLAP_VELOCITY };
}

export function collides(y: number, walls: Wall[]): boolean {
  const half = PLAYER_SIZE / 2;
  if (y - half <= 0 || y + half >= WORLD_H) return true;
  // A little forgiveness on the hitbox: near-misses should feel like skill,
  // not like being robbed by a corner pixel.
  const inset = 3;
  const left = PLAYER_X - half + inset;
  const right = PLAYER_X + half - inset;
  const top = y - half + inset;
  const bottom = y + half - inset;
  return walls.some((w) => {
    if (right <= w.x || left >= w.x + WALL_W) return false;
    return top < w.gapY - GAP_H / 2 || bottom > w.gapY + GAP_H / 2;
  });
}

/** Advance the world by `dt` seconds. Returns the same object when nothing changes. */
export function step(state: GameState, dt: number, rand: () => number = Math.random): GameState {
  // Clamp: a backgrounded tab can hand us a multi-second dt, which would
  // tunnel the player straight through a wall.
  const d = Math.min(dt, 1 / 30);

  if (state.phase === 'ready') return { ...state, t: state.t + d };
  if (state.phase === 'over') return state;

  const vy = Math.min(state.vy + GRAVITY * d, MAX_FALL);
  const y = state.y + vy * d;

  let score = state.score;
  let walls = state.walls.map((w) => {
    const x = w.x - WALL_SPEED * d;
    if (!w.passed && x + WALL_W < PLAYER_X - PLAYER_SIZE / 2) {
      score += 1;
      return { ...w, x, passed: true };
    }
    return { ...w, x };
  });
  walls = walls.filter((w) => w.x + WALL_W > -10);
  const last = walls[walls.length - 1];
  if (!last || last.x < WORLD_W + 40 - WALL_SPACING) {
    walls.push(makeWall(last ? last.x + WALL_SPACING : WORLD_W + 40, last ? last.gapY : null, rand));
  }

  const next: GameState = { phase: 'playing', y, vy, walls, score, t: state.t + d };
  if (collides(y, walls)) {
    return { ...next, phase: 'over', y: Math.max(PLAYER_SIZE / 2, Math.min(WORLD_H - PLAYER_SIZE / 2, y)) };
  }
  return next;
}

// --- Best score -----------------------------------------------------------

const BEST_KEY = 'codeshare.break.best';

export function readBest(): number {
  try {
    const n = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export function writeBest(n: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(n));
  } catch {
    // Private mode / blocked storage: the best score just won't stick.
  }
}
