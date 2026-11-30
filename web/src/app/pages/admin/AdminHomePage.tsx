import { PageHeading } from '@/shared/ui/PageHeading';

export function AdminHomePage() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Admin" />
      <p>
        Manage events, the catalog and stock, and look up users. Each service
        checks your access again.
      </p>
    </div>
  );
}
