// Runs every snippet in src/test/snippetCorpus.ts in a real browser, inside
// the exact sandbox document (lib/sandbox.ts) and iframe flags
// (SANDBOX_PERMISSIONS) the app ships, and checks what a user would see:
// Console rows as ConsolePanel formats them, Output text, and runtime errors.
//
// jsdom can't do this -- it neither runs srcdoc iframes nor enforces sandbox
// flags -- which is how a dead React onSubmit and a blank `getName()` row
// both shipped with a fully green unit-test suite.
import { expect, test, type Page } from '@playwright/test';
import { SANDBOX_PERMISSIONS, buildPythonSandboxDocument, buildReactSandboxDocument, buildSandboxDocument } from '../src/lib/sandbox';
import { formatConsoleArg } from '../src/lib/formatConsoleArg';
import { JS_SNIPPETS, PYTHON_SNIPPETS, REACT_SNIPPETS, type Snippet } from '../src/test/snippetCorpus';

type Relayed = { type: 'console'; level: string; args: unknown[] } | { type: 'runtime-error'; message: string };

async function mountSandbox(page: Page, doc: string, snippet: Snippet) {
  page.on('dialog', (dialog) => {
    if (dialog.type() === 'prompt') return dialog.accept(snippet.promptAnswer ?? '');
    if (dialog.type() === 'confirm') return dialog.accept();
    return dialog.dismiss();
  });
  // A real http origin, like the app: Chrome aborts on a sandboxed srcdoc
  // iframe inside an about:blank page (page.setContent).
  await page.route('http://codeshare.test/', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0"></body>' }),
  );
  await page.goto('http://codeshare.test/');
  await page.evaluate(
    ({ doc, permissions }) => {
      const w = window as unknown as { __relayed: unknown[] };
      w.__relayed = [];
      window.addEventListener('message', (event) => w.__relayed.push(event.data));
      const frame = document.createElement('iframe');
      frame.id = 'output';
      frame.setAttribute('sandbox', permissions);
      frame.style.cssText = 'width:800px;height:600px;border:0';
      frame.srcdoc = doc;
      // Resolve once the document (incl. React/Babel from the CDN) has loaded
      // and the user's code has run, so "no output" means none, not "not yet".
      const loaded = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
      document.body.append(frame);
      return loaded;
    },
    { doc, permissions: SANDBOX_PERMISSIONS },
  );
  return page.frameLocator('#output');
}

async function relayed(page: Page) {
  const messages = (await page.evaluate(() => (window as unknown as { __relayed: Relayed[] }).__relayed)).filter(
    (m) => m && (m.type === 'console' || m.type === 'runtime-error'),
  );
  const rows = (level: string) =>
    messages
      .filter((m): m is Extract<Relayed, { type: 'console' }> => m.type === 'console' && m.level === level)
      .map((m) => m.args.map(formatConsoleArg).join(' '));
  return {
    logs: rows('log'),
    warnings: rows('warn'),
    errors: [
      ...messages.filter((m) => m.type === 'runtime-error').map((m) => (m as { message: string }).message),
      ...rows('error'),
    ],
  };
}

async function check(page: Page, doc: string, snippet: Snippet, timeout = 10_000) {
  const frame = await mountSandbox(page, doc, snippet);
  // A Python run ends when its status line says so (finished or failed).
  if (snippet.python !== undefined) {
    await expect(frame.locator('#__cs_status')).toHaveAttribute('data-state', /^(done|error)$/, { timeout });
  }

  for (const action of snippet.actions ?? []) {
    if ('click' in action) await frame.locator(action.click).first().click();
    else await frame.locator(action.fill).first().fill(action.value);
  }

  await expect.poll(async () => (await relayed(page)).logs, { timeout }).toEqual(snippet.logs);
  if (snippet.plots !== undefined) {
    await expect(frame.locator('#__cs_terminal img.plot')).toHaveCount(snippet.plots);
    // Each plot really is an image that decoded, not a broken one.
    for (const img of await frame.locator('#__cs_terminal img.plot').all()) {
      await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(100);
    }
  }
  for (const [selector, text] of Object.entries(snippet.text ?? {})) {
    await expect(frame.locator(selector)).toHaveText(text);
  }
  // Let stragglers (timers, re-renders, late errors) arrive, then nothing
  // beyond what the snippet expects may have shown up.
  await page.waitForTimeout(300);
  const result = await relayed(page);
  expect(result.logs).toEqual(snippet.logs);

  const expectedWarnings = snippet.warnings ?? [];
  expect(result.warnings).toHaveLength(expectedWarnings.length);
  expectedWarnings.forEach((w, i) => expect(result.warnings[i]).toContain(w));

  const expectedErrors = snippet.errors ?? [];
  for (const expected of expectedErrors) {
    await expect
      .poll(async () => (await relayed(page)).errors.some((e) => e.includes(expected)), {
        message: `expected a runtime error containing "${expected}"`,
        timeout,
      })
      .toBe(true);
  }
  const unexpected = (await relayed(page)).errors.filter((e) => !expectedErrors.some((expected) => e.includes(expected)));
  expect(unexpected, 'unexpected runtime errors').toEqual([]);
}

test.describe('JS sandbox', () => {
  for (const snippet of JS_SNIPPETS) {
    test(snippet.name, ({ page }) => check(page, buildSandboxDocument(snippet.html ?? '', '', snippet.js ?? ''), snippet));
  }
});

test.describe('React sandbox', () => {
  for (const snippet of REACT_SNIPPETS) {
    test(snippet.name, ({ page }) =>
      check(page, buildReactSandboxDocument(snippet.appJsx ?? '', snippet.componentsJsx ?? '', ''), snippet));
  }
});

// Pyodide is ~10 MB, and package installs hit jsDelivr/PyPI. The program
// finishing is what the status line reports, so wait for that before
// asserting "nothing else arrived".
test.describe('Python sandbox', () => {
  test.describe.configure({ timeout: 120_000 });
  for (const snippet of PYTHON_SNIPPETS) {
    test(snippet.name, async ({ page }) => {
      const doc = buildPythonSandboxDocument(snippet.python ?? '', snippet.requirements ?? '');
      await check(page, doc, snippet, 90_000);
    });
  }
});

// A Python room keeps one interpreter warm and sends each Run as a message.
test.describe('Python warm runtime', () => {
  test.describe.configure({ timeout: 120_000 });
  test('reruns are fast, start from a fresh namespace, and reuse installed packages', async ({ page }) => {
    const frame = await mountSandbox(page, buildPythonSandboxDocument('', ''), { name: 'warm', logs: [] });
    const runAndWait = async (code: string, requirements: string, marker: string) => {
      const started = Date.now();
      await page.evaluate(({ code, requirements }) => {
        (document.getElementById('output') as HTMLIFrameElement).contentWindow!.postMessage({ type: 'python-run', code, requirements }, '*');
      }, { code, requirements });
      await expect.poll(async () => (await relayed(page)).logs.concat((await relayed(page)).errors).some((l) => l.includes(marker)), { timeout: 90_000 }).toBe(true);
      await expect(frame.locator('#__cs_status')).toHaveAttribute('data-state', /^(done|error)$/);
      return Date.now() - started;
    };
    await runAndWait('import numpy as np\nx = 1\nprint("first", np.arange(3).sum())', 'numpy', 'first 3');
    const second = await runAndWait('import numpy as np\nprint("second", np.arange(4).sum())\nprint(x)', 'numpy', "name 'x' is not defined");
    const { logs, errors } = await relayed(page);
    expect(logs).toEqual(['first 3', 'second 6']);
    expect(errors.some((e) => e.includes("NameError: name 'x' is not defined"))).toBe(true);
    // numpy was installed once, not again on the second run.
    const infos = (await page.evaluate(() => (window as unknown as { __relayed: Relayed[] }).__relayed))
      .filter((m) => m.type === 'console' && m.level === 'info')
      .map((m) => (m as { args: unknown[] }).args.join(' '));
    expect(infos.filter((i) => i.startsWith('Installing'))).toHaveLength(1);
    expect(second).toBeLessThan(1500);
  });
});

// Python runs in a Web Worker: a busy program can't block the frame, its
// output streams live, and Stop terminates the worker.
test.describe('Python worker', () => {
  test.describe.configure({ timeout: 120_000 });
  const post = (page: Page, message: unknown) =>
    page.evaluate((m) => (document.getElementById('output') as HTMLIFrameElement).contentWindow!.postMessage(m, '*'), message);
  const states = (page: Page) =>
    page.evaluate(() =>
      (window as unknown as { __relayed: Array<{ type: string; state?: string; engine?: string }> }).__relayed.filter((m) => m && m.type === 'python-state'),
    );
  const infos = async (page: Page) =>
    (await page.evaluate(() => (window as unknown as { __relayed: Relayed[] }).__relayed))
      .filter((m) => m.type === 'console' && m.level === 'info')
      .map((m) => String((m as { args: unknown[] }).args[0]));

  test('a never-ending loop streams its output live, and Stop ends it', async ({ page }) => {
    await mountSandbox(page, buildPythonSandboxDocument('', ''), { name: 'loop', logs: [] });
    await post(page, { type: 'python-run', code: 'import time\nprint("start")\ni = 0\nwhile True:\n    i += 1\n    if i % 2000000 == 0:\n        print("tick")', requirements: '' });
    // Output arrives while the loop is still running.
    await expect.poll(async () => (await relayed(page)).logs.filter((l) => l === 'tick').length, { timeout: 60_000 }).toBeGreaterThan(2);
    expect((await relayed(page)).logs[0]).toBe('start');
    expect((await states(page)).at(-1)).toMatchObject({ state: 'executing', engine: 'worker' });
    const stoppedAt = Date.now();
    await post(page, { type: 'python-stop' });
    await expect.poll(async () => (await states(page)).at(-1)?.state, { timeout: 2000 }).toBe('idle');
    expect(Date.now() - stoppedAt).toBeLessThan(2000);
    expect(await infos(page)).toContain('Stopped main.py.');
    // A fresh worker runs the next program.
    await post(page, { type: 'python-run', code: 'print("after stop", 6 * 7)', requirements: '' });
    await expect.poll(async () => (await relayed(page)).logs.includes('after stop 42'), { timeout: 60_000 }).toBe(true);
  });

  test('a printing flood is capped instead of swamping the page', async ({ page }) => {
    await mountSandbox(page, buildPythonSandboxDocument('', ''), { name: 'flood', logs: [] });
    await post(page, { type: 'python-run', code: 'i = 0\nwhile True:\n    i += 1\n    print(i)', requirements: '' });
    await expect.poll(async () => (await infos(page)).some((t) => /more lines? not shown/.test(t)), { timeout: 60_000 }).toBe(true);
    await page.waitForTimeout(1500);
    const logs = (await relayed(page)).logs.length;
    expect(logs).toBeLessThan(20_000);
    // The page is still responsive and Stop still works.
    await post(page, { type: 'python-stop' });
    await expect.poll(async () => (await states(page)).at(-1)?.state, { timeout: 2000 }).toBe('idle');
  });

  test('programs that use the js module run on the page instead', async ({ page }) => {
    await mountSandbox(page, buildPythonSandboxDocument('from js import document\ndocument.title = "from python"\nprint(document.title)', ''), { name: 'page', logs: [] });
    await expect.poll(async () => (await relayed(page)).logs, { timeout: 60_000 }).toEqual(['from python']);
    expect((await states(page)).at(-1)).toMatchObject({ state: 'idle', engine: 'page' });
  });
});
