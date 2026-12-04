// The shared score card (1200x630, the Open Graph size), as a satori element
// tree. Plain objects instead of JSX so the function needs no JSX config.
//
// Kept visually in step with the in-app game: dark editor background,
// accent {} block, walls made of "code lines".

type Node = { type: string; props: Record<string, unknown> & { children?: unknown } };

const h = (type: string, style: Record<string, unknown>, children?: unknown): Node => ({
  type,
  props: { style: { display: 'flex', ...style }, children },
});

const BG = '#061416';
const ACC = '#4fd8c8';
const INK = '#06201d';
const TEXT = '#e6f4f1';
const MUTED = '#8fb3ae';
const WALL = '#132629';
const TOKENS = ['#c792ea', '#ecc48d', '#4fd8c8', '#82aaff', '#f07a6a', '#7fdbca'];

/** Clamp anything from a URL to a sane, displayable score. */
export function parseScore(raw: string | null | undefined): number | null {
  if (!raw || !/^\d{1,4}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= 2000 ? n : null;
}

function wall(left: number, gapTop: number, gapH: number): Node {
  const stack = (height: number, seed: number) =>
    h(
      'div',
      {
        width: 90,
        height,
        background: WALL,
        border: '2px solid #1f3a3e',
        flexDirection: 'column',
        padding: '10px 10px',
        gap: 9,
        overflow: 'hidden',
      },
      Array.from({ length: Math.max(1, Math.floor(height / 19)) }, (_, i) =>
        h('div', {
          height: 8,
          width: `${40 + ((i * 37 + seed) % 50)}%`,
          marginLeft: (i + seed) % 3 === 0 ? 0 : 10,
          borderRadius: 4,
          background: TOKENS[(i + seed) % TOKENS.length],
          opacity: 0.8,
        }),
      ),
    );
  return h('div', { position: 'absolute', left, top: 0, bottom: 0, flexDirection: 'column', justifyContent: 'space-between' }, [
    stack(gapTop, left),
    stack(630 - gapTop - gapH, left + 3),
  ]);
}

export function scoreCard(score: number, globalBest: number | null): Node {
  const isRecord = globalBest !== null && score >= globalBest;
  const sub = isRecord
    ? 'That’s the global best on CodeShare.'
    : globalBest
      ? `Global best: ${globalBest}`
      : 'A tiny game inside every CodeShare room.';

  return h('div', { width: 1200, height: 630, background: BG, position: 'relative', fontFamily: 'Noto Sans' }, [
    // Editor gutter lines.
    ...Array.from({ length: 50 }, (_, i) =>
      h('div', { position: 'absolute', left: i * 24, top: 0, bottom: 0, width: 1, background: 'rgba(80,220,200,0.08)' }),
    ),
    // Playfield on the right.
    wall(760, 150, 230),
    wall(1010, 260, 230),
    h(
      'div',
      {
        position: 'absolute',
        left: 880,
        top: 300,
        width: 64,
        height: 64,
        borderRadius: 14,
        background: ACC,
        color: INK,
        fontSize: 30,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: `0 0 50px ${ACC}`,
        transform: 'rotate(-14deg)',
      },
      '{}',
    ),
    // Copy on the left.
    h('div', { position: 'absolute', left: 72, top: 64, bottom: 64, width: 640, flexDirection: 'column' }, [
      h('div', { fontSize: 30, color: TEXT, alignItems: 'center' }, [
        h('span', { color: ACC }, '{'),
        h('span', {}, 'CodeShare'),
        h('span', { color: ACC }, '}'),
        h(
          'span',
          { marginLeft: 20, padding: '4px 14px', borderRadius: 999, border: `2px solid ${ACC}`, color: ACC, fontSize: 20, letterSpacing: 2 },
          'BREAK MODE',
        ),
      ]),
      h('div', { marginTop: 40, fontSize: 40, color: MUTED }, 'I shipped'),
      h('div', { alignItems: 'flex-end', gap: 20 }, [
        h('span', { fontSize: 190, lineHeight: 1, color: ACC, letterSpacing: -6 }, String(score)),
        h('span', { fontSize: 44, color: TEXT, marginBottom: 26 }, score === 1 ? 'line' : 'lines'),
      ]),
      h('div', { marginTop: 18, fontSize: 56, color: TEXT, letterSpacing: -1 }, isRecord ? 'Global record!' : 'Can you beat me?'),
      h('div', { marginTop: 8, fontSize: 28, color: MUTED }, sub),
      h('div', { marginTop: 'auto', fontSize: 26, color: ACC }, 'Play free → codeshare.in'),
    ]),
  ]);
}
