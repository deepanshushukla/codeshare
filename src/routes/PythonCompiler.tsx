import { Link, useNavigate } from 'react-router-dom';
import { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { generateSessionId } from '../lib/randomId';
import { useRoomTransition } from '../features/transition/RoomTransitionProvider';
import PageSeo from '../lib/seo';
import styles from './MarketingPage.module.scss';

export const PYTHON_COMPILER_PATH = '/python-online-compiler';

// Every answer here must stay true of the product: Python rooms run CPython
// via Pyodide (src/lib/sandbox.ts, PYODIDE_VERSION), packages come from the
// Packages tab, plots from the matplotlib backend in src/lib/pythonPlots.ts.
const FAQ = [
  {
    q: 'Is this real Python?',
    a: 'Yes. Your code runs on CPython 3.14 compiled to WebAssembly (Pyodide), right in your browser — the standard library, f-strings, classes, generators, async/await and tracebacks all work the way they do on your own machine.',
  },
  {
    q: 'Can I use packages like NumPy, pandas or matplotlib?',
    a: 'Yes. List them in the Packages tab (a requirements.txt, one per line) and they install when you press Run. That covers the packages Pyodide ships — numpy, pandas, matplotlib, scipy, scikit-learn, requests and more — plus pure-Python packages from PyPI.',
  },
  {
    q: 'How do I see my output and plots?',
    a: 'print() output appears in the Console as your program runs. matplotlib charts from plt.show() appear in the Output tab, which opens by itself on your first plot. After a run, you can type Python into the Console to inspect your variables.',
  },
  {
    q: 'Does input() work?',
    a: 'Yes. input() asks with a small prompt in your browser and your answer is echoed in the Console, just like in a terminal.',
  },
  {
    q: 'What if my code gets stuck in an infinite loop?',
    a: 'Press Stop. Python runs in the background, separately from the editor, so the page stays responsive and Stop ends the program right away.',
  },
  {
    q: 'Do I need to install Python or sign up?',
    a: 'No. Open a Python room and press Run. There’s no account, no download and nothing to configure, and your code never leaves your browser to be executed on a server.',
  },
  {
    q: 'Can I share my Python code with someone?',
    a: 'Yes. Send the room link and anyone who opens it sees your code change live as you type, and can run it themselves — handy for interviews, teaching and pair debugging.',
  },
];

const JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebApplication',
      name: 'CodeShare — Python Online Compiler',
      url: `https://codeshare.in${PYTHON_COMPILER_PATH}`,
      description:
        'Free online Python compiler: write and run Python 3 in your browser, install packages like NumPy and pandas, draw matplotlib plots, and share your code with a link.',
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Any',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    {
      '@type': 'FAQPage',
      mainEntity: FAQ.map(({ q, a }) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: { '@type': 'Answer', text: a },
      })),
    },
  ],
};

const SAMPLE = `import numpy as np
import matplotlib.pyplot as plt

x = np.linspace(0, 2 * np.pi, 100)
print("Max of sin(x):", np.sin(x).max())

plt.plot(x, np.sin(x))
plt.title("A sine wave")
plt.show()`;

export default function PythonCompiler() {
  const newRoomId = useMemo(() => generateSessionId(), []);
  const roomHref = `/code/${newRoomId}?type=python`;
  const navigate = useNavigate();
  const { start } = useRoomTransition();

  function handleRunClick(event: React.MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    start(newRoomId, () => navigate(roomHref));
  }

  return (
    <div className={styles.page}>
      <PageSeo
        title="Python Online Compiler — Run Python in Your Browser | CodeShare"
        description="Free online Python compiler. Write and run Python 3 in your browser, install NumPy, pandas and matplotlib, see plots, and share your code with one link — no installs, no sign-up."
        path={PYTHON_COMPILER_PATH}
        jsonLd={JSON_LD}
      />

      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link to="/" className={styles.brand}>
            <span className={styles.brandBracket}>{'{'}</span>
            CodeShare
            <span className={styles.brandBracket}>{'}'}</span>
          </Link>
          <Link to="/" className={styles.backLink}>
            ← Home
          </Link>
        </div>
      </header>

      <section className={styles.hero}>
        <h1>Python Online Compiler</h1>
        <p className={styles.heroSubtitle}>
          Write Python, press Run, and see the output instantly — with packages, plots and a shareable link. Real
          Python 3 in your browser: no installs, no sign-up, no setup.
        </p>
        <Link to={roomHref} className={styles.ctaButton} onClick={handleRunClick}>
          Run Python Now
          <span className={styles.ctaIcon}>
            <ArrowRight size={18} />
          </span>
        </Link>
      </section>

      <section className={styles.content}>
        <p>
          A CodeShare Python room gives you a <code>main.py</code> editor, a <strong>Packages</strong> tab, a{' '}
          <strong>Console</strong> and an <strong>Output</strong> pane. Your code runs on CPython 3.14 compiled to
          WebAssembly, so it&rsquo;s the real interpreter with the full standard library — not a simplified
          imitation — and it runs entirely in your browser.
        </p>
        <h2>Packages, plots and input</h2>
        <p>
          Need a library? Add it to the Packages tab, one per line, exactly like a <code>requirements.txt</code>{' '}
          — <code>numpy</code>, <code>pandas</code>, <code>matplotlib</code>, <code>scipy</code>,{' '}
          <code>scikit-learn</code> and pure-Python packages from PyPI all work. <code>print()</code> output streams
          into the Console as your program runs, <code>plt.show()</code> draws charts in the Output pane, and{' '}
          <code>input()</code> asks you for a value just like a terminal would.
        </p>
        <pre className={styles.codeSample}>
          <code>{SAMPLE}</code>
        </pre>
        <h2>Share a link, code together</h2>
        <p>
          Every room is live: send the link and anyone who opens it sees your code change as you type, and can run
          it too. That makes it a quick way to share a snippet, run a Python coding interview, teach a class, or
          debug with a friend. Stuck in an infinite loop? Press Stop and carry on.
        </p>
      </section>

      <section className={styles.faq}>
        <h2>Frequently asked questions</h2>
        {FAQ.map(({ q, a }) => (
          <details className={styles.faqItem} key={q}>
            <summary className={styles.faqQuestion}>{q}</summary>
            <p className={styles.faqAnswer}>{a}</p>
          </details>
        ))}
      </section>

      <p className={styles.crossLink}>
        Working on the web instead? Try the <Link to="/javascript-compiler">online JavaScript compiler</Link> or the{' '}
        <Link to="/react-playground">React playground</Link>.
      </p>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <span>{'{CodeShare}'}</span>
          <span>© 2026 CodeShare</span>
        </div>
      </footer>
    </div>
  );
}
