import { Link } from 'react-router-dom';
import PageSeo from '../lib/seo';
import styles from './MarketingPage.module.scss';
import legal from './LegalPage.module.scss';

// /privacy and /terms. Plain, factual copy describing what the app actually
// does -- Google's OAuth consent screen links to both, and publishing the
// Google sign-in app requires them to exist on codeshare.in.

const CONTACT = 'deeps1790@gmail.com';
const UPDATED = 'December 29, 2026';

function Privacy() {
  return (
    <>
      <h1>Privacy Policy</h1>
      <p className={legal.updated}>Last updated {UPDATED}</p>

      <h2>What CodeShare stores</h2>
      <ul>
        <li>
          <strong>Room content.</strong> The HTML, CSS, JavaScript and React code you type into a room, its title, and
          whether it is public or private. This is what makes rooms shareable and lets them survive a reload.
        </li>
        <li>
          <strong>An anonymous identity.</strong> When you open CodeShare without logging in, you get a random
          anonymous account id so the rooms you create can be tied to you. It contains no personal information.
        </li>
        <li>
          <strong>Account details, if you log in.</strong> Your email address, and if you sign in with Google or
          GitHub, the name, email address and profile picture that provider shares with us. We never receive your
          Google or GitHub password, and we ask only for basic profile and email access.
        </li>
        <li>
          <strong>Display names and presence.</strong> The name shown to others in a room while you are connected.
          This is kept only while you are online and is not stored.
        </li>
        <li>
          <strong>Feedback you send.</strong> If you use the feedback form: your message, the email address you
          choose to add (optional), the page you sent it from, and your browser's user agent. It is emailed to the
          maintainer and used only to reply and improve CodeShare.
        </li>
        <li>
          <strong>Basic usage analytics.</strong> Anonymous, aggregated page-view statistics (Vercel Analytics),
          without cookies or cross-site tracking.
        </li>
        <li>
          <strong>Advertising.</strong> The home page and the Explore gallery may show ads served by Google AdSense.
          Google and its partners may use cookies to show ads based on your visits to this and other sites. You can
          turn off personalised ads in <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer">Google Ad Settings</a>,
          and read <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">how Google uses data from partner sites</a>.
          No ads are shown inside rooms or on published pages, and your code is never shared with advertisers.
        </li>
      </ul>

      <h2>How it is used</h2>
      <p>
        Only to run CodeShare: saving and syncing rooms, letting you find your rooms again, keeping private rooms
        private, sending login emails you ask for, and reading feedback you send. We do not sell your data or share it with anyone
        beyond the service providers below.
      </p>

      <h2>Who can see your code</h2>
      <p>
        Anyone with the link to a <strong>public</strong> room can view and edit it. A <strong>private</strong> room
        is visible only to its owner. Code you run executes in a sandboxed frame in your own browser.
      </p>

      <h2>Service providers</h2>
      <p>
        CodeShare is hosted on Vercel; rooms and accounts are stored with Supabase; login emails are sent through
        Resend. Google and GitHub are used only if you choose to sign in with them. Ads on the home and Explore
        pages are served by Google AdSense.
      </p>

      <h2>Your choices</h2>
      <p>
        You can use CodeShare without an account. To have your account and rooms deleted, or for any privacy
        question, email <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
    </>
  );
}

function Terms() {
  return (
    <>
      <h1>Terms of Service</h1>
      <p className={legal.updated}>Last updated {UPDATED}</p>

      <h2>Using CodeShare</h2>
      <p>
        CodeShare is a free tool for writing, running and sharing code in real time. By using it you agree to these
        terms. You can use it without an account; logging in lets you keep track of your rooms and make them private.
      </p>

      <h2>Your content</h2>
      <p>
        You keep ownership of the code you write. You are responsible for what you put in a room, and public rooms
        can be seen and edited by anyone with the link — don’t put secrets such as passwords or API keys in them.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Don’t use CodeShare to break the law, distribute malware, phish, harass others, or attack or overload the
        service. We may remove content or rooms that do.
      </p>

      <h2>No warranty</h2>
      <p>
        CodeShare is provided “as is”, without guarantees of availability or that content will be kept forever. Keep
        your own copy of anything important (rooms can be exported as HTML or ZIP). To the extent the law allows, we
        are not liable for losses from using the service.
      </p>

      <h2>Changes</h2>
      <p>
        We may update these terms; the date above shows the latest version. Questions:{' '}
        <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. See also the <Link to="/privacy">Privacy Policy</Link>.
      </p>
    </>
  );
}

export default function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  const isPrivacy = kind === 'privacy';
  return (
    <div className={styles.page}>
      <PageSeo
        title={isPrivacy ? 'Privacy Policy | CodeShare' : 'Terms of Service | CodeShare'}
        description={
          isPrivacy
            ? 'What CodeShare stores, how it is used, and who can see your code.'
            : 'The terms for using CodeShare, the real-time collaborative code editor.'
        }
        path={isPrivacy ? '/privacy' : '/terms'}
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

      <main className={`${styles.content} ${legal.legal}`}>{isPrivacy ? <Privacy /> : <Terms />}</main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <span>{'{CodeShare}'}</span>
          <span className={styles.footerLinks}>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
          </span>
          <span>© 2026 CodeShare</span>
        </div>
      </footer>
    </div>
  );
}
