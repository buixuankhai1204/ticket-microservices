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
      <div className="ml-auto">
        <Link
          to={loginPath(`${pathname}${search}`)}
          className={buttonClass('secondary')}
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="ml-auto flex flex-wrap items-center gap-3">
      <span className="text-sm break-all">{session.email}</span>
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
