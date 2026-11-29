import type { ComponentPropsWithoutRef, ReactNode, Ref } from 'react';
import { Link, type LinkProps } from 'react-router';
import { tv, type VariantProps } from 'tailwind-variants';

/* Bukulist's button: 44px by default (48 large, 36 compact), an 8px corner
   in the app and a pill on public pages. Ink fills the primary action; the
   hero's optic yellow is its own variant and stays rare. Hover
   only where a fine pointer can hover; a press settles to 0.97. */
export const button = tv({
  base: [
    'relative inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap select-none no-underline',
    '[&_svg]:pointer-events-none [&_svg]:shrink-0',
    'transition-[background-color,color,box-shadow,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]',
    'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]',
    'disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50',
    'data-[pending=true]:cursor-progress data-[pending=true]:!opacity-100',
  ],
  variants: {
    variant: {
      primary: 'bg-action text-on-action hover:bg-action-strong active:bg-action-pressed',
      secondary:
        'bg-control text-ink shadow-[inset_0_0_0_1px_var(--line)] hover:bg-selection active:bg-selection',
      outline:
        'bg-transparent text-ink shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-control active:bg-selection',
      ghost: 'bg-transparent text-ink hover:bg-control active:bg-selection',
      quiet: 'bg-transparent text-muted hover:bg-control hover:text-ink active:bg-selection',
      danger:
        'bg-transparent text-error shadow-[inset_0_0_0_1px_var(--error)] hover:bg-[var(--error-soft)] active:bg-[var(--error-soft)]',
      lob: 'bg-lob text-on-lob shadow-[inset_0_0_0_1px_var(--accent-lob-edge)] hover:bg-lob-strong active:bg-lob-pressed',
    },
    size: {
      sm: 'min-h-9 px-3 text-sm [&_svg]:size-4',
      md: 'min-h-11 px-4 text-sm [&_svg]:size-[18px]',
      lg: 'min-h-12 px-5 text-[15px] [&_svg]:size-5',
      xl: 'min-h-[52px] px-7 text-base [&_svg]:size-5',
      icon: 'size-11 [&_svg]:size-[22px]',
      'icon-sm': 'size-9 [&_svg]:size-[18px]',
    },
    shape: {
      control: 'rounded-[var(--radius-button)]',
      pill: 'rounded-full',
    },
    block: { true: 'w-full' },
  },
  compoundVariants: [
    // A 36px button still offers a 44px target.
    {
      size: ['sm', 'icon-sm'],
      class: "after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
    },
  ],
  defaultVariants: { variant: 'secondary', size: 'md', shape: 'control' },
});

export type ButtonVariants = VariantProps<typeof button>;

type ButtonProps = ComponentPropsWithoutRef<'button'> &
  ButtonVariants & { pending?: boolean; ref?: Ref<HTMLButtonElement> };

export function Button({
  variant,
  size,
  shape,
  block,
  pending = false,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={button({ variant, size, shape, block, class: className })}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      data-pending={pending || undefined}
      {...rest}
    >
      {pending ? <Spinner /> : null}
      {children}
    </button>
  );
}

type ButtonLinkProps = LinkProps & ButtonVariants & { children: ReactNode };

export function ButtonLink({ variant, size, shape, block, className, ...rest }: ButtonLinkProps) {
  return (
    <Link
      className={button({ variant, size, shape, block, class: className as string | undefined })}
      {...rest}
    />
  );
}

type ButtonAnchorProps = ComponentPropsWithoutRef<'a'> & ButtonVariants;

export function ButtonAnchor({ variant, size, shape, block, className, ...rest }: ButtonAnchorProps) {
  return <a className={button({ variant, size, shape, block, class: className })} {...rest} />;
}

/* Filter chips and toggles (Bukulist's `.chip`): 36px, an 8px corner, ink
   when pressed. The `after` box stretches the touch target to 44px. */
export const chip = tv({
  base: [
    'relative inline-flex min-h-9 flex-none items-center justify-center gap-1.5 rounded-[var(--radius-chip)] px-3 text-sm font-medium whitespace-nowrap select-none',
    "after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
    'bg-control text-muted hover:bg-selection hover:text-ink',
    'transition-[background-color,color,transform] duration-150 active:scale-[0.97]',
    'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]',
    'aria-pressed:bg-action aria-pressed:text-on-action aria-pressed:hover:bg-action-strong aria-pressed:hover:text-on-action',
    'aria-selected:bg-action aria-selected:text-on-action',
    'disabled:pointer-events-none disabled:opacity-50',
    '[&_svg]:size-4',
  ],
  variants: {
    size: {
      md: '',
      lg: 'min-h-11 px-4 text-sm after:inset-y-0',
    },
  },
  defaultVariants: { size: 'md' },
});

export const badge = tv({
  base: 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs leading-5 font-semibold whitespace-nowrap',
  variants: {
    tone: {
      neutral: 'bg-control text-muted',
      ink: 'bg-action text-on-action',
      outline: 'shadow-[inset_0_0_0_1px_var(--line-strong)] text-ink',
      success: 'bg-[var(--success-soft)] text-success',
      warn: 'bg-[var(--warning-bg)] text-[var(--warning-ink)]',
      error: 'bg-[var(--error-soft)] text-error',
    },
  },
  defaultVariants: { tone: 'neutral' },
});

export function Badge({
  tone,
  className,
  children,
}: VariantProps<typeof badge> & { className?: string; children: ReactNode }) {
  return <span className={badge({ tone, class: className })}>{children}</span>;
}

export function Spinner({ size = 16, label }: { size?: number; label?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      className="lob-spin"
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
