import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { loginPath } from '@/shared/session/redirect';
import { sessionStore } from '@/shared/session/sessionStore';

export function useExpiryRedirect(): void {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();

  useEffect(
    () =>
      sessionStore.onExpired(() => {
        navigate(loginPath(`${pathname}${search}`), { replace: true });
      }),
    [navigate, pathname, search],
  );
}
