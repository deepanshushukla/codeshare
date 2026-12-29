import { tokenizeJs, tokenizePython } from './highlightJs';

it('tags keywords, strings, and call-position identifiers, leaving plain text untagged', () => {
  const tokens = tokenizeJs("function greet(name) {\n  console.log(`Hi`);\n}");
  expect(tokens).toEqual(expect.arrayContaining([
    { text: 'function', tag: 'key' },
    { text: 'greet', tag: 'fn' },
    { text: '`Hi`', tag: 'str' },
  ]));
  expect(tokens.some((t) => t.text === '(' && !t.tag)).toBe(true);
});

it('tags line comments', () => {
  expect(tokenizeJs('// hi\nx')).toEqual(expect.arrayContaining([{ text: '// hi', tag: 'com' }]));
});

describe('tokenizePython', () => {
  test('tags keywords, f-strings, comments, numbers and calls', () => {
    const tokens = tokenizePython('# hi\ndef greet(name):\n    print(f"Hello, {name}!")\ngreet(42)');
    const tagged = tokens.filter((t) => t.tag).map((t) => [t.tag, t.text]);
    expect(tagged).toEqual([
      ['com', '# hi'],
      ['key', 'def'],
      ['fn', 'greet'],
      ['fn', 'print'],
      ['str', 'f"Hello, {name}!"'],
      ['fn', 'greet'],
      ['num', '42'],
    ]);
    expect(tokens.map((t) => t.text).join('')).toBe('# hi\ndef greet(name):\n    print(f"Hello, {name}!")\ngreet(42)');
  });
});
