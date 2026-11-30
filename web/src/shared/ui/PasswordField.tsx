import { useState, type ComponentProps } from 'react';
import { Button } from './Button';
import { Field } from './Field';
import { fieldStyle } from './fieldStyle';

type PasswordFieldProps = Omit<ComponentProps<'input'>, 'type'> & {
  label: string;
  hint?: string;
  error?: string;
};

export function PasswordField({
  label,
  hint,
  error,
  ...props
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => (
        <div className="flex gap-2">
          <input
            {...control}
            {...props}
            type={visible ? 'text' : 'password'}
            autoCapitalize="off"
            spellCheck={false}
            className={fieldStyle}
          />
          <Button
            variant="secondary"
            aria-controls={control.id}
            onClick={() => setVisible(!visible)}
          >
            {visible ? 'Hide' : 'Show'}
            <span className="sr-only"> password</span>
          </Button>
        </div>
      )}
    </Field>
  );
}
