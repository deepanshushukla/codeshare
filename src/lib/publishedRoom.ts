import type { PublishedRoom } from './publish';
import { buildPythonSandboxDocument, buildReactSandboxDocument, buildSandboxDocument } from './sandbox';

/** The sandbox document a published room runs in (/p/:id and /review). */
export function publishedSandboxDocument(room: PublishedRoom): string {
  if (room.sessionType === 'python') return buildPythonSandboxDocument(room.pythonCode, room.pythonPackages);
  if (room.sessionType === 'react') return buildReactSandboxDocument(room.appJsx, room.componentsJsx, room.reactCss);
  return buildSandboxDocument(room.html, room.css, room.js);
}

/** The room's non-empty source files, for "View code". */
export function publishedSourceFiles(room: PublishedRoom): Array<{ name: string; code: string }> {
  const files =
    room.sessionType === 'python'
      ? [
          { name: 'main.py', code: room.pythonCode },
          { name: 'requirements.txt', code: room.pythonPackages },
        ]
      : room.sessionType === 'react'
        ? [
            { name: 'App.jsx', code: room.appJsx },
            { name: 'components.jsx', code: room.componentsJsx },
            { name: 'styles.css', code: room.reactCss },
          ]
        : [
            { name: 'index.html', code: room.html },
            { name: 'style.css', code: room.css },
            { name: 'script.js', code: room.js },
          ];
  return files.filter((file) => file.code.trim());
}

/** The room's code as save_session/createRoom field names (for Remix). */
export function publishedCodeFields(room: PublishedRoom): Record<string, string> {
  if (room.sessionType === 'python') return { python_code: room.pythonCode, python_packages: room.pythonPackages };
  if (room.sessionType === 'react') {
    return { app_jsx: room.appJsx, components_jsx: room.componentsJsx, react_css: room.reactCss };
  }
  return { html: room.html, css: room.css, js: room.js };
}

export const SESSION_TYPE_LABEL = { web: 'HTML · CSS · JS', react: 'React app', python: 'Python' } as const;
