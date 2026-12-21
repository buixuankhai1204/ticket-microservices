import type { ComponentProps } from 'react';
import { cn } from './cn';

const variants = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover',
  secondary:
    'border border-line-strong bg-surface text-ink hover:bg-surface-muted',
  danger: 'bg-danger text-on-danger hover:bg-danger-hover',
  ghost: 'text-primary hover:bg-primary-soft',
  inverse:
    'bg-surface text-chrome hover:bg-primary-soft focus-visible:outline-chrome-ink',
  outlineInverse:
    'border border-chrome-ink/50 text-chrome-ink hover:bg-chrome-ink/10 focus-visible:outline-chrome-ink',
} as const;

export type ButtonVariant = keyof typeof variants;

export function buttonClass(
  variant: ButtonVariant = 'primary',
  className?: string,
): string {
  return cn(
    'inline-flex min-h-10 items-center justify-center gap-2 rounded-control px-4 py-2 text-small font-medium transition-colors duration-(--duration-fast) ease-standard',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
    'disabled:cursor-not-allowed disabled:opacity-60',
    variants[variant],
    className,
  );
}

export function Button({
  variant,
  className,
  type = 'button',
  ...props
}: ComponentProps<'button'> & { variant?: ButtonVariant }) {
  return (
    <button
      type={type}
      className={buttonClass(variant, className)}
      {...props}
    />
  );
}
