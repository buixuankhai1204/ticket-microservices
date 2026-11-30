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
      className="flex flex-col items-start gap-2 rounded-md border border-red-700 bg-red-50 px-4 py-3 text-sm text-red-900"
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
