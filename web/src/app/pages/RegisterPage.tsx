import { Link, Navigate, useSearchParams } from 'react-router';
import { RegisterForm } from '@/features/auth/components/RegisterForm';
import { safeNext } from '@/shared/session/redirect';
import { useSession } from '@/shared/session/useSession';
import { PageHeading } from '@/shared/ui/PageHeading';

export function RegisterPage() {
  const [params] = useSearchParams();
  const session = useSession();

  if (session) {
    return <Navigate to={safeNext(params.get('next'))} replace />;
  }

  return (
    <div className="mx-auto flex max-w-sm flex-col gap-4">
      <PageHeading title="Create an account" />
      <RegisterForm />
      <p className="text-sm">
        Already registered?{' '}
        <Link to={`/login?${params}`} className="font-medium underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
