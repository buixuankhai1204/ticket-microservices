import { Link, useLocation, useNavigate } from 'react-router';
import { loginPath, registerPath, safeNext } from '@/shared/session/redirect';
import { sessionStore } from '@/shared/session/sessionStore';
import { useSession } from '@/shared/session/useSession';
import { Button, buttonClass } from '@/shared/ui/Button';

export function AccountMenu() {
  const session = useSession();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();

  if (!session) {
    const onAccountPage = pathname === '/login' || pathname === '/register';
    const destination = onAccountPage
      ? safeNext(new URLSearchParams(search).get('next'))
      : `${pathname}${search}`;
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to={loginPath(destination)}
          className={buttonClass('outlineInverse')}
        >
          Sign in
        </Link>
        <Link to={registerPath(destination)} className={buttonClass('primary')}>
          Register
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link
        to="/profile"
        className="text-small break-all underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-chrome-ink"
      >
        {session.email}
      </Link>
      <Button
        variant="outlineInverse"
        onClick={() => {
          sessionStore.signOut();
          navigate('/');
        }}
      >
        Sign out
      </Button>
    </div>
  );
}
