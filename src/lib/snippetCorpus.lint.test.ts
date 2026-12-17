// The typo checker must never squiggle ordinary, valid code. Every snippet in
// the shared corpus (also run in a real browser by e2e/sandbox.spec.ts) has
// to lint clean, linted exactly the way EditorPane lints it.
import { lintJs, topLevelNames } from './jsLinter';
import { JS_SNIPPETS, REACT_SNIPPETS } from '../test/snippetCorpus';

describe('corpus snippets lint clean', () => {
  for (const snippet of JS_SNIPPETS.filter((s) => !s.skipLint)) {
    test(`JS: ${snippet.name}`, async () => {
      expect(await lintJs(snippet.js ?? '', { jsx: false })).toEqual([]);
    });
  }
  for (const snippet of REACT_SNIPPETS.filter((s) => !s.skipLint)) {
    test(`React: ${snippet.name}`, async () => {
      const app = snippet.appJsx ?? '';
      const components = snippet.componentsJsx ?? '';
      expect(await lintJs(app, { jsx: true, extraGlobals: topLevelNames(components) })).toEqual([]);
      expect(await lintJs(components, { jsx: true, extraGlobals: topLevelNames(app) })).toEqual([]);
    });
  }
});
