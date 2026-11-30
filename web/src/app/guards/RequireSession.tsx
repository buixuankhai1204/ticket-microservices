import { useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { loginPath } from '@/shared/session/redirect';
import { useSessionState } from '@/shared/session/useSession';

export function RequireSession() {
  const { session, endedBy } = useSessionState();
  const { pathname, search } = useLocation();
  const [enteredSignedIn] = useState(session !== null);

  if (!session) {
    const signedOutHere = enteredSignedIn && endedBy === 'signed_out';
    return (
      <Navigate
        to={signedOutHere ? '/' : loginPath(`${pathname}${search}`)}
        replace
      />
    );
  }
  return <Outlet key={session.userId} />;
}
