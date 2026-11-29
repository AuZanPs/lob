import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './Button';
import { XIcon } from './icons';

/**
 * A modal on the native <dialog>: `showModal()` makes the rest of the page
 * inert, so focus stays inside, Escape closes it, and focus returns to the
 * control that opened it. `side` turns it into a sheet from that edge; on a
 * phone every dialog rises from the bottom.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  side,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  side?: 'right' | 'left';
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      const opener = document.activeElement as HTMLElement | null;
      el.showModal();
      return () => {
        if (el.open) el.close();
        opener?.focus?.();
      };
    }
    if (!open && el.open) el.close();
    return undefined;
  }, [open]);

  const classes = [
    'dialog',
    side ? 'dialog--sheet' : '',
    side === 'left' ? 'dialog--left' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <dialog
      ref={ref}
      className={classes}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onCloseRef.current();
      }}
      onClick={(e) => {
        // A press on the backdrop lands on the <dialog> itself.
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
    >
      {open ? (
        <>
          <div className="dialog__head">
            <h2 id={titleId} className="dialog__title">
              {title}
            </h2>
            <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
              <XIcon />
            </Button>
          </div>
          {description ? (
            <p id={descId} className="dialog__desc">
              {description}
            </p>
          ) : null}
          <div className="dialog__body">{children}</div>
          {footer ? <div className="dialog__foot">{footer}</div> : null}
        </>
      ) : null}
    </dialog>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Keep it',
  pending,
  error,
  danger = true,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  pending?: boolean;
  error?: string | null;
  danger?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} pending={pending}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
