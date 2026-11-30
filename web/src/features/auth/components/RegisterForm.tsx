import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';
import { PasswordField } from '@/shared/ui/PasswordField';
import { Notice } from '@/shared/ui/Notice';
import { TextField } from '@/shared/ui/TextField';
import { useCreateAccount } from '../api/auth';

const PASSWORD_RULE = 'Use 8 to 128 characters.';

const schema = z.object({
  email: z.string().trim().pipe(z.email('Enter a valid email address.')),
  password: z.string().refine((value) => {
    const characters = [...value].length;
    return characters >= 8 && characters <= 128;
  }, PASSWORD_RULE),
});

export function RegisterForm() {
  const createAccount = useCreateAccount();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });

  if (createAccount.data && !createAccount.data.signedIn) {
    return (
      <Notice tone="success">
        Your account was created, but signing in did not work. Use Sign in to
        continue.
      </Notice>
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={handleSubmit((values) => createAccount.mutate(values))}
    >
      {createAccount.error && <ErrorState error={createAccount.error} />}
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        required
        {...register('email')}
      />
      <PasswordField
        label="Password"
        autoComplete="new-password"
        hint={PASSWORD_RULE}
        error={errors.password?.message}
        required
        {...register('password')}
      />
      <Button type="submit" disabled={createAccount.isPending}>
        {createAccount.isPending ? 'Creating account…' : 'Create account'}
      </Button>
    </form>
  );
}
