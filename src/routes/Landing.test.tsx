import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { render, screen, fireEvent, createEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { vi, beforeEach } from 'vitest';
import { ThemeProvider } from '../features/theme/ThemeProvider';
import { RoomTransitionProvider } from '../features/transition/RoomTransitionProvider';
import RoomTransitionOverlay from '../features/transition/RoomTransitionOverlay';
import Landing from './Landing';
// Vitest leaves CSS Modules unprocessed by default, so this proxy returns each
// key as its own class name -- the same value Landing renders into className,
// which makes it safe to query the DOM with.
import styles from './Landing.module.scss';
import { emitAuthStateChange, resetSupabaseMock } from '../test/supabaseMock';

// Landing now mounts AccountMenu and reads useAuthUser() for the Public/
// Private toggle's default -- both go through lib/supabase, so every test in
// this file (not just the new ones below) needs the same mock every other
// auth-aware component's test uses.
vi.mock('../lib/supabase', () => import('../test/supabaseMock'));

beforeEach(() => {
  resetSupabaseMock();
});

// Extracts the full declaration block for `selector` (e.g. ".riseSpan") from
// a CSS/SCSS source string, counting braces so nested rules (like
// `&:nth-child(1) { ... }`) don't truncate the match early.
function extractRuleBlock(css: string, selector: string): string {
  const headerIndex = css.indexOf(`${selector} {`);
  if (headerIndex === -1) {
    throw new Error(`selector ${selector} not found in CSS source`);
  }
  const braceStart = css.indexOf('{', headerIndex);
  let depth = 0;
  let i = braceStart;
  for (; i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}') {
      depth--;
      if (depth === 0) break;
    }
  }
  return css.slice(braceStart, i + 1);
}

// The brief's test examples render Landing under a bare MemoryRouter, but:
// - ThemeButton/ThemeDrawer call useTheme() and throw without a ThemeProvider
//   ancestor -- every other test exercising them (ThemeButton.test.tsx,
//   ThemeDrawer.test.tsx) wraps in one, so this does too.
// - Landing's CTA/N-shortcut now call useRoomTransition(), which throws
//   without a RoomTransitionProvider ancestor (same as App.tsx's real tree).
//   RoomTransitionOverlay is rendered alongside Landing (a sibling, matching
//   App.tsx) so the "/r/{id}" overlay text actually appears when a
//   transition starts.
function renderLanding() {
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <RoomTransitionProvider>
          <Landing />
          <RoomTransitionOverlay />
        </RoomTransitionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

// Task 9 added a second "Create New Room" link (the bottom CTA block), so
// every query below takes [0] to keep targeting the hero CTA specifically --
// otherwise getByRole throws on the now-ambiguous match.
//
// Task 13 made every roomHref always carry an explicit `?private=0|1` hint
// (see the Public/Private toggle tests further down), so an anonymous
// visitor's default link is now `/code/<id>?private=0`, not a bare path --
// every pre-existing href assertion below that used to expect no query
// string at all is updated to match.
test('the Create New Room link points at /code/<id>', () => {
  renderLanding();
  const link = screen.getAllByRole('link', { name: /^create new room$/i })[0];
  expect(link.getAttribute('href')).toMatch(/^\/code\/[a-z0-9]{12}\?private=0$/);
});

test('renders the theme button and opens the theme drawer', () => {
  renderLanding();
  fireEvent.click(screen.getByRole('button', { name: /theme/i }));
  expect(screen.getByRole('heading', { name: /theme/i })).toBeInTheDocument(); // drawer title
});

test('keeps the CTA a real link to the new room', () => {
  renderLanding();
  const link = screen.getAllByRole('link', { name: /^create new room$/i })[0];
  expect(link.getAttribute('href')).toMatch(/^\/code\/[a-z0-9]{12}\?private=0$/);
});

test('a plain click starts the transition instead of navigating immediately', () => {
  renderLanding();
  fireEvent.click(screen.getAllByRole('link', { name: /^create new room$/i })[0]);
  expect(screen.getByText(/\/r\//)).toBeInTheDocument(); // overlay now showing /r/{id}
});

test('a ctrl-click is left alone (native new-tab behavior, no preventDefault)', () => {
  renderLanding();
  const link = screen.getAllByRole('link', { name: /^create new room$/i })[0];
  const event = createEvent.click(link, { ctrlKey: true });
  const prevented = !fireEvent(link, event);
  expect(prevented).toBe(false);
});

test('pressing N starts the transition', () => {
  renderLanding();
  fireEvent.keyDown(window, { key: 'n' });
  expect(screen.getByText(/\/r\//)).toBeInTheDocument();
});

// The header pill is a Web/React dropdown (see Landing.tsx's `enterRoomAs`),
// not a plain link -- opening it is a separate step from picking an option.
test('the header "New Room" dropdown\'s Web option runs the same animated transition as the other two CTAs', async () => {
  renderLanding();
  await userEvent.click(screen.getByRole('button', { name: /^new room$/i }));
  await userEvent.click(await screen.findByRole('menuitem', { name: /new web room/i }));
  expect(screen.getByText(/\/r\//)).toBeInTheDocument();
});

test('the header "New Room" dropdown\'s React option also runs the transition', async () => {
  renderLanding();
  await userEvent.click(screen.getByRole('button', { name: /^new room$/i }));
  await userEvent.click(await screen.findByRole('menuitem', { name: /new react room/i }));
  expect(screen.getByText(/\/r\//)).toBeInTheDocument();
});

test('pressing N closes the theme drawer instead of abandoning it mid-transition', () => {
  renderLanding();
  fireEvent.click(screen.getByRole('button', { name: /theme/i }));
  expect(screen.getByRole('heading', { name: /theme/i })).toBeInTheDocument();
  fireEvent.keyDown(window, { key: 'n' });
  expect(screen.getByText(/\/r\//)).toBeInTheDocument(); // transition started
  expect(screen.queryByRole('heading', { name: /theme/i })).not.toBeInTheDocument();
});

test('Ctrl+N / Cmd+N are left alone (native "new window" shortcut, not our transition)', () => {
  renderLanding();
  fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
  expect(screen.queryByText(/\/r\//)).not.toBeInTheDocument();
  fireEvent.keyDown(window, { key: 'N', metaKey: true });
  expect(screen.queryByText(/\/r\//)).not.toBeInTheDocument();
});

// The "one-shot entrance animations must NOT wire --play" allowlist that used
// to live here (hand-listing .riseSpan/.highlight/.eyebrow/.heroSubtitle/
// .heroActions) is superseded by src/styles/reducedMotion.test.ts, which
// enforces the same invariant by reading every *.module.scss in src/ off disk
// -- so a new animation in a stylesheet nobody remembered to add to a list is
// still covered. The continuous-animation half below is NOT covered there
// (that test deliberately does not mandate --play on looping animations), so
// it stays.
test('continuous/looping decorative animations still respect --play (prefers-reduced-motion)', () => {
  // Unlike the one-shot entrance animations above, these loop forever and
  // every frame is a visually sane resting state, so pausing mid-cycle via
  // --play is the correct (and harmless) behavior for them.
  const scssPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'Landing.module.scss');
  const css = readFileSync(scssPath, 'utf8');

  expect(extractRuleBlock(css, '.tickerTrack')).toContain('animation-play-state: var(--play);');

  // `.eyebrowDotPing` also appears earlier as part of a combined selector
  // (`.eyebrowDotCore,\n.eyebrowDotPing { position: ...; background: ...; }`)
  // that holds no animation at all -- extractRuleBlock's indexOf would grab
  // that one instead of the standalone rule below it that actually declares
  // the ping animation, so this checks the specific standalone block by
  // pattern instead of by selector lookup.
  //
  // `global(ping)`, not a bare `ping`: `ping` is declared in the global
  // src/styles/motion.scss, and CSS Modules rewrites an unwrapped
  // animation-name token to this file's hashed local scope, where no matching
  // @keyframes exists -- so the animation silently never runs. See
  // scripts/verify-animations.mjs, which proves the match in the built CSS.
  expect(css).toMatch(
    /\.eyebrowDotPing\s*\{\s*animation: global\(ping\)[^}]*animation-play-state: var\(--play\);\s*\}/,
  );
});

test('.page refuses to be flex-shrunk by #root, so overflow:hidden children keep their content height', () => {
  // #root (globals.scss) is `height: 100%` inside a flex column -- intended
  // for the Room workspace, which must fit exactly one viewport. Without
  // flex-shrink: 0 here, #root's flexbox math compresses this taller-than-
  // viewport page down to exactly 100vh, and within that squeeze, flexbox
  // resolves an `overflow: hidden` child's automatic minimum height to 0
  // (instead of its content size) -- so .ticker alone collapsed to ~0px while
  // its overflow-visible siblings refused to shrink. This is what made the
  // ticker marquee disappear even though its own CSS was correct in isolation.
  const scssPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'Landing.module.scss');
  const css = readFileSync(scssPath, 'utf8');
  expect(extractRuleBlock(css, '.page')).toContain('flex-shrink: 0;');
});

test('renders the ticker words twice (seamless marquee loop), each followed by a diamond separator', () => {
  const { container } = renderLanding();
  // Two back-to-back copies of the seven-word list is what makes @keyframes
  // marquee's -50% translate loop seamlessly.
  expect(screen.getAllByText('JavaScript').length).toBe(2);
  expect(screen.getAllByText('Python', { selector: `.${styles.tickerItem}` }).length).toBe(2);
  const items = container.querySelectorAll(`.${styles.tickerItem}`);
  expect(items.length).toBe(16);
  // Every item gets a trailing diamond -- including the last of each half, so
  // the looping seam reads the same as every other gap.
  expect(container.querySelectorAll(`.${styles.tickerDiamond}`).length).toBe(16);
});

test('renders each feature with its index and tag', () => {
  renderLanding();
  expect(screen.getByText('01')).toBeInTheDocument();
  expect(screen.getByText('pair')).toBeInTheDocument();
  expect(screen.getByText('Remote pair programming')).toBeInTheDocument();
});

test('the features include Python, and the count matches the cards', () => {
  const { container } = renderLanding();
  expect(screen.getByRole('heading', { level: 3, name: 'Run Python' })).toBeInTheDocument();
  expect(screen.getByText(/numpy, pandas or matplotlib/)).toBeInTheDocument();
  const cards = container.querySelectorAll(`.${styles.featureCard}`);
  expect(screen.getByText(`${cards.length} use cases`)).toBeInTheDocument();
  // Numbered 01..N in order, so a new card can't leave a gap or a duplicate.
  const indexes = Array.from(container.querySelectorAll(`.${styles.featureIndex}`)).map((el) => el.textContent);
  expect(indexes).toEqual(Array.from({ length: cards.length }, (_, i) => String(i + 1).padStart(2, '0')));
});

test('the bottom CTA is also a real link, and the footer shows the 2026 copyright', () => {
  renderLanding();
  const links = screen.getAllByRole('link', { name: /create new room/i });
  expect(links.length).toBe(2); // hero CTA + bottom CTA
  expect(screen.getByText('© 2026 CodeShare')).toBeInTheDocument();
});

// --- Web/React session type toggle ------------------------------------------
//
// The brief's example tests click `getByText('Create New Room')` and assert
// against a `mockNavigate`. Neither translates directly here: "Create New
// Room" text matches more than one node once the hero CTA *and* the bottom
// CTA block's inner span are both in the DOM (Task 9), and navigate() is only
// invoked 650ms into RoomTransitionProvider's animation (see
// RoomTransitionProvider.test.tsx), not synchronously on click. Asserting on
// the rendered `href` of each `Link to={roomHref}` instead exercises the same
// underlying roomHref computation these tests care about, synchronously and
// unambiguously -- and is exactly how the pre-existing
// "the Create New Room link points at /code/<id>" test above already
// verifies this link.
test('defaults to creating a Web session: the room href has no ?type= query string', () => {
  renderLanding();
  const link = screen.getAllByRole('link', { name: /^create new room$/i })[0];
  expect(link.getAttribute('href')).toMatch(/^\/code\/[a-z0-9]{12}\?private=0$/);
  expect(link.getAttribute('href')).not.toMatch(/type=/);
});

test('selecting React before creating updates every "Create New Room" link to ?type=react', () => {
  renderLanding();
  fireEvent.click(screen.getByRole('button', { name: /^react$/i }));
  // The header "New Room" dropdown is deliberately NOT included here: unlike
  // the hero/bottom links (which read the toggle's `sessionType` state), the
  // header dropdown's two options are explicit and independent of the toggle
  // -- see Landing.tsx's `enterRoomAs` -- so it has its own tests above
  // rather than tracking the toggle.
  const heroAndBottomLinks = screen.getAllByRole('link', { name: /^create new room$/i });
  for (const link of heroAndBottomLinks) {
    expect(link.getAttribute('href')).toMatch(/^\/code\/[a-z0-9]{12}\?type=react&private=0$/);
  }
});

test('switching back to Web after selecting React drops ?type= again', () => {
  renderLanding();
  fireEvent.click(screen.getByRole('button', { name: /^react$/i }));
  fireEvent.click(screen.getByRole('button', { name: /^web$/i }));
  const link = screen.getAllByRole('link', { name: /^create new room$/i })[0];
  expect(link.getAttribute('href')).toMatch(/^\/code\/[a-z0-9]{12}\?private=0$/);
  expect(link.getAttribute('href')).not.toMatch(/type=/);
});

test('the Web/React toggle reflects the active selection via aria-pressed', () => {
  renderLanding();
  const webButton = screen.getByRole('button', { name: /^web$/i });
  const reactButton = screen.getByRole('button', { name: /^react$/i });
  expect(webButton).toHaveAttribute('aria-pressed', 'true');
  expect(reactButton).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(reactButton);
  expect(webButton).toHaveAttribute('aria-pressed', 'false');
  expect(reactButton).toHaveAttribute('aria-pressed', 'true');
});

// --- Public/Private room toggle (Task 13) -----------------------------------
//
// The brief's example tests render `<MemoryRouter><Landing /></MemoryRouter>`
// directly and query `getByRole('link', { name: /create new room/i })`.
// Neither translates as-is here: Landing also needs ThemeProvider/
// RoomTransitionProvider (see renderLanding() above), and Task 9's bottom CTA
// block means "Create New Room" always matches two links -- so every link
// query below follows the rest of this file's convention of
// `getAllByRole(...)[0]` to target the hero CTA specifically.

test('logged-in: Public/Private toggle defaults to Public, and choosing Private puts ?private=1 on the link', async () => {
  emitAuthStateChange('SIGNED_IN', { user: { id: 'real-1', email: 'a@b.com', is_anonymous: false } });
  renderLanding();
  const publicOption = await screen.findByRole('button', { name: /^public$/i });
  expect(publicOption).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getAllByRole('link', { name: /^create new room$/i })[0].getAttribute('href')).toEqual(
    expect.stringContaining('private=0'),
  );
  await userEvent.click(screen.getByRole('button', { name: /^private$/i }));
  expect(screen.getAllByRole('link', { name: /^create new room$/i })[0].getAttribute('href')).toEqual(
    expect.stringContaining('private=1'),
  );
});

test('logged-out: selecting Private opens AuthModal instead of changing the link', async () => {
  renderLanding();
  await userEvent.click(await screen.findByRole('button', { name: /^private$/i }));
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  // Radix Dialog marks the rest of the page aria-hidden while open (a real,
  // intentional accessibility behavior -- hiding inert background content
  // from assistive tech) -- `hidden: true` is what lets this query still see
  // the hero CTA underneath it to check its href didn't change.
  const link = screen.getAllByRole('link', { name: /^create new room$/i, hidden: true })[0];
  expect(link.getAttribute('href')).toEqual(expect.stringContaining('private=0'));
});

test('logged-out: a successful login in the opened modal switches the toggle to Private', async () => {
  renderLanding();
  await userEvent.click(await screen.findByRole('button', { name: /^private$/i }));
  // The modal opens on sign-in; a first-time visitor switches to sign-up and
  // drives the already-covered flow (email+password -> OTP -> onSuccess).
  await userEvent.click(screen.getByRole('button', { name: /create an account/i }));
  await userEvent.type(screen.getByLabelText(/email/i), 'new@b.com');
  await userEvent.type(screen.getByLabelText(/password/i), 'secret123');
  await userEvent.click(screen.getByRole('button', { name: /sign up/i }));
  // /^code$/ not /code/: the Private mode section's heading ("...Your code,
  // your eyes only.") labels that section, so a loose match finds two.
  await userEvent.type(await screen.findByLabelText(/^code$/i), '123456');
  await userEvent.click(screen.getByRole('button', { name: /verify/i }));

  expect(await screen.findByRole('button', { name: /^private$/i })).toHaveAttribute('aria-pressed', 'true');
  const link = screen.getAllByRole('link', { name: /^create new room$/i })[0];
  expect(link.getAttribute('href')).toEqual(expect.stringContaining('private=1'));
});

describe('private mode highlight', () => {
  test('has its own section explaining what private means', () => {
    renderLanding();
    const section = screen.getByRole('region', { name: /private mode/i });
    expect(section).toHaveTextContent(/only you can open/i);
    expect(section).toHaveTextContent(/lose access/i);
    expect(section).toHaveTextContent(/back to public/i);
  });

  test('the hero hint explains rooms start public and what private does', () => {
    renderLanding();
    expect(screen.getByText(/rooms start public/i)).toBeInTheDocument();
  });

  test('logged out: "Create a private room" opens sign-in, since private rooms need an account', async () => {
    renderLanding();
    const section = screen.getByRole('region', { name: /private mode/i });
    await userEvent.click(within(section).getByRole('button', { name: /create a private room/i }));
    expect(await screen.findByRole('heading', { name: /log in/i })).toBeInTheDocument();
  });

  test('logged in: "Create a private room" links straight to a private room', async () => {
    emitAuthStateChange('SIGNED_IN', { user: { id: 'real-1', email: 'a@b.com', is_anonymous: false } });
    renderLanding();
    const section = screen.getByRole('region', { name: /private mode/i });
    const link = await within(section).findByRole('link', { name: /create a private room/i });
    expect(link.getAttribute('href')).toMatch(/^\/code\/[a-z0-9]{12}\?private=1$/);
  });
});

test('highlights Break mode and opens the game from Play now, where N does not leave the page', async () => {
  const user = userEvent.setup();
  renderLanding();
  expect(screen.getByRole('heading', { name: /take a break\. beat the global best/i })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Take a break', level: 3 })).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: /play now/i }));
  expect(screen.getByRole('dialog', { name: 'Take a break' })).toBeInTheDocument();
  await user.keyboard('n');
  expect(screen.queryByText(/\/r\//)).not.toBeInTheDocument();
  await user.keyboard('{Escape}');
});

test('a shared score link (?play=1) opens the game and cleans the URL', () => {
  window.history.replaceState(null, '', '/?play=1');
  renderLanding();
  expect(screen.getByRole('dialog', { name: 'Take a break' })).toBeInTheDocument();
  expect(window.location.search).toBe('');
});

test('a challenge link (?play=1&beat=14) opens the game with the score to beat', async () => {
  const { closeBreakMode } = await import('../features/breakMode/breakModeStore');
  closeBreakMode(); // the store is module-level; an earlier test may have left it open
  window.history.replaceState(null, '', '/?play=1&beat=14');
  renderLanding();
  expect(screen.getByText('Challenge: beat 14')).toBeInTheDocument();
  expect(window.location.search).toBe('');
  closeBreakMode();
});

test('the home page description mentions every room type, within a search-snippet length', () => {
  renderLanding();
  const description = document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';
  for (const word of ['HTML', 'CSS', 'JavaScript', 'React', 'Python']) expect(description).toContain(word);
  expect(description.length).toBeLessThanOrEqual(160);
});
