import { Link } from 'react-router';
import { buttonClass } from '@/shared/ui/Button';
import { PageHeading } from '@/shared/ui/PageHeading';

export function NotFoundPage() {
  return (
    <div className="flex flex-col items-start gap-4">
      <PageHeading title="Page not found" />
      <p>There is nothing at this address.</p>
      <Link to="/" className={buttonClass()}>
        Browse events
      </Link>
    </div>
  );
}
