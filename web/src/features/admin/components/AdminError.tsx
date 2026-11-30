import { hasStatus } from '@/shared/api/errors';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';

interface AdminErrorProps {
  error: unknown;
  message?: string;
  onRetry?: () => void;
}

export function AdminError({ error, message, onRetry }: AdminErrorProps) {
  if (hasStatus(error, 403)) {
    return <NoAccess />;
  }
  return <ErrorState error={error} message={message} onRetry={onRetry} />;
}
