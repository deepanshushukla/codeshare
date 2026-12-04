import { Download, Share2 } from 'lucide-react';
import { trackBreakShared } from './breakAnalytics';
import styles from './ShareScore.module.scss';

// Lets a player brag about their best. The link is a score page (api/s.ts):
// in a feed it unfurls into a card showing the score (api/score-card.ts), and
// whoever clicks it lands in the game with that score as the one to beat.
const ORIGIN = 'https://codeshare.in';

type Network = 'x' | 'linkedin' | 'facebook';

export function shareUrl(best: number, globalBest: number): string {
  return `${ORIGIN}/s/${best}${globalBest > 0 ? `?g=${globalBest}` : ''}`;
}

/** Same-origin path to the score card PNG (served by api/score-card.ts). */
export function cardPath(best: number, globalBest: number): string {
  return `/api/score-card?s=${best}${globalBest > 0 ? `&g=${globalBest}` : ''}`;
}

// Phones: hand the share sheet the card image itself, so it lands in
// Instagram/WhatsApp/LinkedIn as a picture. Falls back to a plain link share
// when the image can't be fetched (offline) or files aren't shareable.
async function nativeShare(best: number, globalBest: number, text: string): Promise<void> {
  const url = shareUrl(best, globalBest);
  try {
    const res = await fetch(cardPath(best, globalBest));
    const type = res.headers.get('content-type') ?? '';
    if (res.ok && type.startsWith('image/')) {
      const file = new File([await res.blob()], `codeshare-score-${best}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'CodeShare break game', text: `${text} ${url}` });
        return;
      }
    }
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') return; // dismissed the sheet
  }
  await navigator.share({ title: 'CodeShare break game', text, url }).catch(() => {});
}

export function shareText(best: number, globalBest: number): string {
  const challenge = globalBest > best ? ` The global best is ${globalBest}.` : best > 0 ? ' That’s the global best!' : '';
  return `I shipped ${best} ${best === 1 ? 'line' : 'lines'} in CodeShare’s break game.${challenge} Can you beat it?`;
}

export function shareLinks(text: string, url: string): Record<Network, string> {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  return {
    x: `https://twitter.com/intent/tweet?text=${t}&url=${u}`,
    // LinkedIn and Facebook ignore prefilled text; they build the card from
    // the page's Open Graph tags.
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${u}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${u}`,
  };
}

const ICONS: Record<Network, { label: string; path: string }> = {
  x: {
    label: 'Share on X (Twitter)',
    path: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z',
  },
  linkedin: {
    label: 'Share on LinkedIn',
    path: 'M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z',
  },
  facebook: {
    label: 'Share on Facebook',
    path: 'M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07',
  },
};

export default function ShareScore({ best, globalBest }: { best: number; globalBest: number }) {
  const text = shareText(best, globalBest);
  const links = shareLinks(text, shareUrl(best, globalBest));
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const open = (network: Network) => {
    trackBreakShared(network);
    window.open(links[network], '_blank', 'noopener,noreferrer,width=600,height=640');
  };

  return (
    <div className={styles.row}>
      <span className={styles.label}>Share your best</span>
      {(Object.keys(ICONS) as Network[]).map((network) => (
        <button
          key={network}
          type="button"
          className={styles.button}
          aria-label={ICONS[network].label}
          title={ICONS[network].label}
          onClick={() => open(network)}
        >
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="currentColor">
            <path d={ICONS[network].path} />
          </svg>
        </button>
      ))}
      {canNativeShare && (
        <button
          type="button"
          className={styles.button}
          aria-label="More ways to share"
          title="More ways to share"
          onClick={() => {
            trackBreakShared('native');
            void nativeShare(best, globalBest, text);
          }}
        >
          <Share2 size={15} aria-hidden="true" />
        </button>
      )}
      <a
        className={styles.button}
        href={cardPath(best, globalBest)}
        download={`codeshare-score-${best}.png`}
        aria-label="Save score card image"
        title="Save score card image"
        onClick={() => trackBreakShared('image')}
      >
        <Download size={15} aria-hidden="true" />
      </a>
    </div>
  );
}
