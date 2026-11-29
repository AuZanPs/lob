import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router';
import { applyMode, readMode, watchSystemMode, type Mode } from '../lib/theme';
import { Button } from './Button';
import { LobMark, MoonIcon, SunIcon } from './icons';

/** The wordmark: Libre Caslon Text beside the ball-over-the-net mark. */
export function Wordmark({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <span className={`wordmark ${className}`} style={{ fontSize: size }}>
      <LobMark size={Math.round(size * 1.05)} className="wordmark__mark" />
      <span>Lob</span>
    </span>
  );
}

export function HomeLink({ size = 24, to = '/' }: { size?: number; to?: string }) {
  return (
    <Link to={to} className="brand-link" aria-label="Lob home">
      <Wordmark size={size} />
    </Link>
  );
}

type ModeApi = { mode: Mode; toggle: () => void };
const ModeContext = createContext<ModeApi>({ mode: 'light', toggle: () => {} });

export function ModeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>(() => readMode());
  // Until the visitor picks a mode, follow the system as it changes.
  useEffect(
    () =>
      watchSystemMode((next) => {
        applyMode(next);
        setMode(next);
      }),
    [],
  );
  const toggle = useCallback(() => {
    setMode((m) => {
      const next = m === 'dark' ? 'light' : 'dark';
      applyMode(next, true);
      return next;
    });
  }, []);
  const value = useMemo(() => ({ mode, toggle }), [mode, toggle]);
  return <ModeContext.Provider value={value}>{children}</ModeContext.Provider>;
}

export function useMode(): ModeApi {
  return useContext(ModeContext);
}

export function ThemeToggle() {
  const { mode, toggle } = useMode();
  const reduce = useReducedMotion();
  const dark = mode === 'dark';
  return (
    <Button
      variant="ghost"
      size="icon"
      shape="pill"
      onClick={toggle}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={mode}
          className="inline-flex"
          initial={reduce ? false : { rotate: -60, opacity: 0, scale: 0.8 }}
          animate={{ rotate: 0, opacity: 1, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { rotate: 60, opacity: 0, scale: 0.8 }}
          transition={{ duration: reduce ? 0 : 0.18 }}
        >
          {dark ? <SunIcon /> : <MoonIcon />}
        </motion.span>
      </AnimatePresence>
    </Button>
  );
}
