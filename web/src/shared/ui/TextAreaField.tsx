import type { ComponentProps } from 'react';
import { cn } from './cn';
import { Field } from './Field';
import { fieldStyle } from './fieldStyle';

type TextAreaFieldProps = ComponentProps<'textarea'> & {
  label: string;
  hint?: string;
  error?: string;
};

export function TextAreaField({
  label,
  hint,
  error,
  className,
  ...props
}: TextAreaFieldProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => (
        <textarea
          rows={4}
          {...control}
          className={cn(fieldStyle, className)}
          {...props}
        />
      )}
    </Field>
  );
}
