import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

// Python rooms' pane set, kept in `?selectedTabs=` like the Web and React
// rooms' (see useTabsQueryParam / useReactTabsQueryParam for the reasoning).
export type PythonTabsState = {
  mainPy: boolean;
  packages: boolean;
  console: boolean;
  output: boolean;
};

// Packages is open by default so people see where packages go.
export const DEFAULT_PYTHON_TABS: PythonTabsState = {
  mainPy: true,
  packages: true,
  console: true,
  output: false,
};

export const PYTHON_TAB_KEYS = Object.keys(DEFAULT_PYTHON_TABS) as (keyof PythonTabsState)[];

function parseSelectedTabs(value: string | null): PythonTabsState {
  if (!value) return { ...DEFAULT_PYTHON_TABS };
  const requested = new Set(value.split(',').filter((key) => (PYTHON_TAB_KEYS as string[]).includes(key)));
  if (requested.size === 0) return { ...DEFAULT_PYTHON_TABS };
  const tabs = {} as PythonTabsState;
  for (const key of PYTHON_TAB_KEYS) tabs[key] = requested.has(key);
  return tabs;
}

function buildSearch(currentSearch: string, serialized: string): string {
  const others = new URLSearchParams(currentSearch);
  others.delete('selectedTabs');
  const rest = others.toString();
  const parts = [serialized ? `selectedTabs=${serialized}` : '', rest].filter(Boolean);
  return parts.length ? `?${parts.join('&')}` : '';
}

export function usePythonTabsQueryParam(): {
  tabs: PythonTabsState;
  toggleTab: (key: keyof PythonTabsState) => void;
} {
  const location = useLocation();
  const navigate = useNavigate();
  const [tabs, setTabsState] = useState<PythonTabsState>(() =>
    parseSelectedTabs(new URLSearchParams(location.search).get('selectedTabs')),
  );

  const setTabs = useCallback(
    (next: PythonTabsState) => {
      setTabsState(next);
      const serialized = PYTHON_TAB_KEYS.filter((key) => next[key]).join(',');
      navigate({ pathname: location.pathname, search: buildSearch(location.search, serialized) }, { replace: true });
    },
    [location.pathname, location.search, navigate],
  );

  const toggleTab = useCallback(
    (key: keyof PythonTabsState) => {
      const openCount = PYTHON_TAB_KEYS.filter((k) => tabs[k]).length;
      if (tabs[key] && openCount === 1) return; // refuse to close the last open pane
      setTabs({ ...tabs, [key]: !tabs[key] });
    },
    [tabs, setTabs],
  );

  // Alt+1-4 toggles the panes, in PYTHON_TAB_KEYS order.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.altKey && /^Digit[1-4]$/.test(e.code)) {
        e.preventDefault();
        toggleTab(PYTHON_TAB_KEYS[+e.code.slice(5) - 1]);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleTab]);

  return { tabs, toggleTab };
}
