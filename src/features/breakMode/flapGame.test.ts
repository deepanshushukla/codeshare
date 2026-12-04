import { beforeEach, describe, expect, test } from 'vitest';
import {
  GAP_H,
  PLAYER_SIZE,
  PLAYER_X,
  WALL_W,
  FLAP_VELOCITY,
  GRAVITY,
  RAMP_SCORE,
  WORLD_H,
  collides,
  difficulty,
  createGame,
  flap,
  readBest,
  step,
  writeBest,
  type GameState,
  type Wall,
} from './flapGame';

const fixedRand = () => 0.5;

function run(state: GameState, seconds: number, onFrame?: (s: GameState) => GameState): GameState {
  let s = state;
  for (let t = 0; t < seconds; t += 1 / 60) {
    s = step(s, 1 / 60, fixedRand);
    if (onFrame) s = onFrame(s);
  }
  return s;
}

function wall(x: number, gapY: number): Wall {
  return { x, gapY, gap: GAP_H, lines: [0.5], passed: false };
}

describe('flapGame', () => {
  test('a new game waits on the ready screen without falling', () => {
    const s = run(createGame(), 2);
    expect(s.phase).toBe('ready');
    expect(s.y).toBe(WORLD_H / 2);
    expect(s.walls).toHaveLength(0);
  });

  test('the first flap starts the run, jumps up, and spawns a wall', () => {
    const s = flap(createGame(), fixedRand);
    expect(s.phase).toBe('playing');
    expect(s.vy).toBeLessThan(0);
    expect(s.walls).toHaveLength(1);
  });

  test('without flapping, gravity ends the run on the floor', () => {
    const s = run(flap(createGame(), fixedRand), 3);
    expect(s.phase).toBe('over');
    expect(s.y).toBeGreaterThan(WORLD_H / 2);
  });

  test('flying through a gap scores a point', () => {
    // Hold the player in the gap's centre (as a perfect player would) and
    // check that walls passing by are counted.
    let s = flap(createGame(), fixedRand);
    s = run(s, 6, (frame) => {
      const next = frame.walls.find((w) => w.x + WALL_W >= PLAYER_X - PLAYER_SIZE / 2);
      return next ? { ...frame, y: next.gapY, vy: 0 } : frame;
    });
    expect(s.phase).toBe('playing');
    expect(s.score).toBeGreaterThan(0);
  });

  test('flapping after a crash starts a fresh run', () => {
    const over: GameState = { ...createGame(), phase: 'over', score: 7 };
    const s = flap(over, fixedRand);
    expect(s.phase).toBe('playing');
    expect(s.score).toBe(0);
  });

  test('a huge frame gap (backgrounded tab) is clamped instead of tunnelling', () => {
    const s = step(flap(createGame(), fixedRand), 10, fixedRand);
    expect(s.phase).toBe('playing');
  });

  test('collision: inside the gap is safe, hitting the stack is not', () => {
    const w = wall(PLAYER_X - WALL_W / 2, 240);
    expect(collides(240, [w])).toBe(false);
    expect(collides(240 - GAP_H / 2 - 5, [w])).toBe(true);
    expect(collides(240 + GAP_H / 2 + 5, [w])).toBe(true);
    // A wall that hasn't reached the player yet can't hit them.
    expect(collides(50, [wall(PLAYER_X + 100, 240)])).toBe(false);
  });

  test('collision: the ceiling and the floor', () => {
    expect(collides(PLAYER_SIZE / 2 - 1, [])).toBe(true);
    expect(collides(WORLD_H - PLAYER_SIZE / 2 + 1, [])).toBe(true);
  });

  describe('difficulty', () => {
    test('gets harder with every point, then holds after the ramp', () => {
      const easy = difficulty(0);
      const mid = difficulty(10);
      const hard = difficulty(RAMP_SCORE);
      expect(mid.speed).toBeGreaterThan(easy.speed);
      expect(mid.gap).toBeLessThan(easy.gap);
      expect(mid.spacing).toBeLessThan(easy.spacing);
      expect(hard.speed).toBeGreaterThan(mid.speed);
      expect(difficulty(RAMP_SCORE * 5)).toEqual(hard);
      // Still leaves room for the player (22px) with margin to spare.
      expect(hard.gap).toBeGreaterThan(PLAYER_SIZE * 4);
    });

    test('walls spawned later in a run have narrower openings', () => {
      let s = flap(createGame(), fixedRand);
      const firstGap = s.walls[0].gap;
      s = run(s, 40, (frame) => {
        const next = frame.walls.find((w) => w.x + WALL_W >= PLAYER_X - PLAYER_SIZE / 2);
        return next ? { ...frame, y: next.gapY, vy: 0 } : frame;
      });
      expect(s.score).toBeGreaterThan(RAMP_SCORE);
      expect(s.walls.at(-1)!.gap).toBeLessThan(firstGap);
    });

    test('flashes "faster" every few points while ramping', () => {
      let s = flap(createGame(), fixedRand);
      s = run(s, 12, (frame) => {
        const next = frame.walls.find((w) => w.x + WALL_W >= PLAYER_X - PLAYER_SIZE / 2);
        return next ? { ...frame, y: next.gapY, vy: 0 } : frame;
      });
      expect(s.score).toBeGreaterThanOrEqual(5);
      expect(s.levelUpT).not.toBeNull();
    });

    test('even at full difficulty, every move between walls is physically possible with time to spare', () => {
      // Between clearing one wall and entering the next, the player has
      // `window` seconds. Starting anywhere safe in the old gap, they must be
      // able to reach somewhere safe in the new one: falling from rest, or
      // rising by flapping. Checked for a thousand walls generated at max
      // difficulty, with a 2x safety factor so it's fair for humans.
      const hard = difficulty(RAMP_SCORE);
      const window = (hard.spacing - WALL_W - PLAYER_SIZE) / hard.speed;
      const canFall = 0.5 * GRAVITY * window * window;
      const canRise = -FLAP_VELOCITY * window * 0.5; // flapping every ~half-rise
      let x = 12345;
      const rand = () => {
        x = (x * 16807) % 2147483647;
        return x / 2147483647;
      };
      let s: GameState = { ...flap(createGame(), rand), score: RAMP_SCORE };
      let prev = s.walls[0];
      let lastX = prev.x;
      let checked = 0;
      for (let i = 0; i < 60 * 1200 && checked < 1000; i += 1) {
        // Hold the player in a gap (as a perfect player would) so the run
        // keeps going and keeps generating walls.
        s = { ...step({ ...s, y: s.walls[0].gapY, vy: 0 }, 1 / 60, rand), phase: 'playing' };
        const last = s.walls.at(-1)!;
        const spawned = last.x > lastX; // a new wall appeared at the right
        lastX = last.x;
        if (spawned) {
          const slack = (prev.gap + last.gap) / 2 - PLAYER_SIZE; // both gaps' room
          const drop = last.gapY - prev.gapY - slack;
          const climb = prev.gapY - last.gapY - slack;
          expect(drop * 2).toBeLessThan(canFall);
          expect(climb * 2).toBeLessThan(canRise);
          prev = last;
          checked += 1;
        }
      }
      expect(checked).toBe(1000);
    });
  });

  describe('best score', () => {
    beforeEach(() => localStorage.clear());

    test('round-trips through localStorage', () => {
      expect(readBest()).toBe(0);
      writeBest(12);
      expect(readBest()).toBe(12);
    });

    test('ignores junk', () => {
      localStorage.setItem('codeshare.break.best', 'banana');
      expect(readBest()).toBe(0);
    });
  });
});
