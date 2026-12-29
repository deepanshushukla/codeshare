import type { SessionType } from '../features/session/sessionType';

export const UNTITLED_WEB = 'Untitled Web Room';
export const UNTITLED_REACT = 'Untitled React Room';
export const UNTITLED_PYTHON = 'Untitled Python Room';

type TitleSource = {
  html: string;
  js: string;
  app_jsx: string;
  components_jsx?: string;
  python_code?: string;
};

// Text every new room starts with (the starter heading) and the fallbacks.
// Compared loosely -- case, emoji, spacing and punctuation ignored -- so
// "Welcome to CodeShare 👋" and "welcome to codeshare!" both count.
const GENERIC = new Set([
  'welcometocodeshare',
  'untitledwebroom',
  'untitledreactroom',
  'untitledpythonroom',
  'app',
  'hello',
  'helloworld',
  // The Python starter's second comment line.
  'pressrunctrlcmdenter',
  'printoutputshowsintheconsole',
  'main',
]);

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** True for an empty title or one that only reflects the starter content. */
export function isGenericTitle(title: string | null | undefined): boolean {
  if (!title) return true;
  const key = normalize(title);
  return key === '' || GENERIC.has(key);
}

/**
 * Derives a room's title from its code: the first meaningful <title>, heading,
 * comment or named function/component. The starter text every room is born
 * with ("Welcome to CodeShare 👋") is skipped, so a room is named after what
 * its author actually wrote; with nothing to go on it stays "Untitled …"
 * (My Rooms numbers those so they stay tell-apart-able).
 */
export function titleFromCode(sessionType: SessionType, content: TitleSource): string {
  if (sessionType === 'python') {
    const code = content.python_code ?? '';
    const title = [...pythonDocstrings(code), ...pythonComments(code), ...pythonNames(code)]
      .map(clean)
      .find((text) => text && !isGenericTitle(text));
    return (title ?? UNTITLED_PYTHON).slice(0, 60);
  }
  const candidates =
    sessionType === 'react'
      ? [
          ...jsxTexts(content.app_jsx),
          ...comments(content.app_jsx),
          ...functionNames(content.app_jsx),
          ...functionNames(content.components_jsx ?? ''),
        ]
      : [
          ...tagTexts(content.html, 'title'),
          ...tagTexts(content.html, 'h[1-6]'),
          ...comments(content.js),
          ...htmlComments(content.html),
          ...functionNames(content.js),
        ];

  const title = candidates.map(clean).find((text) => text && !isGenericTitle(text));
  return (title ?? (sessionType === 'react' ? UNTITLED_REACT : UNTITLED_WEB)).slice(0, 60);
}

function clean(text: string): string {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/\{[^}]*\}/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function allMatches(source: string, re: RegExp): string[] {
  return Array.from(source.matchAll(re), (m) => m[1] ?? '');
}

function tagTexts(html: string, tag: string): string[] {
  return allMatches(html, new RegExp(`<(?:${tag})\\b[^>]*>([\\s\\S]*?)</(?:${tag})>`, 'gi'));
}

function htmlComments(html: string): string[] {
  return allMatches(html, /<!--([\s\S]*?)-->/g);
}

function comments(js: string): string[] {
  return [
    ...allMatches(js, /\/\/[ \t]*(.+)/g),
    ...allMatches(js, /\/\*+([\s\S]*?)\*\//g).map((c) => c.replace(/^\s*\*/gm, '')),
  ];
}

// Text directly inside a matching JSX element: <h1>Snake</h1>. Requiring the
// same tag on both sides keeps plain JS out -- a bare `>...<` match used to
// pick up code between an arrow `=>` and a `<=` comparison as the "title".
function jsxTexts(jsx: string): string[] {
  return Array.from(jsx.matchAll(/<([A-Za-z][\w.-]*)\b[^<>]*>([^<>]+)<\/\1\s*>/g), (m) => m[2]).filter((t) =>
    /[a-z]/i.test(t.replace(/\{[^}]*\}/g, '')),
  );
}

/** Named functions/classes/arrow components, split into words: "TodoList" → "Todo List". */
function functionNames(js: string): string[] {
  const names = [
    ...allMatches(js, /\b(?:function|class)\s+([A-Za-z_$][\w$]*)/g),
    ...allMatches(js, /\bconst\s+([A-Z][\w$]*)\s*=\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g),
  ];
  return names.map((n) => {
    const words = n.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
  });
}

function pythonComments(code: string): string[] {
  return allMatches(code, /^[ \t]*#(?!!)[ \t]*(.+)/gm);
}

/** The first line of a module docstring: """Snake game""". */
function pythonDocstrings(code: string): string[] {
  const match = /^\s*(?:"""|''')\s*([^\n]*?)\s*(?:"""|'''|\n)/.exec(code);
  return match ? [match[1]] : [];
}

/** def/class names, split into words: "snake_game" → "Snake game". */
function pythonNames(code: string): string[] {
  return allMatches(code, /^(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)/gm)
    .filter((n) => !n.startsWith('_'))
    .map((n) => {
      const words = n.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').trim();
      return words.charAt(0).toUpperCase() + words.slice(1);
    });
}
