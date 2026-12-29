import { PLOT_BACKEND_DIR, PLOT_BACKEND_MODULE, PLOT_BACKEND_SOURCE, PLOT_RESET, PLOT_SETUP, PLOT_SHOW_REMAINING } from './pythonPlots';
// Builds the HTML document rendered inside the sandboxed output <iframe>.
//
// SECURITY: this is the ONLY place in the app where user-authored JS is
// allowed to execute. It never runs in the main application window -- it is
// injected as `srcDoc` into an <iframe sandbox="allow-scripts"> (see
// OutputFrame.tsx), which gives the iframe an opaque origin with no
// `allow-same-origin`. That means even if this bridge script has a bug, the
// iframe cannot reach the parent window's localStorage, cookies, or JS
// globals (e.g. the Supabase client instance). There is no eval() or
// `new Function()` anywhere in the main app's React tree; the user's JS is
// executed only because the browser parses and runs a <script> tag inside
// this separately-sandboxed document, exactly as it would for any other
// HTML page.
// The iframe's sandbox flags, shared by OutputFrame.tsx and the real-browser
// snippet tests (e2e/sandbox.spec.ts) so the tests always exercise exactly
// what ships. Never add allow-same-origin: combined with allow-scripts it
// lets user code reach this app's storage and Supabase session.
//   allow-scripts -- run the user's code at all
//   allow-modals  -- alert/confirm/prompt
//   allow-forms   -- without it the browser cancels form submission before
//                    the submit event fires, so onSubmit handlers never run
export const SANDBOX_PERMISSIONS = 'allow-scripts allow-modals allow-forms';

export type ConsoleEntry = { id: string; level: 'log' | 'warn' | 'error' | 'info' | 'result'; args: unknown[] };

export type SandboxMessage =
  | { type: 'console'; level: ConsoleEntry['level']; args: unknown[] }
  | { type: 'runtime-error'; message: string };

// `parent.postMessage` (used by the bridge below to relay console calls out
// of the sandboxed iframe) carries its payload through the structured-clone
// algorithm, which cannot clone DOM nodes, functions, or symbols -- it
// throws DataCloneError synchronously instead. Before this existed, logging
// a DOM element (`console.log(document.createElement('button'))`) threw
// *inside* the wrapped console.log, which both skipped the native
// console.log passthrough and surfaced as an uncaught exception in the
// user's own script. This walks a console argument and swaps in a
// clone-safe stand-in for anything postMessage can't carry, so logging a
// DOM node (or a function, or an object containing either) behaves like a
// normal console call instead of crashing the sandbox.
//
// Exported so it has real unit tests against actual DOM nodes/functions
// (see sandbox.test.ts) rather than only being exercised as an opaque
// string inside BRIDGE_SCRIPT. Its source is embedded into BRIDGE_SCRIPT via
// `.toString()` below so the sandboxed iframe runs this exact, tested
// implementation -- not a hand-copied duplicate that could drift from it.
export function serializeForBridge(value: unknown, seen: unknown[] = [], depth = 4): unknown {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'function') {
      return `[Function: ${(value as (...args: unknown[]) => unknown).name || 'anonymous'}]`;
    }
    if (typeof value === 'symbol') return value.toString();
    return value;
  }
  if (typeof Node !== 'undefined' && value instanceof Node) {
    if (value.nodeType === 1) {
      const el = value as Element;
      const id = el.id ? `#${el.id}` : '';
      const classes = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : '';
      return `<${el.tagName.toLowerCase()}${id}${classes}>`;
    }
    return '[Node]';
  }
  // Error/Date/RegExp are structured-cloneable natively -- leave them as-is
  // so ConsolePanel's `instanceof Error` display logic keeps working.
  if (value instanceof Error || value instanceof Date || value instanceof RegExp) return value;
  if (seen.includes(value)) return '[Circular]';
  if (depth <= 0) return Array.isArray(value) ? '[Array]' : '[Object]';
  const nextSeen = seen.concat([value]);
  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => serializeForBridge(item, nextSeen, depth - 1));
  }
  if (value instanceof Map) {
    return Array.from(value.entries())
      .slice(0, 100)
      .map(([k, v]) => [serializeForBridge(k, nextSeen, depth - 1), serializeForBridge(v, nextSeen, depth - 1)]);
  }
  if (value instanceof Set) {
    return Array.from(value.values())
      .slice(0, 100)
      .map((v) => serializeForBridge(v, nextSeen, depth - 1));
  }
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(value as object).slice(0, 100)) {
    result[key] = serializeForBridge((value as Record<string, unknown>)[key], nextSeen, depth - 1);
  }
  return result;
}

// This string is injected into the sandboxed iframe's own document and runs
// only in that isolated context -- never in the main window. It wraps
// console methods and window.onerror so output/errors are relayed to the
// parent via postMessage instead of being silently dropped inside the
// sandboxed frame (which has no visible devtools console of its own). It
// also listens for `{ type: 'repl', code }` messages from the parent
// (Console panel REPL input, see ConsolePanel.tsx / SessionWorkspace.tsx)
// and `eval`s them -- but that eval runs inside this sandboxed document's
// own opaque `about:srcdoc` origin (no `allow-same-origin`), so it cannot
// reach the parent window's Supabase client, storage, or anything else
// outside the iframe. There is still no eval() anywhere in the main app's
// React tree.
const BRIDGE_SCRIPT = `
(function () {
  var serializeForBridge = ${serializeForBridge.toString()};
  function wrap(level, original) {
    return function () {
      var args = Array.prototype.slice.call(arguments);
      try {
        var safeArgs = args.map(function (a) { return serializeForBridge(a); });
        parent.postMessage({ type: 'console', level: level, args: safeArgs }, '*');
      } catch (err) {
        // Last-resort fallback so a value serializeForBridge didn't catch
        // (or a postMessage quirk) still can't crash the user's script --
        // the native console call below still runs either way.
        try {
          parent.postMessage({ type: 'console', level: level, args: args.map(String) }, '*');
        } catch (err2) {
          // Give up relaying this one; never let the bridge itself throw.
        }
      }
      original.apply(console, args);
    };
  }
  // A fresh frame's \`window.name\` is "" -- so the classic detached-method
  // snippet (\`const f = obj.getName; f()\`, where sloppy-mode \`this\` falls
  // back to \`window\`) printed an empty, invisible Console row instead of
  // the \`undefined\` every tutorial (and Node) shows. Nothing in a playground
  // relies on the frame's name, so make it an ordinary unset global.
  try {
    Object.defineProperty(window, 'name', { value: undefined, writable: true, configurable: true });
  } catch (err) {
    // Leave the native property alone if this engine refuses the redefinition.
  }
  // Storage: without allow-same-origin (which must never be granted, see
  // SANDBOX_PERMISSIONS) this frame has an opaque origin, and merely reading
  // window.localStorage throws a SecurityError -- so every to-do list or
  // theme toggle that persists state died on its first line. Swap in an
  // in-memory Storage with the same API. It lasts until the next Run, and it
  // can't touch the app's own storage, so the security model is unchanged.
  function memoryStorage() {
    var data = new Map();
    var store = {
      getItem: function (k) { k = String(k); return data.has(k) ? data.get(k) : null; },
      setItem: function (k, v) { data.set(String(k), String(v)); },
      removeItem: function (k) { data.delete(String(k)); },
      clear: function () { data.clear(); },
      key: function (i) { var keys = Array.from(data.keys()); return i < keys.length ? keys[i] : null; },
    };
    Object.defineProperty(store, 'length', { get: function () { return data.size; } });
    return store;
  }
  ['localStorage', 'sessionStorage'].forEach(function (name) {
    try {
      window[name].getItem('__cs_probe');
    } catch (err) {
      try {
        Object.defineProperty(window, name, { value: memoryStorage(), configurable: true, writable: true });
      } catch (err2) {
        // Leave the native (throwing) accessor if it can't be replaced.
      }
    }
  });
  // Forms: the iframe is sandboxed with allow-forms (see OutputFrame.tsx) so
  // submit events fire at all. A submit the user's code doesn't
  // preventDefault() would navigate this frame away -- wiping the Output and
  // killing this bridge -- so it is stopped here, after the page's own
  // handlers (React listens at its root, which bubbles before window), with
  // a Console hint explaining what a real page would have done.
  window.addEventListener('submit', function (event) {
    if (event.defaultPrevented) return;
    event.preventDefault();
    console.warn('Form submitted without event.preventDefault() -- on a real page this would reload it. ' +
      'Call e.preventDefault() in your submit handler to handle the data in JavaScript.');
  });
  console.log = wrap('log', console.log);
  console.warn = wrap('warn', console.warn);
  console.error = wrap('error', console.error);
  console.info = wrap('info', console.info);
  // React's development build replays a render error so it is reported as
  // "uncaught" twice in a row; relaying both would double every error in the
  // Console. Only an identical message within a moment of the last is dropped.
  var lastError = { message: null, at: 0 };
  window.onerror = function (message) {
    var text = String(message);
    var now = Date.now();
    if (text === lastError.message && now - lastError.at < 1000) return true;
    lastError = { message: text, at: now };
    parent.postMessage({ type: 'runtime-error', message: text }, '*');
    return true;
  };
  // Keys pressed while the preview has focus stay inside this document, so
  // the parent's Cmd/Ctrl+Enter Run listener would never see them. Forward
  // just that one shortcut (RunControls accepts it only from its own frames).
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      parent.postMessage({ type: 'run-shortcut' }, '*');
    }
  });
  window.addEventListener('message', function (event) {
    // Commands come only from the CodeShare page hosting this frame. A site
    // that frames CodeShare can still reach this window (frames[0].frames[0])
    // and must not be able to drive the console or rewrite the preview.
    if (event.source !== parent) return;
    if (event.data && event.data.type === 'repl') {
      // A Python room's runner installs its own console evaluator.
      if (typeof window.__csRepl === 'function') {
        window.__csRepl(event.data.code);
        return;
      }
      try {
        var replResult = eval(event.data.code);
        parent.postMessage({ type: 'console', level: 'result', args: [serializeForBridge(replResult)] }, '*');
      } catch (err) {
        parent.postMessage({ type: 'console', level: 'error', args: [err] }, '*');
      }
    } else if (event.data && event.data.type === 'update') {
      // Live HTML/CSS preview: patches the DOM in place via innerHTML/
      // textContent, never eval or a document reload -- so it never re-runs
      // the user's <script> (that stays Run-button-only, see OutputFrame.tsx)
      // and never throws the mid-keystroke syntax errors a reload would.
      var styleEl = document.getElementById('__cs_style');
      if (styleEl) styleEl.textContent = event.data.css;
      var rootEl = document.getElementById('__cs_root');
      if (rootEl) rootEl.innerHTML = event.data.html;
    }
  });
})();
`;

export function buildSandboxDocument(html: string, css: string, js: string): string {
  // html/css live inside id'd elements (not bare in the body) so the bridge's
  // 'update' handler above can target them directly -- see OutputFrame.tsx
  // for what posts those messages and why only html/css do, never js.
  return `<!DOCTYPE html>
<html>
  <head><style id="__cs_style">${css}</style></head>
  <body>
    <div id="__cs_root">${html}</div>
    <script>${BRIDGE_SCRIPT}</script>
    <script>${js}</script>
  </body>
</html>`;
}

// Real-world React snippets almost always start with `import React from
// 'react'` (or `import * as React from 'react'`, `import { useState } from
// 'react'`, `export default function App()`), but there is no bundler or
// module loader anywhere in this sandbox -- only the React/ReactDOM UMD
// globals the CDN scripts attach to `window`. A literal `import`/`export`
// statement is invalid syntax inside the `new Function(...)` body the
// transformed code runs in, so without this, pasting completely ordinary
// React code throws a bare SyntaxError. This rewrites every import form
// (default, namespace, named, aliased, combined, multi-line) from 'react' /
// 'react-dom' / 'react-dom/client' into equivalent reads off the globals.
// CSS side-effect imports are dropped (the CSS tab already applies). An
// import from any other package becomes a `throw` naming that package, so
// the user gets "Can't import "lodash"" instead of "Cannot use import
// statement outside a module". Not a full module resolver -- this is a
// playground, not a bundler.
const MODULE_GLOBALS: Record<string, string> = {
  react: 'React',
  'react-dom': 'ReactDOM',
  'react-dom/client': 'ReactDOM',
};

function rewriteImportClause(clause: string, globalName: string): string {
  const statements: string[] = [];
  // Default and/or namespace bindings come before any `{...}` part.
  const braceIndex = clause.indexOf('{');
  const head = braceIndex === -1 ? clause : clause.slice(0, braceIndex);
  for (const part of head.split(',').map((p) => p.trim()).filter(Boolean)) {
    const name = part.replace(/^\*\s*as\s+/, '').trim();
    // Same-name bindings are already in scope (they are the parameters of the
    // `new Function` the code runs in); `const React = React` would be a TDZ error.
    if (name && name !== globalName) statements.push(`const ${name} = ${globalName};`);
  }
  if (braceIndex !== -1) {
    const inner = clause.slice(braceIndex + 1, clause.lastIndexOf('}')).replace(/\b([\w$]+)\s+as\s+([\w$]+)/g, '$1: $2');
    statements.push(`const {${inner}} = ${globalName};`);
  }
  return statements.join(' ');
}

export function stripReactModuleSyntax(source: string): string {
  return (
    source
      // `import <clause> from '<module>';` (clause may span lines)
      .replace(/\bimport\s+(type\s+)?([\w$*{][^;'"]*?)\s+from\s*['"]([^'"]+)['"]\s*;?/g, (_m, typeOnly, clause: string, mod: string) => {
        if (typeOnly) return '';
        const globalName = MODULE_GLOBALS[mod];
        if (!globalName) {
          return `throw new Error(${JSON.stringify(
            `Can't import "${mod}": only "react" and "react-dom" are available in this playground. Define it in the Components tab instead.`,
          )});`;
        }
        return rewriteImportClause(clause, globalName);
      })
      // Side-effect imports: `import './styles.css';`
      .replace(/\bimport\s*['"]([^'"]+)['"]\s*;?/g, (_m, mod: string) =>
        /\.(css|scss|sass|less)$/.test(mod) || MODULE_GLOBALS[mod]
          ? ''
          : `throw new Error(${JSON.stringify(`Can't import "${mod}": only "react" and "react-dom" are available in this playground.`)});`,
      )
      .replace(/export\s+default\s+/g, '')
      .replace(/export\s+(?=function|const|let|var|class|async\s+function)/g, '')
      .replace(/export\s*\{[^}]*\}\s*;?/g, '')
  );
}

// Pinned to React 18.3.1, not 19.x: React 19's npm package ships no `umd/`
// build at all (confirmed via unpkg's ?meta listing), so a 19.x URL here
// 404s silently -- a failed <script src> fires no catchable JS error, so
// window.React simply stays undefined and every mount throws "React is not
// defined" with nothing in the console pointing at the real cause. 18.3.1 is
// the last version with a UMD build and its createRoot API is what this file
// uses, so it's a drop-in swap.
//
// Development builds + crossorigin, on purpose:
// - A React render error is rethrown from *inside* react-dom's own script.
//   Without `crossorigin`, that script is cross-origin to this document, so
//   the browser masks every such error as a bare "Script error." with no
//   message -- the user never learns which variable was undefined. unpkg
//   serves `Access-Control-Allow-Origin: *`, which satisfies the sandbox's
//   opaque (null) origin.
// - The production build replaces React's own messages with "Minified React
//   error #130"; the development build gives the full text.
export function buildReactSandboxDocument(appJsx: string, componentsJsx: string, css: string): string {
  const userCode = JSON.stringify(stripReactModuleSyntax(`${componentsJsx}\n${appJsx}`)).replace(/<\/script/gi, '<\\/script');
  return `<!DOCTYPE html>
<html>
  <head>
    <style id="__cs_style">${css}</style>
    <script src="https://unpkg.com/react@18.3.1/umd/react.development.js" crossorigin="anonymous"></script>
    <script src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.development.js" crossorigin="anonymous"></script>
    <script src="https://unpkg.com/@babel/standalone@7.26.4/babel.min.js" crossorigin="anonymous"></script>
  </head>
  <body>
    <div id="__cs_root"></div>
    <script>${BRIDGE_SCRIPT}</script>
    <script>
      (function () {
        var source = ${userCode};
        function escapeHtml(s) {
          return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; });
        }
        // Paints a visible error into the output pane, but ONLY when nothing
        // has rendered there yet: an unrelated error later in a session's
        // life (a failed fetch inside an event handler, say) must not wipe
        // out a tree that is working.
        function showError(message) {
          var rootEl = document.getElementById('__cs_root');
          if (!rootEl || rootEl.innerHTML !== '') return;
          rootEl.innerHTML =
            '<pre style="color:#e05252;white-space:pre-wrap;padding:1rem;font-family:monospace;">' + escapeHtml(message) + '</pre>';
        }
        // React 18+ renders asynchronously, so a throw inside the user's App
        // component body happens *outside* the try/catch below and escapes to
        // the window as an error event -- leaving #__cs_root blank (React
        // unmounts the failed tree) with the message only in the Console.
        // This listener gives render errors the same visible treatment
        // transform errors get. It is registered with addEventListener on
        // purpose: BRIDGE_SCRIPT above owns the window.onerror property for
        // the console relay, and assigning that property here would clobber
        // it. (The bridge's handler returns true, which only preventDefaults
        // the event -- additional listeners like this one still run.) This
        // one deliberately does not postMessage the error itself either:
        // the bridge already relays every window error to the parent, so
        // doing it here too would double-log it in the Console.
        // "ReferenceError: count is not defined", not just "count is not
        // defined" -- the error type is half the explanation.
        function describeError(err) {
          if (!err) return 'Unknown error';
          if (typeof err !== 'object') return String(err);
          var text = (err.name ? err.name + ': ' : '') + (err.message || String(err));
          var missing = /^(\\S+) is not defined$/.exec(err.message || '');
          if (err.name === 'ReferenceError' && missing) {
            text += '\\n\\nHint: "' + missing[1] + '" is used but never declared. Check the spelling, or declare/import it' +
              ' (only React and ReactDOM are available as globals).';
          }
          return text;
        }
        window.addEventListener('error', function (event) {
          showError(event.error ? describeError(event.error) : String(event.message));
        });
        // Catches errors thrown while rendering, so the output names the
        // component chain they came from ("in <Counter> <- <App>") instead of
        // leaving a blank pane. componentStack frames look like
        // "at Counter (eval at ...)"; only the component names are kept.
        function ErrorBoundary(props) {
          React.Component.call(this, props);
          this.state = { error: null, components: '' };
        }
        ErrorBoundary.prototype = Object.create(React.Component.prototype);
        ErrorBoundary.prototype.constructor = ErrorBoundary;
        ErrorBoundary.getDerivedStateFromError = function (error) {
          return { error: error };
        };
        ErrorBoundary.prototype.componentDidCatch = function (error, info) {
          var names = [];
          var re = /(?:at|in) ([A-Z][\\w$]*)/g;
          var match;
          var stack = (info && info.componentStack) || '';
          while ((match = re.exec(stack))) {
            if (match[1] !== 'ErrorBoundary' && names.indexOf(match[1]) === -1) names.push(match[1]);
          }
          var components = names.length ? '<' + names.join('> <- <') + '>' : '';
          this.setState({ components: components });
          parent.postMessage({
            type: 'runtime-error',
            message: describeError(error) + (components ? '\\n    in ' + components : ''),
          }, '*');
        };
        ErrorBoundary.prototype.render = function () {
          if (!this.state.error) return this.props.children;
          return React.createElement(
            'pre',
            { style: { color: '#e05252', whiteSpace: 'pre-wrap', padding: '1rem', fontFamily: 'monospace' } },
            describeError(this.state.error) + (this.state.components ? '\\n\\n    in ' + this.state.components : '')
          );
        };
        // Nothing authored yet (a brand-new React room before its first Run):
        // skip the transform/construct/render entirely. Running them on blank
        // source made Babel emit an empty module and the constructed function
        // 'return App;' throw "App is not defined" -- a fabricated error in
        // the Console, painted under the Output pane's own empty state.
        if (!source.trim()) return;
        try {
          var transformed = Babel.transform(source, { presets: ['react'] }).code;
          var App = new Function(
            'React',
            'ReactDOM',
            transformed + "\\nreturn typeof App === 'undefined' ? undefined : App;"
          )(React, ReactDOM);
          if (typeof App !== 'function' && !(App && typeof App === 'object' && App.$$typeof)) {
            throw new Error(
              App === undefined
                ? 'No component named App was found. Define one, e.g. "function App() { return <h1>Hi</h1>; }" -- it is what gets rendered.'
                : 'App must be a React component (a function or class), but it is ' + typeof App + '.'
            );
          }
          ReactDOM.createRoot(document.getElementById('__cs_root')).render(
            React.createElement(ErrorBoundary, null, React.createElement(App))
          );
        } catch (err) {
          var message = describeError(err);
          showError(message);
          parent.postMessage({ type: 'runtime-error', message: message }, '*');
        }
      })();
    </script>
  </body>
</html>`;
}

// ---------------------------------------------------------------------------
// Python mode
//
// Python runs in the browser through Pyodide (CPython compiled to
// WebAssembly), loaded from jsDelivr into the same sandboxed iframe -- same
// SANDBOX_PERMISSIONS, same console bridge, still no eval in the main app.
// jsDelivr serves `Access-Control-Allow-Origin: *`, which the sandbox's
// opaque origin needs for the wasm and package downloads.
//
// Packages are explicit: the room's requirements.txt (the Packages tab) lists
// them, and micropip installs each one before main.py runs. That works for
// every package Pyodide builds (numpy, pandas, matplotlib, ...) and for
// pure-Python wheels on PyPI. Nothing is installed implicitly, so a missing
// one fails with a hint that names the Packages tab.
export const PYODIDE_VERSION = '314.0.8';
export const PYODIDE_INDEX_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

/**
 * Reads requirements.txt the forgiving way a beginner might write it: one
 * package per line, `#` comments, an optional pasted `pip install ` prefix,
 * and several names on one line separated by commas or spaces. A version
 * spec (`requests==2.32.3`, `numpy >= 2`) is kept whole. pip options
 * (`-r`, `--index-url`) can't apply in the browser, so they are skipped and
 * reported back.
 *
 * Embedded in the Python sandbox document via `.toString()`, like
 * serializeForBridge -- it must stay self-contained.
 */
export function parseRequirements(text: string): { packages: string[]; skipped: string[] } {
  const packages: string[] = [];
  const skipped: string[] = [];
  const lines = String(text || '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].replace(/(^|\s)#.*$/, '').trim();
    line = line.replace(/^(python3?\s+-m\s+)?pip3?\s+install\s+/i, '').trim();
    if (!line) continue;
    if (line.charAt(0) === '-') {
      skipped.push(line);
      continue;
    }
    const pieces = line.split(',');
    for (let j = 0; j < pieces.length; j++) {
      const piece = pieces[j].trim();
      if (!piece) continue;
      // "numpy pandas" is two packages; "numpy >= 2" is one with a version.
      const parts = /[<>=!~]/.test(piece) ? [piece.replace(/\s+/g, '')] : piece.split(/\s+/);
      for (let k = 0; k < parts.length; k++) {
        if (parts[k] && packages.indexOf(parts[k]) === -1) packages.push(parts[k]);
      }
    }
  }
  return { packages: packages, skipped: skipped };
}

/**
 * Makes a Python traceback read like one from a local `python main.py`:
 * drops the frames from Pyodide's own runner (files under /lib/), and turns a
 * missing-module error into a pointer at the Packages tab -- in place of
 * Pyodide's note about calling micropip from JavaScript, which means nothing
 * to someone who just typed `import numpy`.
 *
 * Embedded via `.toString()`; must stay self-contained.
 */
export function cleanPythonTraceback(text: string): string {
  // Import names that differ from the package you install.
  const PACKAGE_FOR_IMPORT: Record<string, string> = {
    sklearn: 'scikit-learn',
    skimage: 'scikit-image',
    PIL: 'pillow',
    yaml: 'pyyaml',
    bs4: 'beautifulsoup4',
    cv2: 'opencv-python',
    dateutil: 'python-dateutil',
  };
  const lines = String(text || '')
    .replace(/\s+$/, '')
    .split('\n');
  const kept: string[] = [];
  let skipping = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const frame = /^ {2}File "([^"]*)"/.exec(line);
    if (frame) {
      skipping = frame[1].indexOf('/lib/') === 0;
      if (!skipping) kept.push(line);
      continue;
    }
    if (/^ {4}/.test(line)) {
      if (!skipping) kept.push(line);
      continue;
    }
    skipping = false;
    const missing = /^ModuleNotFoundError: No module named '([^']+)'/.exec(line);
    if (missing) {
      const top = missing[1].split('.')[0];
      const pkg = PACKAGE_FOR_IMPORT[top] || top;
      kept.push(line);
      kept.push('');
      kept.push('Hint: add "' + pkg + '" to the Packages tab (requirements.txt) and Run again.');
      break;
    }
    kept.push(line);
  }
  // Only Pyodide's frames left under the header: show just the error itself.
  if (kept.length === 2 && kept[0].indexOf('Traceback') === 0) kept.shift();
  return kept.join('\n');
}

// Runs inside the sandboxed iframe, after BRIDGE_SCRIPT (so console.* already
// relays to the Console panel). Everything the program prints goes to two
// places: the Console (with the Python REPL) and a terminal view in the
// Output pane -- which is also what the published page and the exported HTML
// file show, since those have no Console panel.
//
// The interpreter is warm: Pyodide starts loading as soon as the document
// does (before anyone presses Run), and stays loaded across runs. A Run is a
// `{ type: 'python-run', code, requirements }` message from the parent; each
// one gets a fresh `__main__` namespace (so it behaves like `python main.py`),
// and packages are installed once and reused. While a run is in progress the
// runtime reports `{ type: 'python-state', executing: true }` while user code
// runs, so a Run then replaces the whole frame instead (a stuck loop can't be
// interrupted from here); a Run during loading/installing just queues. `quiet` runs (a replay into a freshly mounted Output pane) write only
// to the terminal, never to the Console, so nothing is shown twice there.
const PYTHON_RUNNER_SCRIPT = `
(function () {
  var parseRequirements = ${parseRequirements.toString()};
  var cleanPythonTraceback = ${cleanPythonTraceback.toString()};
  var config = window.__csPython;
  var statusEl = document.getElementById('__cs_status');
  var terminalEl = document.getElementById('__cs_terminal');
  var quiet = false;

  function setStatus(state, text) {
    statusEl.setAttribute('data-state', state);
    statusEl.textContent = text;
  }
  function toTerminal(kind, text) {
    var span = document.createElement('span');
    span.className = kind;
    span.textContent = text + '\\n';
    terminalEl.appendChild(span);
    terminalEl.hidden = false;
  }
  function out(text) { if (!quiet) console.log(text); toTerminal('out', text); }
  function err(text) { if (!quiet) console.warn(text); toTerminal('err', text); }
  function info(text) { if (!quiet) console.info(text); }
  function failure(text) {
    if (!quiet) parent.postMessage({ type: 'runtime-error', message: text }, '*');
    toTerminal('err', text);
  }
  // 'preparing' (loading Python / installing packages), 'executing' (user
  // code) or 'idle'. The parent shows Stop while not idle, and a Run during
  // 'executing' replaces the frame -- that loop may never end.
  function reportState(state) {
    parent.postMessage({ type: 'python-state', state: state, executing: state === 'executing' }, '*');
  }

  // stdout/stderr arrive as raw bytes; lines are relayed whole so print()
  // maps to one Console row. A partial line (input()'s prompt, or
  // print(..., end='')) waits for the newline, or for the end of the run.
  function lineWriter(emit) {
    var decoder = new TextDecoder();
    var pending = '';
    return {
      write: function (buffer) {
        pending += decoder.decode(buffer, { stream: true });
        var nl;
        while ((nl = pending.indexOf('\\n')) !== -1) {
          emit(pending.slice(0, nl));
          pending = pending.slice(nl + 1);
        }
        return buffer.length;
      },
      takePending: function () { var p = pending; pending = ''; return p; },
      flush: function () { if (pending) emit(this.takePending()); },
    };
  }
  var stdout = lineWriter(out);
  var stderr = lineWriter(err);

  // Called from the matplotlib backend with each figure as a base64 PNG
  // rendered at "scale" times the size; shown at 1x so it stays sharp.
  var plotCount = 0;
  window.__csPlot = function (base64, scale) {
    stdout.flush();
    stderr.flush();
    plotCount++;
    var img = document.createElement('img');
    img.className = 'plot';
    img.alt = 'Plot ' + plotCount;
    img.onload = function () { img.style.width = img.naturalWidth / (scale || 1) + 'px'; };
    img.src = 'data:image/png;base64,' + base64;
    terminalEl.appendChild(img);
    terminalEl.hidden = false;
    if (!quiet) console.info('Plot ' + plotCount + ' is in the Output tab.');
    parent.postMessage({ type: 'python-plot', quiet: quiet }, '*');
  };
  function runQuietly(code) {
    try {
      pyodide.runPython(code);
    } catch (e) {
      // Best effort: a figure that can't render shouldn't hide the program's result.
    }
  }
  var silent = { batched: function () {} };

  var pyodide = null;
  var loading = null;
  function ensurePython() {
    if (!loading) {
      loading = loadPyodide({ indexURL: config.indexURL, stdout: function () {}, stderr: function () {} }).then(function (py) {
        pyodide = py;
        // matplotlib: plt.show() draws into the Output pane (see pythonPlots.ts).
        try {
          py.FS.mkdirTree(config.plots.dir);
          py.FS.writeFile(config.plots.dir + '/' + config.plots.module + '.py', config.plots.source);
          py.runPython(config.plots.setup);
        } catch (e) {
          // Plots won't render, but everything else still works.
        }
        // Line-buffered like a terminal: by default Python holds output in an
        // 8 KB block when it isn't writing to a tty, so a program stuck in a
        // loop showed none of what it printed before (or inside) the loop.
        try {
          py.runPython('import sys\\nsys.stdout.reconfigure(line_buffering=True)\\nsys.stderr.reconfigure(line_buffering=True)');
        } catch (e) {
          // Output still arrives, just at the end of the run.
        }
        // input(): the prompt text is whatever was printed without a newline.
        py.setStdin({
          stdin: function () {
            var question = stdout.takePending();
            var answer = window.prompt(question || 'input()');
            if (answer === null) return null;
            out(question + answer);
            return answer + '\\n';
          },
        });
        return py;
      });
      // A failed load is retried on the next Run rather than cached.
      loading.catch(function () { loading = null; });
    }
    return loading;
  }

  // Python buffers a line printed without a newline; push it out to the
  // writers above so it shows before "Finished" (or the error).
  function flushAll() {
    try {
      pyodide.runPython('import sys\\nsys.stdout.flush()\\nsys.stderr.flush()');
    } catch (e) {
      // Nothing useful to do if the streams are gone.
    }
    stdout.flush();
    stderr.flush();
  }

  var installed = {};
  var micropip = null;
  async function installPackages(requirements) {
    var reqs = parseRequirements(requirements);
    reqs.skipped.forEach(function (line) {
      err('Skipped "' + line + '" in requirements.txt: pip options don\\'t apply in the browser.');
    });
    var missing = reqs.packages.filter(function (p) { return !installed[p]; });
    if (!missing.length) return true;
    setStatus('installing', 'Installing ' + missing.join(', ') + '…');
    info('Installing ' + missing.join(', ') + '…');
    // micropip prints "Loading numpy" / "Loaded numpy" to stdout; that's
    // installer chatter, not the program's output.
    pyodide.setStdout(silent);
    pyodide.setStderr(silent);
    try {
      if (!micropip) {
        await pyodide.loadPackage('micropip', { messageCallback: function () {}, errorCallback: function () {} });
        micropip = pyodide.pyimport('micropip');
      }
    } catch (e) {
      setStatus('error', 'Packages could not be installed');
      failure('The package installer could not load. Check your connection and press Run again.');
      return false;
    }
    var failed = [];
    for (var i = 0; i < missing.length; i++) {
      try {
        await micropip.install(missing[i]);
        installed[missing[i]] = true;
      } catch (e) {
        var reason = String(e && e.message ? e.message : e).trim().split('\\n').pop();
        failed.push('  ' + missing[i] + ': ' + reason);
      }
    }
    if (failed.length) {
      setStatus('error', 'Some packages could not be installed');
      failure(
        'Could not install:\\n' + failed.join('\\n') +
        '\\n\\nIn the browser you can use the packages Pyodide ships (numpy, pandas, matplotlib, scipy, ' +
        'scikit-learn, …) and pure-Python packages from PyPI. Check the spelling in the Packages tab and Run again.'
      );
      return false;
    }
    try {
      var versions = pyodide.runPython(
        'import micropip as __cs_m\\n' +
        '", ".join(f"{p.name} {p.version}" for p in __cs_m.list().values())'
      );
      var wanted = missing.map(function (p) { return p.split(/[<>=!~\\[;\\s]/)[0].toLowerCase().replace(/[_.]+/g, '-'); });
      var shown = versions.split(', ').filter(function (entry) {
        return wanted.indexOf(entry.split(' ')[0].toLowerCase().replace(/[_.]+/g, '-')) !== -1;
      });
      info('Installed ' + (shown.length ? shown.join(', ') : missing.join(', ')));
    } catch (e) {
      info('Installed ' + missing.join(', '));
    }
    return true;
  }

  // The namespace main.py last ran in; the Console evaluates there, like
  // \`python -i\`.
  var lastNamespace = null;
  var running = false;
  var queued = null;

  async function run(code, requirements, isQuiet) {
    running = true;
    quiet = Boolean(isQuiet);
    reportState('preparing');
    terminalEl.textContent = '';
    terminalEl.hidden = true;
    var started = Date.now();
    try {
      if (!pyodide) setStatus('loading', 'Loading Python…');
      try {
        await ensurePython();
      } catch (e) {
        setStatus('error', 'Python could not load');
        failure('Python could not load (' + (e && e.message ? e.message : e) + '). Check your connection and press Run again.');
        return;
      }
      if (!(await installPackages(requirements))) return;
      pyodide.setStdout(stdout);
      pyodide.setStderr(stderr);
      if (lastNamespace) lastNamespace.destroy();
      lastNamespace = pyodide.globals.get('dict')();
      lastNamespace.set('__name__', '__main__');
      plotCount = 0;
      runQuietly(config.plots.reset);
      setStatus('running', 'Running main.py…');
      reportState('executing');
      try {
        await pyodide.runPythonAsync(code, { globals: lastNamespace, filename: 'main.py' });
        runQuietly(config.plots.showRemaining);
        flushAll();
        setStatus('done', 'Finished in ' + ((Date.now() - started) / 1000).toFixed(1) + ' s');
        if (!terminalEl.hasChildNodes()) toTerminal('muted', '(no output -- use print() to show something)');
      } catch (e) {
        flushAll();
        // Figures drawn before the error still show, after the traceback.
        var traceback = cleanPythonTraceback(e && e.message ? e.message : String(e));
        setStatus('error', 'Stopped with an error');
        failure(traceback);
        runQuietly(config.plots.showRemaining);
      }
    } finally {
      running = false;
      quiet = false;
      reportState('idle');
      if (queued) {
        var next = queued;
        queued = null;
        run(next.code, next.requirements, next.quiet);
      }
    }
  }

  var replQueue = Promise.resolve();
  window.__csRepl = function (code) {
    if (!lastNamespace) {
      parent.postMessage({ type: 'runtime-error', message: 'Press Run first -- the Python console starts when main.py runs.' }, '*');
      return;
    }
    replQueue = replQueue.then(async function () {
      try {
        pyodide.globals.set('__cs_src', code);
        pyodide.globals.set('__cs_ns', lastNamespace);
        var shown = await pyodide.runPythonAsync(
          'from pyodide.code import eval_code_async as __cs_eval\\n' +
          '__cs_value = await __cs_eval(__cs_src, __cs_ns, filename="<console>")\\n' +
          'None if __cs_value is None else repr(__cs_value)'
        );
        flushAll();
        if (shown !== undefined && shown !== null) {
          parent.postMessage({ type: 'console', level: 'result', args: [shown] }, '*');
        }
      } catch (e) {
        flushAll();
        parent.postMessage({ type: 'console', level: 'error', args: [cleanPythonTraceback(e && e.message ? e.message : String(e))] }, '*');
      }
    });
  };

  window.addEventListener('message', function (event) {
    if (event.source !== parent || !event.data) return;
    // This frame replaced one whose program the user stopped.
    if (event.data.type === 'python-stopped') {
      setStatus('stopped', 'Stopped');
      console.info('Stopped main.py. Press Run to start it again.');
      // A loop that never pauses can't hand anything back until it ends, so
      // whatever it printed was lost with the frame. Say how to see it live.
      console.info('Tip: a long loop shows its output as it goes if it pauses with "await asyncio.sleep(0.1)" (time.sleep does not pause in the browser).');
      return;
    }
    if (event.data.type !== 'python-run') return;
    var request = { code: String(event.data.code || ''), requirements: String(event.data.requirements || ''), quiet: Boolean(event.data.quiet) };
    // Still loading Python or installing packages: run the latest code next.
    if (running) queued = request;
    else run(request.code, request.requirements, request.quiet);
  });

  // Start loading straight away, so the first Run doesn't wait for it.
  ensurePython().catch(function () {});
  if (config.code.trim()) run(config.code, config.requirements, false);
})();
`;

/**
 * The sandbox document for a Python room: a status line and a terminal view
 * (what the Output pane shows), plus PYTHON_RUNNER_SCRIPT. Pyodide starts
 * loading immediately. With code (published pages, Review, the browser
 * tests) it also runs it straight away; without (a room's warm runtime) it
 * waits for `python-run` messages.
 */
export function buildPythonSandboxDocument(code: string, requirements: string): string {
  const plots = {
    dir: PLOT_BACKEND_DIR,
    module: PLOT_BACKEND_MODULE,
    source: PLOT_BACKEND_SOURCE,
    setup: PLOT_SETUP,
    reset: PLOT_RESET,
    showRemaining: PLOT_SHOW_REMAINING,
  };
  const config = JSON.stringify({ code, requirements, indexURL: PYODIDE_INDEX_URL, plots }).replace(/<\/script/gi, '<\\/script');
  const loader = `<script src="${PYODIDE_INDEX_URL}pyodide.js" crossorigin="anonymous"></script>`;
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">
    <style>
      body { margin: 0; padding: 12px 16px; font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: #1f2328; background: #fff; }
      #__cs_status { font-size: 12px; opacity: 0.75; margin-bottom: 8px; }
      #__cs_status:empty { display: none; }
      #__cs_status[data-state="done"]::before { content: "✓ "; color: #2da44e; }
      #__cs_status[data-state="error"]::before { content: "✗ "; color: #e05252; }
      #__cs_status[data-state="stopped"]::before { content: "■ "; color: #e05252; }
      #__cs_terminal { margin: 0; white-space: pre-wrap; word-break: break-word; }
      #__cs_terminal .err { color: #e05252; }
      #__cs_terminal .muted { opacity: 0.6; }
      #__cs_terminal img.plot { display: block; max-width: 100%; height: auto; margin: 8px 0; }
    </style>
    ${loader}
  </head>
  <body>
    <div id="__cs_status" aria-live="polite"></div>
    <pre id="__cs_terminal" hidden></pre>
    <div id="__cs_root"></div>
    <script>${BRIDGE_SCRIPT}</script>
    <script>window.__csPython = ${config};</script>
    <script>${PYTHON_RUNNER_SCRIPT}</script>
  </body>
</html>`;
}
