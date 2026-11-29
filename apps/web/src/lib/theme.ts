export type Mode = 'light' | 'dark';

const KEY = 'lob-mode';
const QUERY = '(prefers-color-scheme: dark)';

/** The choice the visitor made with the toggle, if any. */
export function savedMode(): Mode | null {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* storage blocked: there is no saved choice */
  }
  return null;
}

export function systemMode(): Mode {
  return window.matchMedia?.(QUERY).matches ? 'dark' : 'light';
}

export function readMode(): Mode {
  return savedMode() ?? systemMode();
}

/** Follows the system setting while the visitor has not picked a mode. */
export function watchSystemMode(onChange: (mode: Mode) => void): () => void {
  const mql = window.matchMedia?.(QUERY);
  if (!mql) return () => {};
  const listener = () => {
    if (savedMode() === null) onChange(mql.matches ? 'dark' : 'light');
  };
  mql.addEventListener('change', listener);
  return () => mql.removeEventListener('change', listener);
}

export function applyMode(mode: Mode, persist = false): void {
  const root = document.documentElement;
  root.setAttribute('data-mode', mode);
  root.classList.toggle('dark', mode === 'dark');
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.setAttribute('content', mode === 'dark' ? '#111316' : '#FFFFFF');
  }
  if (persist) {
    try {
      localStorage.setItem(KEY, mode);
    } catch {
      /* the mode still applies for this page */
    }
  }
}
