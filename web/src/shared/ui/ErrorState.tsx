import { ApiError, describeError } from '../api/errors';
import { Button } from './Button';

interface ErrorStateProps {
  error: unknown;
  message?: string;
  onRetry?: () => void;
}

export function ErrorState({ error, message, onRetry }: ErrorStateProps) {
  const requestId = error instanceof ApiError ? error.requestId : null;

  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-2 rounded-control border border-danger bg-danger-soft px-4 py-3 text-small text-danger-ink"
    >
      <p className="font-medium">{message ?? describeError(error)}</p>
      {requestId && (
        <p className="break-all">
          Request ID: <code>{requestId}</code>
        </p>
      )}
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
