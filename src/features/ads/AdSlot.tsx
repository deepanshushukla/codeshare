import { useEffect, useRef } from 'react';
import { adsenseConfig, loadAdsense, requestAd } from '../../lib/adsense';
import styles from './AdSlot.module.scss';

/**
 * One responsive AdSense display unit for a marketing page. Loads the AdSense
 * script when VITE_ADSENSE_CLIENT is set (so AdSense review sees it), and
 * renders a unit only once VITE_ADSENSE_SLOT is set too. Never use this inside
 * a room or a published page -- see src/lib/adsense.ts.
 */
export default function AdSlot({ className }: { className?: string }) {
  const config = adsenseConfig();
  const requested = useRef(false);

  useEffect(() => {
    if (!config) return;
    loadAdsense(config.client);
    if (config.slot && !requested.current) {
      requested.current = true;
      requestAd();
    }
  }, [config?.client, config?.slot]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!config?.slot) return null;

  return (
    <aside className={`${styles.slot} ${className ?? ''}`} aria-label="Advertisement">
      <span className={styles.label}>Advertisement</span>
      <ins
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={config.client}
        data-ad-slot={config.slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}
