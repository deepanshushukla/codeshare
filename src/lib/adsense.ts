// Google AdSense, configured by public env vars and off when they are unset.
//
//   VITE_ADSENSE_CLIENT  Publisher id, "ca-pub-" + digits. Alone, it adds the
//                        google-adsense-account meta tag and /ads.txt at build
//                        time (vite.config.ts) and loads the AdSense script on
//                        pages that show ads, which is what AdSense review
//                        needs. No ad units render yet.
//   VITE_ADSENSE_SLOT    Ad unit id (digits) from AdSense -> Ads -> By ad unit,
//                        created after approval. Turns on the <AdSlot> units.
//
// Ads appear only on marketing pages (Landing, Explore), never in a room or on
// a published page. The script is loaded lazily by <AdSlot> rather than from
// index.html so it never runs on a room that is opened directly. Keep "Auto
// ads" OFF in the AdSense dashboard: in this single-page app the script stays
// loaded after client-side navigation into a room, and Auto ads would then
// place anchor/vignette ads over the editor.

const CLIENT = /^ca-pub-\d{10,20}$/;
const SLOT = /^\d{6,20}$/;

type Env = { VITE_ADSENSE_CLIENT?: string; VITE_ADSENSE_SLOT?: string };

export type AdsenseConfig = { client: string; slot: string | null };

export function adsenseConfig(env: Env = import.meta.env as Env): AdsenseConfig | null {
  const client = env.VITE_ADSENSE_CLIENT?.trim();
  if (!client || !CLIENT.test(client)) return null;
  const slot = env.VITE_ADSENSE_SLOT?.trim();
  return { client, slot: slot && SLOT.test(slot) ? slot : null };
}

/** The ads.txt line Google expects for a ca-pub-… client id. */
export function adsTxtLine(client: string): string {
  return `google.com, ${client.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0`;
}

const SCRIPT_ID = 'adsbygoogle-js';

/** Adds the AdSense loader script once. Safe to call repeatedly. */
export function loadAdsense(client: string): void {
  if (typeof document === 'undefined' || document.getElementById(SCRIPT_ID)) return;
  const script = document.createElement('script');
  script.id = SCRIPT_ID;
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  document.head.appendChild(script);
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

/** Asks AdSense to fill the next empty <ins class="adsbygoogle">. */
export function requestAd(): void {
  try {
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  } catch {
    // Blocked by an ad blocker or already filled: the slot just stays empty.
  }
}
