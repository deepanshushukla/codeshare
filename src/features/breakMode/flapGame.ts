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

export const GRAVITY = 1500; // px/s^2
export const FLAP_VELOCITY = -430; // px/s
const MAX_FALL = 620; // px/s terminal velocity, so a long drop stays readable

export const WALL_W = 58;
const GAP_MARGIN = 50; // keep the gap this far from the top/bottom edge

// --- Difficulty -------------------------------------------------------------
// Every line shipped nudges the game harder, easing in over the first
// RAMP_SCORE points and then holding, so a long run gets tense without ever
// becoming impossible. Each knob goes from its easy value (score 0) to its
// hard value (score >= RAMP_SCORE).
export const RAMP_SCORE = 30;
const EASY = { speed: 150, gap: 138, spacing: 205, shift: 150 };
const HARD = { speed: 215, gap: 112, spacing: 190, shift: 115 };
// Show a "faster" flash at these scores, while the ramp is still climbing.
export const LEVEL_EVERY = 5;

export type Difficulty = {
  speed: number; // px/s the walls scroll
  gap: number; // px height of the opening
  spacing: number; // px between consecutive walls' left edges
  // Max vertical jump between one gap's centre and the next. Shrinks as
  // walls get faster and closer, so there is always time to make the move.
  shift: number;
};

export function difficulty(score: number): Difficulty {
  const k = Math.min(Math.max(score, 0) / RAMP_SCORE, 1);
  // Ease-out: the early points bite noticeably, the last few barely move.
  const e = 1 - (1 - k) * (1 - k);
  const mix = (a: number, b: number) => a + (b - a) * e;
  return { speed: mix(EASY.speed, HARD.speed), gap: mix(EASY.gap, HARD.gap), spacing: mix(EASY.spacing, HARD.spacing), shift: mix(EASY.shift, HARD.shift) };
}

/** The opening on the very first wall, for callers that need a reference size. */
export const GAP_H = EASY.gap;

export type Phase = 'ready' | 'playing' | 'over';

export type Wall = {
  x: number;
  gapY: number; // centre of the gap
  // Height of this wall's opening, fixed at spawn: walls already on screen
  // never change shape when the difficulty steps up.
  gap: number;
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
  // `t` when the difficulty last stepped up (every LEVEL_EVERY points), for
  // the brief "faster" flash. null until the first step.
  levelUpT: number | null;
};

export function createGame(): GameState {
  return { phase: 'ready', y: WORLD_H / 2, vy: 0, walls: [], score: 0, t: 0, levelUpT: null };
}

function makeWall(x: number, prevGapY: number | null, score: number, rand: () => number): Wall {
  const { gap, shift } = difficulty(score);
  const min = GAP_MARGIN + gap / 2;
  const max = WORLD_H - GAP_MARGIN - gap / 2;
  let lo = min;
  let hi = max;
  if (prevGapY !== null) {
    lo = Math.max(min, prevGapY - shift);
    hi = Math.min(max, prevGapY + shift);
  }
  const lines = Array.from({ length: 40 }, () => 0.3 + rand() * 0.6);
  return { x, gapY: lo + rand() * (hi - lo), gap, lines, passed: false };
}

/** Space / tap. Starts a run from `ready`, restarts from `over`, flaps while playing. */
export function flap(state: GameState, rand: () => number = Math.random): GameState {
  if (state.phase === 'over') return flap(createGame(), rand);
  if (state.phase === 'ready') {
    return {
      ...state,
      phase: 'playing',
      vy: FLAP_VELOCITY,
      walls: [makeWall(WORLD_W + 40, null, 0, rand)],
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
    return top < w.gapY - w.gap / 2 || bottom > w.gapY + w.gap / 2;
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

  const { speed, spacing } = difficulty(state.score);
  let score = state.score;
  let walls = state.walls.map((w) => {
    const x = w.x - speed * d;
    if (!w.passed && x + WALL_W < PLAYER_X - PLAYER_SIZE / 2) {
      score += 1;
      return { ...w, x, passed: true };
    }
    return { ...w, x };
  });
  walls = walls.filter((w) => w.x + WALL_W > -10);
  const last = walls[walls.length - 1];
  if (!last || last.x < WORLD_W + 40 - spacing) {
    walls.push(makeWall(last ? last.x + spacing : WORLD_W + 40, last ? last.gapY : null, score, rand));
  }

  const t = state.t + d;
  const leveledUp = score !== state.score && score % LEVEL_EVERY === 0 && score <= RAMP_SCORE;
  const levelUpT = leveledUp ? t : state.levelUpT;
  const next: GameState = { phase: 'playing', y, vy, walls, score, t, levelUpT };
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
