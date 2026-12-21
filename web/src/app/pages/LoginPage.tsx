import { Link, Navigate, useSearchParams } from 'react-router';
import { LoginForm } from '@/features/auth/components/LoginForm';
import { safeNext } from '@/shared/session/redirect';
import { useSessionState } from '@/shared/session/useSession';
import { Notice } from '@/shared/ui/Notice';
import { PageHeading } from '@/shared/ui/PageHeading';
import { AccountShell } from './AccountShell';

export function LoginPage() {
  const [params] = useSearchParams();
  const { session, endedBy } = useSessionState();

  if (session) {
    return <Navigate to={safeNext(params.get('next'))} replace />;
  }

  return (
    <AccountShell>
      <PageHeading title="Sign in" />
      {endedBy === 'expired' && (
        <Notice tone="warning">
          Your session ended. Sign in again to continue.
        </Notice>
      )}
      <LoginForm />
      <p className="text-small">
        New here?{' '}
        <Link to={`/register?${params}`} className="font-medium underline">
          Create an account
        </Link>
      </p>
    </AccountShell>
  );
}
