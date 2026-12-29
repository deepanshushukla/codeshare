// Everyday snippets people paste into a CodeShare room, each paired with the
// exact Console output (as ConsolePanel displays it) they should produce.
//
// Why this exists: two bugs shipped because nothing ever ran user code in a
// real browser -- jsdom doesn't execute srcdoc iframes or enforce sandbox
// flags. `const f = obj.getName; f()` printed a blank row instead of
// `undefined`, and React onSubmit never fired because the sandbox lacked
// allow-forms. Every unit test was green for both.
//
// This corpus is checked two ways:
//   - e2e/sandbox.spec.ts runs each snippet in real Chrome, inside the same
//     sandbox document and SANDBOX_PERMISSIONS the app uses, and asserts the
//     Console output, rendered text, and that no unexpected error occurred.
//   - src/lib/snippetCorpus.lint.test.ts asserts each snippet lints clean, so
//     the typo checker never squiggles valid, ordinary code.
//
// When a user reports "X doesn't work in the playground", add the snippet
// here FIRST, watch it fail, then fix.

export type SnippetAction =
  | { click: string }
  | { fill: string; value: string };

export type Snippet = {
  name: string;
  html?: string;
  js?: string;
  appJsx?: string;
  componentsJsx?: string;
  // Python mode: main.py and the Packages tab (requirements.txt).
  python?: string;
  requirements?: string;
  // Performed inside the Output frame, in order, after the code has run.
  actions?: SnippetAction[];
  // Answer typed into any prompt() (confirm() is accepted, alert() dismissed).
  promptAnswer?: string;
  // Console rows, in order, each formatted exactly as the Console panel shows it.
  logs: string[];
  // Console rows from console.warn, if any are expected.
  warnings?: string[];
  // Substrings of runtime errors this snippet is supposed to raise. Any
  // other runtime error fails the test.
  errors?: string[];
  // selector -> exact text the Output pane must show.
  text?: Record<string, string>;
  // Python: how many plots (matplotlib figures) the Output pane must show.
  plots?: number;
  // Valid code the typo checker can't know about (e.g. deliberate error demos).
  skipLint?: boolean;
};

export const JS_SNIPPETS: Snippet[] = [
  {
    name: 'detached method loses `this` (classic interview question)',
    js: `const user = {
  name: "Alex",
  getName() {
    return this.name;
  }
};
const getName = user.getName;
console.log(getName());`,
    logs: ['undefined'],
  },
  {
    name: 'bound, called and arrow-wrapped methods keep `this`',
    js: `const user = { name: "Alex", getName() { return this.name; } };
console.log(user.getName.bind(user)());
console.log(user.getName.call(user));
const wrapped = () => user.getName();
console.log(wrapped());`,
    logs: ['Alex', 'Alex', 'Alex'],
  },
  {
    name: 'var hoisting',
    js: `console.log(x);
var x = 5;
console.log(x);`,
    logs: ['undefined', '5'],
  },
  {
    name: 'let temporal dead zone throws a ReferenceError',
    js: `console.log("before");
console.log(y);
let y = 1;`,
    logs: ['before'],
    errors: ["Cannot access 'y' before initialization"],
  },
  {
    name: 'var vs let in a loop with setTimeout',
    js: `for (var i = 0; i < 3; i++) setTimeout(() => console.log("var", i));
for (let j = 0; j < 3; j++) setTimeout(() => console.log("let", j));`,
    logs: ['var 3', 'var 3', 'var 3', 'let 0', 'let 1', 'let 2'],
  },
  {
    name: 'event loop ordering: sync, microtask, macrotask',
    js: `setTimeout(() => console.log("timeout"));
Promise.resolve().then(() => console.log("promise"));
queueMicrotask(() => console.log("microtask"));
console.log("sync");`,
    logs: ['sync', 'promise', 'microtask', 'timeout'],
  },
  {
    name: 'async/await',
    js: `const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function main() {
  console.log("start");
  await wait(10);
  console.log("done");
}
main();`,
    logs: ['start', 'done'],
  },
  {
    name: 'value formatting',
    js: `console.log(undefined, null, 0, true, NaN, Infinity, -0);
console.log([1, 2, 3], { a: 1, s: "x" });
console.log({ missing: undefined, big: 10n, n: NaN, list: [undefined] });
console.log(typeof null, typeof undefined, typeof function () {});
console.log(function greet() {}, Symbol("id"));`,
    logs: [
      'undefined null 0 true NaN Infinity -0',
      '[1,2,3] {"a":1,"s":"x"}',
      '{"missing":undefined,"big":10n,"n":NaN,"list":[undefined]}',
      'object undefined function',
      '[Function: greet] Symbol(id)',
    ],
  },
  {
    name: 'closures and counters',
    js: `function makeCounter() {
  let count = 0;
  return () => ++count;
}
const next = makeCounter();
next(); next();
console.log(next());`,
    logs: ['3'],
  },
  {
    name: 'modern syntax: classes, private fields, optional chaining, nullish',
    js: `class Account {
  #balance = 0;
  deposit(n) { this.#balance += n; return this; }
  get balance() { return this.#balance; }
}
console.log(new Account().deposit(5).deposit(7).balance);
const cfg = { a: { b: null } };
console.log(cfg.a?.b?.c ?? "fallback");`,
    logs: ['12', 'fallback'],
  },
  {
    name: 'undeclared variable is reported with its name',
    js: `console.log(notDeclared);`,
    logs: [],
    errors: ['notDeclared is not defined'],
    skipLint: true,
  },
  {
    name: 'DOM: click listener on HTML-tab markup',
    html: `<button id="btn">Click</button><p id="out"></p>`,
    js: `document.getElementById("btn").addEventListener("click", () => {
  document.getElementById("out").textContent = "clicked";
  console.log("clicked");
});`,
    actions: [{ click: '#btn' }],
    logs: ['clicked'],
    text: { '#out': 'clicked' },
  },
  {
    name: 'form submit with preventDefault reads FormData',
    html: `<form id="f"><input name="email" /><button>Send</button></form>`,
    js: `document.getElementById("f").addEventListener("submit", (e) => {
  e.preventDefault();
  console.log("submitted", new FormData(e.target).get("email"));
});`,
    actions: [{ fill: 'input[name=email]', value: 'a@b.co' }, { click: 'button' }],
    logs: ['submitted a@b.co'],
  },
  {
    name: 'form submit WITHOUT preventDefault keeps the Output alive and warns',
    html: `<form><button id="go">Go</button></form><button id="after">After</button>`,
    js: `document.querySelector("form").addEventListener("submit", () => console.log("submit fired"));
document.getElementById("after").addEventListener("click", () => console.log("still alive"));`,
    actions: [{ click: '#go' }, { click: '#after' }],
    logs: ['submit fired', 'still alive'],
    warnings: ['Form submitted without event.preventDefault()'],
  },
  {
    name: 'alert / confirm / prompt',
    js: `alert("hi");
console.log(confirm("ok?"));
console.log("name:", prompt("Your name?"));`,
    promptAnswer: 'Sam',
    logs: ['true', 'name: Sam'],
  },
  {
    name: 'localStorage and sessionStorage (to-do apps, theme toggles)',
    js: `localStorage.setItem("todos", JSON.stringify(["milk"]));
console.log(JSON.parse(localStorage.getItem("todos"))[0]);
sessionStorage.setItem("k", "v");
console.log(sessionStorage.getItem("k"), localStorage.getItem("missing"));
localStorage.clear();
console.log(localStorage.length);`,
    logs: ['milk', 'v null', '0'],
  },
];

export const REACT_SNIPPETS: Snippet[] = [
  {
    name: 'useState counter',
    appJsx: `function App() {
  const [count, setCount] = React.useState(0);
  return <button id="inc" onClick={() => setCount(count + 1)}>Count: {count}</button>;
}`,
    actions: [{ click: '#inc' }, { click: '#inc' }],
    logs: [],
    text: { '#inc': 'Count: 2' },
  },
  {
    name: 'imports + export default, like a real project file',
    appJsx: `import React, { useState, useEffect } from 'react';
import './styles.css';

export default function App() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    console.log("mounted");
    setReady(true);
  }, []);
  return <p id="status">{ready ? "ready" : "loading"}</p>;
}`,
    logs: ['mounted'],
    text: { '#status': 'ready' },
  },
  {
    name: 'controlled form with onSubmit',
    appJsx: `function App() {
  const [name, setName] = React.useState("");
  const [sent, setSent] = React.useState("");
  function handleSubmit(e) {
    e.preventDefault();
    console.log("submit", name);
    setSent(name);
  }
  return (
    <form onSubmit={handleSubmit}>
      <input value={name} onChange={(e) => setName(e.target.value)} />
      <button type="submit">Save</button>
      <p id="sent">{sent}</p>
    </form>
  );
}`,
    actions: [{ fill: 'input', value: 'Alex' }, { click: 'button' }],
    logs: ['submit Alex'],
    text: { '#sent': 'Alex' },
  },
  {
    name: 'components from the Components tab',
    componentsJsx: `export function Greeting({ name }) {
  return <h1 id="greet">Hello, {name}</h1>;
}
export const shout = (s) => s.toUpperCase();`,
    appJsx: `function App() {
  return <Greeting name={shout("sam")} />;
}`,
    logs: [],
    text: { '#greet': 'Hello, SAM' },
  },
  {
    name: 'list rendering and useRef',
    appJsx: `const { useRef, useState } = React;
function App() {
  const [items, setItems] = useState(["a"]);
  const inputRef = useRef(null);
  return (
    <div>
      <input ref={inputRef} />
      <button id="add" onClick={() => { setItems([...items, inputRef.current.value]); }}>Add</button>
      <ul id="list">{items.map((item) => <li key={item}>{item}</li>)}</ul>
    </div>
  );
}`,
    actions: [{ fill: 'input', value: 'b' }, { click: '#add' }],
    logs: [],
    text: { '#list': 'ab' },
  },
  {
    name: 'state persisted to localStorage',
    appJsx: `function App() {
  const [theme, setTheme] = React.useState(() => localStorage.getItem("theme") || "light");
  React.useEffect(() => { localStorage.setItem("theme", theme); }, [theme]);
  return <button id="t" onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme}</button>;
}`,
    actions: [{ click: '#t' }],
    logs: [],
    text: { '#t': 'dark' },
  },
  {
    name: 'render error names the component',
    appJsx: `function Broken() {
  return <p>{user.name}</p>;
}
function App() {
  return <Broken />;
}`,
    logs: [],
    errors: ['user is not defined'],
    skipLint: true,
  },
];

// Python rooms (Pyodide). print() rows arrive as Console logs and stderr as
// warnings; tracebacks are runtime errors. These download Python (and any
// packages) from jsDelivr/PyPI, so they are slower than the JS ones.
export const PYTHON_SNIPPETS: Snippet[] = [
  {
    name: 'print, f-strings and a loop',
    python: `name = "CodeShare"
print(f"Hello from {name}!")
for i in range(1, 4):
    print(i, "squared is", i * i)`,
    logs: ['Hello from CodeShare!', '1 squared is 1', '2 squared is 4', '3 squared is 9'],
  },
  {
    name: 'printing lists, dicts and None',
    python: `print([1, 2, 3], {"a": 1}, None, True)
print(*["x", "y"], sep="-")`,
    logs: ["[1, 2, 3] {'a': 1} None True", 'x-y'],
  },
  {
    name: "print(..., end='') joins lines like a terminal",
    python: `print("a", end="")
print("b")
print("tail", end="")`,
    logs: ['ab', 'tail'],
  },
  {
    name: 'stderr shows as a warning',
    python: `import sys
print("oops", file=sys.stderr)`,
    logs: [],
    warnings: ['oops'],
  },
  {
    name: 'traceback points at main.py, not Pyodide internals',
    python: `def divide(a, b):
    return a / b

divide(1, 0)`,
    logs: [],
    errors: ['ZeroDivisionError: division by zero', 'File "main.py", line 4'],
  },
  {
    name: 'input() asks with prompt() and echoes the answer',
    python: `name = input("Your name: ")
print(f"Hi, {name}!")`,
    promptAnswer: 'Ada',
    logs: ['Your name: Ada', 'Hi, Ada!'],
  },
  {
    name: 'top-level await and asyncio',
    python: `import asyncio

async def greet():
    await asyncio.sleep(0.01)
    return "done"

print(await greet())`,
    logs: ['done'],
  },
  {
    name: 'import without listing the package hints at the Packages tab',
    python: `import numpy as np
print(np.arange(3))`,
    logs: [],
    errors: ["ModuleNotFoundError: No module named 'numpy'", 'add "numpy" to the Packages tab'],
  },
  {
    name: 'numpy from the Packages tab',
    requirements: `# one package per line
numpy`,
    python: `import numpy as np
a = np.arange(10)
print(a.sum(), a.mean())`,
    logs: ['45 4.5'],
  },
  {
    name: 'pure-Python package from PyPI',
    requirements: 'pip install tabulate',
    python: `from tabulate import tabulate
print(tabulate([["a", 1]], tablefmt="plain"))`,
    logs: ['a  1'],
  },
  {
    name: 'a package that cannot be installed says so',
    requirements: 'this-package-does-not-exist-codeshare',
    python: `print("never runs")`,
    logs: [],
    errors: ['Could not install', 'this-package-does-not-exist-codeshare'],
  },
  {
    name: 'matplotlib: plt.show() draws into the Output pane, after earlier prints',
    requirements: 'matplotlib',
    python: `import matplotlib.pyplot as plt

print("drawing")
plt.plot([1, 2, 3], [1, 4, 9])
plt.title("Squares")
plt.show()
print("done")`,
    logs: ['drawing', 'done'],
    plots: 1,
    text: { '#__cs_terminal': 'drawing\ndone\n' },
  },
  {
    name: 'matplotlib: figures never shown still appear, like Jupyter',
    requirements: 'matplotlib\nnumpy',
    python: `import numpy as np
import matplotlib.pyplot as plt

x = np.linspace(0, 6.28, 50)
fig, (a, b) = plt.subplots(1, 2)
a.plot(x, np.sin(x))
b.bar(["x", "y"], [3, 5])
plt.figure()
plt.scatter([1, 2], [2, 1])`,
    logs: [],
    plots: 2,
  },
  {
    name: 'matplotlib without listing it hints at the Packages tab',
    python: `import matplotlib.pyplot as plt`,
    logs: [],
    errors: ["No module named 'matplotlib'", 'add "matplotlib" to the Packages tab'],
  },
];
