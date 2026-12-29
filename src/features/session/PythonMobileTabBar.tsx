import { PYTHON_TAB_KEYS, type PythonTabsState } from './usePythonTabsQueryParam';
import styles from './MobileTabBar.module.scss';

const SEGMENTS: Record<keyof PythonTabsState, { label: string; glyph: string }> = {
  mainPy: { label: 'main.py', glyph: 'PY' },
  packages: { label: 'Packages', glyph: 'PKG' },
  console: { label: 'Console', glyph: '❯_' },
  output: { label: 'Output', glyph: '▶' },
};

type Props = {
  active: keyof PythonTabsState;
  onSelect: (key: keyof PythonTabsState) => void;
};

// ReactMobileTabBar with four segments instead of five: the stylesheet is
// laid out for five, so the column count and pill width are set inline.
export default function PythonMobileTabBar({ active, onSelect }: Props) {
  const count = PYTHON_TAB_KEYS.length;
  const activeIndex = Math.max(0, PYTHON_TAB_KEYS.indexOf(active));

  return (
    <nav className={styles.bar} aria-label="Panes">
      <div className={styles.track} style={{ gridTemplateColumns: `repeat(${count}, 1fr)` }}>
        <span
          className={styles.pill}
          aria-hidden="true"
          style={{ width: `calc((100% - 8px) / ${count})`, transform: `translateX(${activeIndex * 100}%)` }}
        />
        {PYTHON_TAB_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            className={key === active ? styles.segmentActive : styles.segment}
            aria-current={key === active ? 'page' : undefined}
            onClick={() => onSelect(key)}
          >
            <span className={styles.glyph} aria-hidden="true">
              {SEGMENTS[key].glyph}
            </span>
            <span className={styles.label}>{SEGMENTS[key].label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
