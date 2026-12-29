import { describe, expect, test } from 'vitest';
import {
  buildPythonSandboxDocument,
  buildSandboxDocument,
  buildReactSandboxDocument,
  cleanPythonTraceback,
  parseRequirements,
  serializeForBridge,
  stripReactModuleSyntax,
} from './sandbox';

describe('buildSandboxDocument', () => {
  test('embeds the given html, css, and js', () => {
    const doc = buildSandboxDocument('<p>hi</p>', 'p{color:red}', 'console.log(1)');
    expect(doc).toContain('<p>hi</p>');
    expect(doc).toContain('p{color:red}');
    expect(doc).toContain('console.log(1)');
  });

  test('includes a window.onerror handler that posts a runtime-error message', () => {
    const doc = buildSandboxDocument('', '', '');
    expect(doc).toContain('window.onerror');
    expect(doc).toContain("type: 'runtime-error'");
  });

  test('wraps console methods to post console messages instead of calling the native console directly', () => {
    const doc = buildSandboxDocument('', '', '');
    expect(doc).toContain("type: 'console'");
    expect(doc).toMatch(/console\.(log|error|warn|info)\s*=/);
  });

  test('posts a result-level console message for a successful REPL eval, not a log-level one', () => {
    const doc = buildSandboxDocument('', '', '');
    expect(doc).toContain("level: 'result'");
    expect(doc).not.toMatch(/console\.log\(eval\(/);
  });

  test('wraps html and css in elements the bridge can patch live, by id', () => {
    const doc = buildSandboxDocument('<p>hi</p>', 'p{color:red}', '');
    expect(doc).toContain('<div id="__cs_root"><p>hi</p></div>');
    expect(doc).toContain('<style id="__cs_style">p{color:red}</style>');
  });

  test('bridge listens for update messages and patches the DOM in place, not via eval or reload', () => {
    const doc = buildSandboxDocument('', '', '');
    expect(doc).toContain("event.data.type === 'update'");
    expect(doc).toContain("getElementById('__cs_root')");
    expect(doc).toContain("getElementById('__cs_style')");
    expect(doc).not.toMatch(/eval\(event\.data\.html\)/);
  });

  test('bridge forwards Cmd/Ctrl+Enter to the parent, since keys pressed inside the iframe never reach the parent window', () => {
    const doc = buildSandboxDocument('', '', '');
    expect(doc).toContain("type: 'run-shortcut'");
    expect(doc).toMatch(/e\.ctrlKey \|\| e\.metaKey/);
  });

  test('bridge sanitizes console args through serializeForBridge before posting them', () => {
    const doc = buildSandboxDocument('', '', '');
    expect(doc).toContain('serializeForBridge');
  });
});

// console.log(someButton) used to throw `DataCloneError: ... could not be
// cloned` from inside the bridge's wrapped console.log, because
// postMessage's structured-clone algorithm cannot clone DOM nodes or
// functions. That throw happened before the native console.log ran, so the
// user lost both the postMessage relay *and* the native log, and the error
// surfaced as an uncaught exception in their own script. serializeForBridge
// is the fix: it walks a console argument and swaps in a clone-safe stand-in
// for anything postMessage can't carry, so logging a DOM node behaves like a
// normal console call instead of crashing the sandbox.
describe('serializeForBridge', () => {
  test('passes primitives through unchanged', () => {
    expect(serializeForBridge('hi')).toBe('hi');
    expect(serializeForBridge(42)).toBe(42);
    expect(serializeForBridge(true)).toBe(true);
    expect(serializeForBridge(null)).toBe(null);
    expect(serializeForBridge(undefined)).toBe(undefined);
  });

  test('describes a DOM element instead of trying to clone it', () => {
    const button = document.createElement('button');
    button.id = 'go';
    button.className = 'primary big';
    expect(serializeForBridge(button)).toBe('<button#go.primary.big>');
  });

  test('describes a bare element with no id or class', () => {
    const div = document.createElement('div');
    expect(serializeForBridge(div)).toBe('<div>');
  });

  test('stringifies functions instead of trying to clone them', () => {
    function greet() {}
    expect(serializeForBridge(greet)).toBe('[Function: greet]');
    expect(serializeForBridge(() => {})).toBe('[Function: anonymous]');
  });

  test('leaves Error, Date, and RegExp instances alone -- those clone fine natively', () => {
    const err = new Error('boom');
    const date = new Date(0);
    const re = /x/g;
    expect(serializeForBridge(err)).toBe(err);
    expect(serializeForBridge(date)).toBe(date);
    expect(serializeForBridge(re)).toBe(re);
  });

  test('recursively sanitizes arrays and plain objects', () => {
    const button = document.createElement('button');
    expect(serializeForBridge([1, 'a', button])).toEqual([1, 'a', '<button>']);
    expect(serializeForBridge({ el: button, n: 1 })).toEqual({ el: '<button>', n: 1 });
  });

  test('breaks circular references instead of recursing forever', () => {
    const obj: Record<string, unknown> = { a: 1 };
    obj.self = obj;
    expect(serializeForBridge(obj)).toEqual({ a: 1, self: '[Circular]' });
  });

  test('bottoms out past the depth limit instead of walking unbounded structures', () => {
    const deep = { a: { b: { c: { d: { e: 1 } } } } };
    expect(serializeForBridge(deep, [], 2)).toEqual({ a: { b: '[Object]' } });
  });
});

describe('stripReactModuleSyntax', () => {
  test('removes a bare default React import', () => {
    expect(stripReactModuleSyntax("import React from 'react';\nfunction App(){}")).toBe(
      '\nfunction App(){}',
    );
  });

  test('rewrites a default-plus-named React import into a destructure off the global', () => {
    expect(stripReactModuleSyntax("import React, { useState } from 'react';\nconst [n] = useState(0);")).toBe(
      'const { useState } = React;\nconst [n] = useState(0);',
    );
  });

  test('rewrites a named-only React import into a destructure off the global', () => {
    expect(stripReactModuleSyntax("import { useState, useEffect } from \"react\";")).toBe(
      'const { useState, useEffect } = React;',
    );
  });

  test('removes a ReactDOM import, with or without /client', () => {
    expect(stripReactModuleSyntax("import ReactDOM from 'react-dom';\nx")).toBe('\nx');
    expect(stripReactModuleSyntax("import ReactDOM from 'react-dom/client';\nx")).toBe('\nx');
  });

  test('strips "export default" from a function/const declaration, keeping the declaration', () => {
    expect(stripReactModuleSyntax('export default function App() { return null; }')).toBe(
      'function App() { return null; }',
    );
  });

  test('strips a leading "export" from function/const/class declarations', () => {
    expect(stripReactModuleSyntax('export function Shared() {}')).toBe('function Shared() {}');
    expect(stripReactModuleSyntax('export const Shared = 1;')).toBe('const Shared = 1;');
  });

  test('rewrites a namespace React import (import * as React) without shadowing the global', () => {
    expect(stripReactModuleSyntax("import * as React from 'react';\nx")).toBe('\nx');
    expect(stripReactModuleSyntax("import * as R from 'react';")).toBe('const R = React;');
  });

  test('turns aliased named imports into destructuring renames', () => {
    expect(stripReactModuleSyntax("import { useState as useS, useEffect } from 'react';")).toBe(
      'const { useState: useS, useEffect } = React;',
    );
  });

  test('handles multi-line named imports', () => {
    expect(stripReactModuleSyntax("import {\n  useState,\n  useMemo,\n} from 'react';")).toBe(
      'const {\n  useState,\n  useMemo,\n} = React;',
    );
  });

  test('maps named and namespace react-dom imports onto the ReactDOM global', () => {
    expect(stripReactModuleSyntax("import { createRoot } from 'react-dom/client';")).toBe('const { createRoot } = ReactDOM;');
    expect(stripReactModuleSyntax("import * as ReactDOM from 'react-dom/client';")).toBe('');
  });

  test('drops CSS side-effect imports (the CSS tab already applies styles)', () => {
    expect(stripReactModuleSyntax("import './styles.css';\nx")).toBe('\nx');
  });

  test('replaces an import from an unavailable package with a clear error instead of a bare SyntaxError', () => {
    const out = stripReactModuleSyntax("import _ from 'lodash';");
    expect(out).not.toMatch(/^import/);
    expect(out).toContain('throw new Error(');
    expect(out).toContain("Can't import \\\"lodash\\\"");
  });

  test('strips export lists', () => {
    expect(stripReactModuleSyntax('function App(){}\nexport { App };')).toBe('function App(){}\n');
  });

  test('leaves ordinary code with no import/export untouched', () => {
    const code = 'function App() { return React.createElement("div"); }';
    expect(stripReactModuleSyntax(code)).toBe(code);
  });
});

describe('buildReactSandboxDocument', () => {
  // Everything from `var source = ...` onwards, i.e. the generated mount
  // script only -- never the BRIDGE_SCRIPT that precedes it in the document.
  const mountScript = (doc: string) => doc.slice(doc.indexOf('var source ='));

  test('includes pinned CDN script tags for React, ReactDOM, and Babel Standalone', () => {
    const doc = buildReactSandboxDocument('function App(){return null;}', '', '');
    expect(doc).toContain('https://unpkg.com/react@18.3.1/umd/react.development.js');
    expect(doc).toContain('https://unpkg.com/react-dom@18.3.1/umd/react-dom.development.js');
    expect(doc).toContain('https://unpkg.com/@babel/standalone@7.26.4/babel.min.js');
  });

  test('loads every CDN script with crossorigin so errors thrown through them are not masked as "Script error."', () => {
    const doc = buildReactSandboxDocument('function App(){return null;}', '', '');
    const cdnTags = doc.match(/<script src="https:\/\/unpkg\.com[^>]*>/g) ?? [];
    expect(cdnTags).toHaveLength(3);
    for (const tag of cdnTags) expect(tag).toContain('crossorigin="anonymous"');
  });

  test('wraps App in an error boundary that reports the error name, message, and component', () => {
    const script = mountScript(buildReactSandboxDocument('function App(){return null;}', '', ''));
    expect(script).toContain('getDerivedStateFromError');
    expect(script).toContain('componentDidCatch');
    expect(script).toContain('React.createElement(ErrorBoundary');
  });

  test('every inline script in the generated document is syntactically valid JavaScript', () => {
    // String-matching tests cannot catch an escape that the template literal
    // silently turned into a raw newline or dropped backslash; parsing can.
    const doc = buildReactSandboxDocument("import * as React from 'react';\nfunction App(){return null;}", '', '');
    const scripts = [...doc.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(scripts.length).toBeGreaterThanOrEqual(2);
    for (const script of scripts) expect(() => new Function(script)).not.toThrow();
  });

  test('explains a missing App component instead of throwing "App is not defined"', () => {
    const script = mountScript(buildReactSandboxDocument('function Main(){return null;}', '', ''));
    expect(script).toContain("typeof App === 'undefined'");
  });

  test('inlines css into the id="__cs_style" tag', () => {
    const doc = buildReactSandboxDocument('function App(){return null;}', '', 'body{color:red}');
    expect(doc).toContain('<style id="__cs_style">body{color:red}</style>');
  });

  test('strips import/export syntax from appJsx/componentsJsx before embedding, so real-world React snippets do not throw a bare SyntaxError', () => {
    const appJsx = "import React, { useState } from 'react';\nfunction App() { const [n] = useState(0); return null; }";
    const doc = buildReactSandboxDocument(appJsx, '', '');
    const embedded = mountScript(doc);
    expect(embedded).not.toContain('import React');
    expect(embedded).toContain('const { useState } = React;');
  });

  test('concatenates componentsJsx before appJsx in the transform source', () => {
    const doc = buildReactSandboxDocument('const a = Shared;', 'const Shared = 1;', '');
    // Both must appear, componentsJsx first, inside whatever script carries the source to Babel.transform.
    expect(doc.indexOf('const Shared = 1;')).toBeLessThan(doc.indexOf('const a = Shared;'));
  });

  test('includes the existing BRIDGE_SCRIPT for console/REPL relay', () => {
    const doc = buildReactSandboxDocument('function App(){return null;}', '', '');
    expect(doc).toContain('console.log = wrap');
  });

  test('the catch block always wires both the visible #__cs_root error display and the runtime-error postMessage relay', () => {
    const doc = buildReactSandboxDocument('function App(){return null;}', '', '');
    // Slice off the mount script first: BRIDGE_SCRIPT has a `} catch (err) {`
    // of its own (the REPL handler), so searching the whole document for one
    // lands in the wrong script.
    const script = mountScript(doc);
    const catchBlock = script.slice(script.indexOf('} catch (err) {'));
    // The visible display now goes through the shared showError() helper
    // (declared above the try, so it is outside this slice) because the
    // window 'error' listener below needs the exact same painting logic.
    expect(catchBlock).toContain('showError(message)');
    expect(catchBlock).toContain("type: 'runtime-error'");
    // ...and showError is what actually writes into #__cs_root.
    const showError = script.slice(script.indexOf('function showError('), script.indexOf('} catch (err) {'));
    expect(showError).toContain("getElementById('__cs_root')");
  });

  // jsdom cannot execute this document (no React/Babel CDN, and the script is
  // only ever parsed inside a real sandboxed iframe), so -- exactly like the
  // catch-block test above -- these assert the generated *source* wires the
  // behaviour, not the end-to-end runtime effect.
  test('skips the transform/construct/render entirely when the user source is blank', () => {
    const script = mountScript(buildReactSandboxDocument('', '', ''));
    const guardIndex = script.indexOf('if (!source.trim()) return;');
    const transformIndex = script.indexOf('Babel.transform(');
    // A blank, never-Run React room must not reach Babel.transform or the
    // `return App;` construct -- that pair fabricated "App is not defined".
    expect(guardIndex).toBeGreaterThan(-1);
    expect(transformIndex).toBeGreaterThan(-1);
    expect(guardIndex).toBeLessThan(transformIndex);
    expect(script.indexOf('createRoot')).toBeGreaterThan(guardIndex);
  });

  test('treats whitespace-only user source as blank too', () => {
    const doc = buildReactSandboxDocument('   \n  ', '\t', '');
    // The guard is `source.trim()`, so the serialized source being non-empty
    // whitespace still short-circuits before Babel.transform.
    expect(doc).toContain('if (!source.trim()) return;');
  });

  test('also paints render-time errors into an empty #__cs_root via a window error listener', () => {
    const doc = buildReactSandboxDocument('function App(){throw new Error("boom");}', '', '');
    const script = mountScript(doc);
    // React 18+ renders asynchronously, so this throw escapes the try/catch.
    const listenerIndex = script.indexOf("window.addEventListener('error'");
    expect(listenerIndex).toBeGreaterThan(-1);
    const listener = script.slice(listenerIndex, script.indexOf('if (!source.trim())'));
    expect(listener).toContain('showError(');
    // It must chain onto BRIDGE_SCRIPT's relay rather than replace it, so the
    // mount script must never assign to the onerror property itself.
    expect(script).not.toContain('onerror =');
    expect(doc).toContain('window.onerror = function (message)'); // still the bridge's
    // ...and the paint is guarded on #__cs_root being empty, so an unrelated
    // later error cannot blank out a working render.
    const showError = script.slice(script.indexOf('function showError('), listenerIndex);
    expect(showError).toContain("rootEl.innerHTML !== ''");
  });

  test('escapes </script> in user code so it cannot prematurely close the user-code script block', () => {
    // If user code contains "</script>", the HTML parser would close the script tag early
    // unless we escape the forward slash, breaking the entire sandboxed document.
    const appWithScript = 'function App(){return "text with </script> inside";}';
    const doc = buildReactSandboxDocument(appWithScript, '', '');

    // The most important check: the document must contain the escaped form <\/script
    // inside the Babel.transform call to prevent premature script tag closure
    expect(doc).toContain('<\\/script>');

    // Verify the bridge script closing tags still exist (the document structure is intact)
    expect(doc).toContain('</script>');

    // Extract the `var source = <json literal>;` assignment that feeds
    // Babel.transform and verify the user code is properly escaped there.
    const sourceIndex = doc.indexOf('var source =');
    expect(sourceIndex).toBeGreaterThan(0);
    const sourceAssignment = doc.substring(sourceIndex, doc.indexOf('\n', sourceIndex));
    expect(sourceAssignment).toContain('<\\/script>');
    expect(sourceAssignment).not.toContain('</script>');
  });
});

describe('parseRequirements', () => {
  test('one package per line, comments and blank lines ignored', () => {
    expect(parseRequirements('# packages\nnumpy\n\npandas  # data frames\n')).toEqual({
      packages: ['numpy', 'pandas'],
      skipped: [],
    });
  });

  test('keeps version specs whole, even with spaces', () => {
    expect(parseRequirements('requests==2.32.3\nnumpy >= 2').packages).toEqual(['requests==2.32.3', 'numpy>=2']);
  });

  test('forgives a pasted pip install and comma/space separated names', () => {
    expect(parseRequirements('pip install numpy pandas\nrich, tabulate').packages).toEqual([
      'numpy',
      'pandas',
      'rich',
      'tabulate',
    ]);
  });

  test('skips pip options and duplicates', () => {
    expect(parseRequirements('-r other.txt\nnumpy\nnumpy')).toEqual({ packages: ['numpy'], skipped: ['-r other.txt'] });
  });
});

describe('cleanPythonTraceback', () => {
  test("drops Pyodide's own frames and keeps the user's", () => {
    const raw = [
      'Traceback (most recent call last):',
      '  File "/lib/python314.zip/_pyodide/_base.py", line 597, in eval_code_async',
      '    await CodeRunner(',
      '  File "main.py", line 4, in <module>',
      '    divide(1, 0)',
      'ZeroDivisionError: division by zero',
    ].join('\n');
    expect(cleanPythonTraceback(raw)).toBe(
      ['Traceback (most recent call last):', '  File "main.py", line 4, in <module>', '    divide(1, 0)', 'ZeroDivisionError: division by zero'].join(
        '\n',
      ),
    );
  });

  test('a missing module points at the Packages tab, with the install name', () => {
    const raw = [
      'Traceback (most recent call last):',
      '  File "main.py", line 1, in <module>',
      '    from sklearn import svm',
      "ModuleNotFoundError: No module named 'sklearn'",
      "The module 'scikit-learn' is included in the Pyodide distribution, but it is not installed.",
      'You can install it by calling:',
    ].join('\n');
    const cleaned = cleanPythonTraceback(raw);
    expect(cleaned).toContain('Hint: add "scikit-learn" to the Packages tab');
    expect(cleaned).not.toContain('Pyodide distribution');
  });
});

describe('buildPythonSandboxDocument', () => {
  test('starts loading Python even without code, so the first Run is fast', () => {
    const doc = buildPythonSandboxDocument('', 'numpy');
    expect(doc).toContain('pyodide.mjs');
    expect(doc).toContain('startWorker();');
    expect(doc).toContain('"code":""');
  });

  test('embeds code safely, even with a closing script tag in a string', () => {
    const doc = buildPythonSandboxDocument('print("</script><b>x</b>")', '');
    expect(doc).not.toContain('print("</script>');
  });
});
