export type Mode = 'light' | 'dark';

const KEY = 'lob-mode';

export function readMode(): Mode {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* storage blocked: fall back to the system */
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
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
