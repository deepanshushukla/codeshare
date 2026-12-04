import { beforeEach, describe, expect, test } from 'vitest';
import {
  GAP_H,
  PLAYER_SIZE,
  PLAYER_X,
  WALL_W,
  WORLD_H,
  collides,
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
  return { x, gapY, lines: [0.5], passed: false };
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
