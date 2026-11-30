import { Link, useLocation, useNavigate } from 'react-router';
import { loginPath } from '@/shared/session/redirect';
import { sessionStore } from '@/shared/session/sessionStore';
import { useSession } from '@/shared/session/useSession';
import { Button, buttonClass } from '@/shared/ui/Button';

export function AccountMenu() {
  const session = useSession();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();

  if (!session) {
    return (
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Link
          to={loginPath(`${pathname}${search}`)}
          className={buttonClass('secondary')}
        >
          Sign in
        </Link>
        <Link to="/register" className={buttonClass('primary')}>
          Register
        </Link>
      </div>
    );
  }

  return (
    <div className="ml-auto flex flex-wrap items-center gap-3">
      <Link to="/profile" className="text-sm break-all underline">
        {session.email}
      </Link>
      <Button
        variant="secondary"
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
