import type { ComponentProps } from 'react';
import { cn } from './cn';
import { Field } from './Field';
import { fieldStyle } from './fieldStyle';

type TextFieldProps = ComponentProps<'input'> & {
  label: string;
  hint?: string;
  error?: string;
};

export function TextField({
  label,
  hint,
  error,
  className,
  ...props
}: TextFieldProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => (
        <input {...control} className={cn(fieldStyle, className)} {...props} />
      )}
    </Field>
  );
}
