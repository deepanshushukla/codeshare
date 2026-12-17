// Renders one console argument as the Console panel displays it. Lives in
// lib/ (not ConsolePanel.tsx) so the real-browser snippet tests can assert on
// exactly the text a user would see.
//
// `JSON.stringify` alone (what this used to be) degrades the REPL's two most
// common outcomes:
//   - A thrown Error serializes to `{}`, because `name`/`message`/`stack` are
//     all non-enumerable -- so `throw new Error('boom')` rendered as `× {}`.
//   - `undefined` is the *value* `JSON.stringify` returns for `undefined`
//     (not a string), and the surrounding `.join(' ')` turned that into an
//     empty string -- so every statement that evaluates to undefined (`let
//     x = 5`, most assignments, a trailing `console.log(...)`) rendered as a
//     blank row carrying nothing but the `←` glyph.
// Everything else (strings verbatim, plain objects/arrays/numbers via JSON)
// is unchanged. This is display-only: the sandbox bridge in lib/sandbox.ts
// decides what is sent, and is deliberately not touched here.
//
// Nested values used to go through JSON.stringify as well, which printed
// NaN/Infinity as `null`, dropped `undefined` object fields entirely, and
// *threw* on a BigInt (crashing the panel's render). formatValue keeps
// JSON's familiar shape for ordinary data but shows those values as
// JavaScript would.
function formatValue(value: unknown, nested: boolean): string {
  if (typeof value === 'string') return nested ? JSON.stringify(value) : value;
  if (value === undefined) return 'undefined';
  if (typeof value === 'number') return Object.is(value, -0) ? '-0' : String(value);
  if (typeof value === 'bigint') return `${value}n`;
  if (value === null || typeof value !== 'object') return String(value);
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString();
  if (value instanceof RegExp) return String(value);
  if (Array.isArray(value)) return `[${value.map((item) => formatValue(item, true)).join(',')}]`;
  const fields = Object.keys(value).map((key) => `${JSON.stringify(key)}:${formatValue((value as Record<string, unknown>)[key], true)}`);
  return `{${fields.join(',')}}`;
}

export function formatConsoleArg(arg: unknown): string {
  return formatValue(arg, false);
}
