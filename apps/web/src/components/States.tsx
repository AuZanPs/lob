import type { CSSProperties } from 'react';
import type { ReactNode } from 'react';
import { errorMessage } from '../lib/api';
import { Button } from './Button';
import { AlertIcon } from './icons';

export function Skeleton({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return <span className={`skeleton ${className}`} style={style} aria-hidden="true" />;
}

/** A few quiet bars where a page's content will land. */
export function PageSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="grid gap-4 py-8" role="status" aria-label="Loading">
      <Skeleton className="h-8 w-2/5" />
      <Skeleton className="h-4 w-3/5" />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
  center,
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  center?: boolean;
}) {
  return (
    <div className={center ? 'state state--center' : 'state'}>
      {title ? <p className="state__title">{title}</p> : null}
      <p className="state__text">{children}</p>
      {action}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title = 'This did not load',
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <div className="state" role="alert">
      <p className="state__title inline-flex items-center gap-2">
        <AlertIcon className="text-error" />
        {title}
      </p>
      <p className="state__text">{errorMessage(error)}</p>
      {onRetry ? (
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
