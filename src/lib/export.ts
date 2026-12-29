import JSZip from 'jszip';
import { PLOT_BACKEND_DIR, PLOT_BACKEND_MODULE, PLOT_BACKEND_SOURCE, PLOT_SETUP, PLOT_SHOW_REMAINING } from './pythonPlots';

export type ExportContent = { html: string; css: string; js: string };

export type ReactExportContent = { appJsx: string; componentsJsx: string; reactCss: string };

export function buildHtmlFile({ html, css, js }: ExportContent): string {
  return `<!DOCTYPE html>
<html>
  <head><style>${css}</style></head>
  <body>
    ${html}
    <script>${js}</script>
  </body>
</html>`;
}

export async function buildZipBlob({ html, css, js }: ExportContent): Promise<Blob> {
  const zip = new JSZip();
  zip.file(
    'index.html',
    `<!DOCTYPE html><html><head><link href="./css/index.css" rel="stylesheet"></head><body>${html}<script src="./js/index.js"></script></body></html>`,
  );
  zip.file('css/index.css', css, { createFolders: false });
  zip.file('js/index.js', js, { createFolders: false });
  return zip.generateAsync({ type: 'blob' });
}

// Same inline Babel-transform-and-mount technique as buildReactSandboxDocument
// in sandbox.ts (Task 4), reimplemented independently here -- export.ts has no
// dependency on sandbox.ts and this file produces a different artifact (a
// downloadable document, not a live sandboxed iframe), so there's no shared
// error-display wrapper: an uncaught exception just surfaces in the browser
// console when the exported file is opened, which is acceptable here.
//
// The componentsJsx+appJsx source is JSON.stringify'd so it can be embedded
// as a JS string literal inside a <script> tag below. JSON.stringify does NOT
// escape a literal `</script` substring inside the string, and the HTML
// parser doesn't care that it's inside a quoted JS string -- it will still
// treat `</script` as closing the tag early, truncating the document. The
// `.replace(...)` guards against that the same way buildReactSandboxDocument
// does.
// Pinned to React 18.3.1, not 19.x -- see the matching comment in
// src/lib/sandbox.ts: React 19's npm package ships no `umd/` build, so a
// 19.x URL here 404s silently and the exported file never renders.
//
// stripReactModuleSyntax is the same rewrite as sandbox.ts's function of the
// same name (duplicated, not imported, per this file's independence from
// sandbox.ts noted above): real React snippets open with `import React from
// 'react'` or `export default function App()`, which are invalid syntax
// inside the `new Function(...)` body below -- there's no bundler here, only
// the React/ReactDOM UMD globals the CDN scripts attach to `window`.
function stripReactModuleSyntax(source: string): string {
  return source
    .replace(/import\s+React\s*,\s*\{([^}]*)\}\s*from\s*['"]react['"]\s*;?/g, 'const {$1} = React;')
    .replace(/import\s+React\s*from\s*['"]react['"]\s*;?/g, '')
    .replace(/import\s*\{([^}]*)\}\s*from\s*['"]react['"]\s*;?/g, 'const {$1} = React;')
    .replace(/import\s+ReactDOM\s*from\s*['"]react-dom(?:\/client)?['"]\s*;?/g, '')
    .replace(/export\s+default\s+/g, '')
    .replace(/export\s+(?=function|const|let|var|class)/g, '');
}

function reactMountScript(appJsx: string, componentsJsx: string): string {
  const userCode = JSON.stringify(stripReactModuleSyntax(`${componentsJsx}\n${appJsx}`)).replace(/<\/script/gi, '<\\/script');
  return `
    <script src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script>
    <script src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></script>
    <script src="https://unpkg.com/@babel/standalone@7.26.4/babel.min.js"></script>
    <script>
      (function () {
        var transformed = Babel.transform(${userCode}, { presets: ['react'] }).code;
        var App = new Function('React', 'ReactDOM', transformed + '\\nreturn App;')(React, ReactDOM);
        ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App));
      })();
    </script>`;
}

export function buildReactHtmlFile({ appJsx, componentsJsx, reactCss }: ReactExportContent): string {
  return `<!DOCTYPE html>
<html>
  <head><style>${reactCss}</style></head>
  <body>
    <div id="root"></div>
    ${reactMountScript(appJsx, componentsJsx)}
  </body>
</html>`;
}

export async function buildReactZipBlob({ appJsx, componentsJsx, reactCss }: ReactExportContent): Promise<Blob> {
  const zip = new JSZip();
  zip.file(
    'index.html',
    `<!DOCTYPE html>
<html>
  <head><link href="./styles.css" rel="stylesheet"></head>
  <body>
    <div id="root"></div>
    ${reactMountScript(appJsx, componentsJsx)}
  </body>
</html>`,
  );
  zip.file('App.jsx', appJsx, { createFolders: false });
  zip.file('Components.jsx', componentsJsx, { createFolders: false });
  zip.file('styles.css', reactCss, { createFolders: false });
  return zip.generateAsync({ type: 'blob' });
}

export type PythonExportContent = { pythonCode: string; pythonPackages: string };

// Pinned like the React CDN scripts above; keep in step with PYODIDE_VERSION
// in sandbox.ts (this file deliberately doesn't import from there).
const PYODIDE_INDEX_URL = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';

/**
 * A standalone page that installs the room's packages and runs main.py with
 * Pyodide, printing into the page. Opened from disk it needs an internet
 * connection (Pyodide and packages come from jsDelivr/PyPI).
 */
export function buildPythonHtmlFile({ pythonCode, pythonPackages }: PythonExportContent): string {
  const config = JSON.stringify({
    code: pythonCode,
    requirements: pythonPackages,
    plots: { dir: PLOT_BACKEND_DIR, module: PLOT_BACKEND_MODULE, source: PLOT_BACKEND_SOURCE, setup: PLOT_SETUP, showRemaining: PLOT_SHOW_REMAINING },
  }).replace(/<\/script/gi, '<\\/script');
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">
    <title>main.py</title>
    <style>body { font: 14px/1.5 ui-monospace, Menlo, Consolas, monospace; padding: 1rem; } .err { color: #c62828; } img { display: block; max-width: 100%; margin: 8px 0; }</style>
    <script src="${PYODIDE_INDEX_URL}pyodide.js"></script>
  </head>
  <body>
    <pre id="out">Loading Python…\n</pre>
    <script>
      (async function () {
        var config = ${config};
        var out = document.getElementById('out');
        function write(text, cls) {
          var span = document.createElement('span');
          if (cls) span.className = cls;
          span.textContent = text + '\\n';
          out.appendChild(span);
        }
        try {
          var pyodide = await loadPyodide({ indexURL: '${PYODIDE_INDEX_URL}' });
          // matplotlib: plt.show() draws into the page (see pythonPlots.ts).
          window.__csPlot = function (base64, scale) {
            var img = document.createElement('img');
            img.onload = function () { img.style.width = img.naturalWidth / (scale || 1) + 'px'; };
            img.src = 'data:image/png;base64,' + base64;
            out.appendChild(img);
          };
          pyodide.FS.mkdirTree(config.plots.dir);
          pyodide.FS.writeFile(config.plots.dir + '/' + config.plots.module + '.py', config.plots.source);
          pyodide.runPython(config.plots.setup);
          var packages = config.requirements
            .split('\\n')
            .map(function (l) { return l.replace(/(^|\\s)#.*$/, '').trim(); })
            .filter(function (l) { return l && l.charAt(0) !== '-'; });
          if (packages.length) {
            await pyodide.loadPackage('micropip');
            var micropip = pyodide.pyimport('micropip');
            for (var i = 0; i < packages.length; i++) await micropip.install(packages[i]);
          }
          out.textContent = '';
          pyodide.setStdout({ batched: function (t) { write(t); } });
          pyodide.setStderr({ batched: function (t) { write(t, 'err'); } });
          await pyodide.runPythonAsync(config.code, { filename: 'main.py' });
          pyodide.runPython(config.plots.showRemaining);
        } catch (e) {
          write(String(e && e.message ? e.message : e), 'err');
        }
      })();
    </script>
  </body>
</html>`;
}

export async function buildPythonZipBlob({ pythonCode, pythonPackages }: PythonExportContent): Promise<Blob> {
  const zip = new JSZip();
  zip.file('main.py', pythonCode, { createFolders: false });
  zip.file('requirements.txt', pythonPackages, { createFolders: false });
  zip.file(
    'README.md',
    '# CodeShare Python room\n\nRun it locally:\n\n```\npip install -r requirements.txt\npython main.py\n```\n\nOr open index.html in a browser (needs an internet connection).\n',
    { createFolders: false },
  );
  zip.file('index.html', buildPythonHtmlFile({ pythonCode, pythonPackages }), { createFolders: false });
  return zip.generateAsync({ type: 'blob' });
}
