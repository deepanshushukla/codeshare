import { lintJs, topLevelNames } from './jsLinter';

test('flags a misspelled global', async () => {
  const issues = await lintJs('consol.log("hi");', { jsx: false });
  expect(issues).toEqual([expect.objectContaining({ message: "'consol' is not defined.", line: 1, column: 1 })]);
});

test('accepts browser globals and declared names', async () => {
  const code = 'const user = { name: "Alex" };\nconsole.log(user.name);\ndocument.body; setTimeout(() => {}, 0);';
  expect(await lintJs(code, { jsx: false })).toEqual([]);
});

test('reports syntax errors', async () => {
  const issues = await lintJs('const a = ;', { jsx: false });
  expect(issues[0].message).toMatch(/^Syntax error:/);
});

test('JSX: React is global, imports are allowed, misspelled hooks and components are flagged', async () => {
  const code = [
    "import { useState } from 'react';",
    'export default function App() {',
    '  const [count, setCount] = useState(0);',
    '  return <Buton onClick={() => setCuont(count + 1)} />;',
    '}',
  ].join('\n');
  const messages = (await lintJs(code, { jsx: true })).map((i) => i.message);
  expect(messages).toEqual(["'Buton' is not defined.", "'setCuont' is not defined."]);
});

test('JSX: names declared in the other tab are not flagged', async () => {
  const issues = await lintJs('function App() { return <Button />; }', { jsx: true, extraGlobals: ['Button'] });
  expect(issues).toEqual([]);
});

test('topLevelNames finds top-level declarations', () => {
  const src = 'export function Button() {}\nconst useThing = () => {};\nclass Store {}\nconst { a, b: c, ...rest } = obj;\n  const nested = 1;';
  expect(topLevelNames(src).sort()).toEqual(['Button', 'Store', 'a', 'c', 'rest', 'useThing']);
});
