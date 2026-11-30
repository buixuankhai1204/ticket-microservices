import { isRouteErrorResponse, useRouteError } from 'react-router';
import { Button } from '@/shared/ui/Button';
import { PageHeading } from '@/shared/ui/PageHeading';
import { NotFoundPage } from '../pages/NotFoundPage';

export function RouteError() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) {
    return <NotFoundPage />;
  }

  return (
    <div role="alert" className="flex flex-col items-start gap-3 p-4">
      <PageHeading title="This page failed to load" />
      <p>Reload the page. If it keeps failing, try again later.</p>
      <Button onClick={() => window.location.reload()}>Reload</Button>
    </div>
  );
}
