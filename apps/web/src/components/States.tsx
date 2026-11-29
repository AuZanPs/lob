import type { CSSProperties, ReactNode } from 'react';
import { errorMessage, isApiError } from '../lib/api';
import { Button } from './Button';
import { AlertIcon } from './icons';

export function Skeleton({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return <span className={`skeleton ${className}`} style={style} aria-hidden="true" />;
}

/** A page head (title and one line) over rows, the shape most screens land in. */
export function PageSkeleton({ rows = 4, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div className="grid gap-6 py-6" role="status" aria-label={label}>
      <div className="grid gap-2">
        <Skeleton className="h-8 w-56 max-w-[70%]" />
        <Skeleton className="h-4 w-80 max-w-[90%]" />
      </div>
      <div className="grid gap-2">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    </div>
  );
}

/** Rows of a divided list: a short and a long line, then a value on the right. */
export function RowsSkeleton({ rows = 3, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div className="grid border-t border-line" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex min-h-[72px] items-center gap-4 border-b border-line py-3">
          <Skeleton className="h-12 w-14 flex-none" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3.5 w-1/3" />
          </div>
          <Skeleton className="h-6 w-20 flex-none" />
        </div>
      ))}
    </div>
  );
}

/** One sentence and, at most, one action. */
export function EmptyState({
  title,
  children,
  action,
  center,
  boxed,
  icon,
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  center?: boolean;
  boxed?: boolean;
  icon?: ReactNode;
}) {
  const cls = ['state', center ? 'state--center' : '', boxed ? 'state--boxed' : ''].filter(Boolean).join(' ');
  return (
    <div className={cls}>
      {icon ? <span className="state__icon">{icon}</span> : null}
      <div className="state__head">
        {title ? <p className="state__title">{title}</p> : null}
        <p className="state__text">{children}</p>
      </div>
      {action}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title,
  retrying,
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
  retrying?: boolean;
}) {
  const offline = isApiError(error, 'network');
  return (
    <div className="state" role="alert">
      <div className="state__head">
        <p className="state__title inline-flex items-center gap-2">
          <AlertIcon className="text-error" />
          {title ?? (offline ? 'You seem to be offline' : 'This did not load')}
        </p>
        <p className="state__text">{errorMessage(error)}</p>
      </div>
      {onRetry ? (
        <Button variant="outline" onClick={onRetry} pending={retrying}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/** The ticket page: a receipt on the left, a heading and actions beside it. */
export function TicketPageSkeleton() {
  return (
    <div className="ticket-page" role="status" aria-label="Loading the booking">
      <Skeleton className="h-[520px] w-full max-w-[420px]" />
      <div className="grid content-start gap-4">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="mt-4 h-12 w-full max-w-sm" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  );
}
