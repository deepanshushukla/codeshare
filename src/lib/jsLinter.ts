// In-editor "typo" diagnostics for the JS and JSX editors: syntax errors and
// references to names that were never declared (`consol.log`, `setCuont`,
// `<Buton />`). These are the mistakes that otherwise only surface after a
// Run, as a ReferenceError in the Console.
//
// ESLint (browser build) is loaded with a dynamic import the first time an
// editor lints, so it stays out of the main bundle and never delays the
// landing page or first paint of a room.
import type { Linter } from 'eslint-linter-browserify';

export type LintIssue = {
  message: string;
  severity: 'error' | 'warning';
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
};

// The package's typings re-export ESLint's own, which aren't installed here,
// so the one message shape this file reads is declared locally.
type LintMessage = { message: string; severity: number; line: number; column: number; endLine?: number; endColumn?: number };

let linterPromise: Promise<Linter> | null = null;
function loadLinter(): Promise<Linter> {
  linterPromise ??= import('eslint-linter-browserify').then((mod) => new mod.Linter());
  return linterPromise;
}

// Every global the sandboxed iframe will have: the browser's own globals
// (read off this window and its prototype chain, so `addEventListener`,
// `fetch`, `document`, `alert`... all count) plus, in React mode, the React /
// ReactDOM UMD globals the sandbox document loads.
let browserGlobals: Record<string, 'readonly'> | null = null;
function getBrowserGlobals(): Record<string, 'readonly'> {
  if (browserGlobals) return browserGlobals;
  const names: Record<string, 'readonly'> = {};
  for (let obj: object | null = globalThis; obj && obj !== Object.prototype; obj = Object.getPrototypeOf(obj)) {
    for (const name of Object.getOwnPropertyNames(obj)) names[name] = 'readonly';
  }
  browserGlobals = names;
  return names;
}

export async function lintJs(source: string, options: { jsx: boolean; extraGlobals?: string[] }): Promise<LintIssue[]> {
  if (!source.trim()) return [];
  const linter = await loadLinter();
  const globals: Record<string, 'readonly'> = { ...getBrowserGlobals() };
  if (options.jsx) {
    globals.React = 'readonly';
    globals.ReactDOM = 'readonly';
  }
  for (const name of options.extraGlobals ?? []) globals[name] = 'readonly';

  const messages: LintMessage[] = linter.verify(
    source,
    [
      {
        files: ['**/*.js', '**/*.jsx'],
        languageOptions: {
          ecmaVersion: 'latest',
          // React snippets use import/export (rewritten by the sandbox); the
          // plain JS tab runs as a classic <script>, so it is linted as one.
          sourceType: options.jsx ? 'module' : 'script',
          globals,
          parserOptions: { ecmaFeatures: { jsx: options.jsx } },
        },
        rules: { 'no-undef': 'error' },
      },
    ],
    options.jsx ? 'input.jsx' : 'input.js',
  );

  return messages
    .filter((m) => m.line > 0)
    .map((m) => ({
      message: m.message.replace(/^Parsing error: /, 'Syntax error: '),
      severity: m.severity === 2 ? 'error' : 'warning',
      line: m.line,
      column: m.column,
      endLine: m.endLine,
      endColumn: m.endColumn,
    }));
}

// Top-level names a JSX tab declares (`function Button`, `const useThing =`,
// `class Store`), so the *other* tab can use them without being flagged: the
// sandbox concatenates Components.jsx and App.jsx into one scope. A regex,
// not a parse, on purpose -- it only feeds the "is this declared?" check, so
// an occasional miss just means a missing squiggle, never a broken run.
export function topLevelNames(source: string): string[] {
  const names = new Set<string>();
  const declaration =
    /^(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm;
  for (const match of source.matchAll(declaration)) names.add(match[1]);
  // Destructured top-level bindings: `const { a, b: c } = ...` / `const [x, y] = ...`
  const destructured = /^(?:export\s+)?(?:const|let|var)\s*[{[]([^}\]]*)[}\]]/gm;
  for (const match of source.matchAll(destructured)) {
    for (const part of match[1].split(',')) {
      const name = part.split(':').pop()?.split('=')[0].trim().replace(/^\.\.\./, '');
      if (name && /^[A-Za-z_$][\w$]*$/.test(name)) names.add(name);
    }
  }
  return [...names];
}
