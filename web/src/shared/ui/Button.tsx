import type { ComponentProps } from 'react';
import { cn } from './cn';

const variants = {
  primary: 'bg-indigo-700 text-white hover:bg-indigo-800',
  secondary:
    'border border-slate-300 bg-white text-slate-900 hover:bg-slate-100',
  danger: 'bg-red-700 text-white hover:bg-red-800',
  ghost: 'text-indigo-800 hover:bg-indigo-50',
  inverse:
    'bg-white text-brand-950 hover:bg-brand-50 focus-visible:outline-white',
  outlineInverse:
    'border border-white/50 text-white hover:bg-white/10 focus-visible:outline-white',
} as const;

export type ButtonVariant = keyof typeof variants;

export function buttonClass(
  variant: ButtonVariant = 'primary',
  className?: string,
): string {
  return cn(
    'inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700',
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
