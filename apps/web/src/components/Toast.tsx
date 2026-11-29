import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertIcon, CheckCircleIcon, XIcon } from './icons';

type Tone = 'info' | 'success' | 'error';
type Toast = { id: number; message: string; tone: Tone };
type ToastApi = { show: (message: string, tone?: Tone) => void };

const ToastContext = createContext<ToastApi>({ show: () => {} });

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

const LIFETIME_MS = { info: 4500, success: 4000, error: 7000 } as const;

/**
 * Short confirmations and failures. Two live regions: a polite one for
 * success and an assertive one for errors, so a failure is read out at once.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    (message: string, tone: Tone = 'success') => {
      const id = next.current++;
      setToasts((list) => [...list.filter((t) => t.message !== message).slice(-2), { id, message, tone }]);
      window.setTimeout(() => dismiss(id), LIFETIME_MS[tone]);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ show }), [show]);
  const render = (list: Toast[]) =>
    list.map((t) => (
      <li key={t.id} className={t.tone === 'error' ? 'toast toast--error' : 'toast'}>
        {t.tone === 'error' ? <AlertIcon size={18} /> : t.tone === 'success' ? <CheckCircleIcon size={18} /> : null}
        <span className="toast__text">{t.message}</span>
        <button type="button" className="toast__close" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
          <XIcon size={16} />
        </button>
      </li>
    ));

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts-host">
        <ul className="toasts" role="status" aria-live="polite">
          {render(toasts.filter((t) => t.tone !== 'error'))}
        </ul>
        <ul className="toasts toasts--alert" role="alert" aria-live="assertive">
          {render(toasts.filter((t) => t.tone === 'error'))}
        </ul>
      </div>
    </ToastContext.Provider>
  );
}
