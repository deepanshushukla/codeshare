import type { PythonTabsState } from './usePythonTabsQueryParam';
import styles from './TabBar.module.scss';

const LABELS: Record<keyof PythonTabsState, string> = {
  mainPy: 'main.py',
  packages: 'Packages',
  console: 'Console',
  output: 'Output',
};

// Same markup as ReactTabBar; see its comments for the Alt+N badge.
export default function PythonTabBar({
  tabs,
  toggleTab,
}: {
  tabs: PythonTabsState;
  toggleTab: (key: keyof PythonTabsState) => void;
}) {
  return (
    <div className={styles.bar}>
      {(Object.keys(LABELS) as (keyof PythonTabsState)[]).map((key, index) => (
        <button
          key={key}
          className={tabs[key] ? styles.active : styles.tab}
          onClick={() => toggleTab(key)}
          title={key === 'packages' ? `requirements.txt: packages to install · Alt+${index + 1}` : `Alt+${index + 1}`}
          aria-keyshortcuts={`Alt+${index + 1}`}
        >
          <span className={styles.key} aria-hidden="true">
            {index + 1}
          </span>
          {LABELS[key]}
        </button>
      ))}
    </div>
  );
}
