import { Link, Navigate, useSearchParams } from 'react-router';
import { RegisterForm } from '@/features/auth/components/RegisterForm';
import { safeNext } from '@/shared/session/redirect';
import { useSession } from '@/shared/session/useSession';
import { PageHeading } from '@/shared/ui/PageHeading';
import { AccountShell } from './AccountShell';

export function RegisterPage() {
  const [params] = useSearchParams();
  const session = useSession();

  if (session) {
    return <Navigate to={safeNext(params.get('next'))} replace />;
  }

  return (
    <AccountShell>
      <PageHeading title="Create an account" />
      <RegisterForm />
      <p className="text-small">
        Already registered?{' '}
        <Link to={`/login?${params}`} className="font-medium underline">
          Sign in
        </Link>
      </p>
    </AccountShell>
  );
}
