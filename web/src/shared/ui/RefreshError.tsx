import { ErrorState } from './ErrorState';

interface RefreshErrorProps {
  what: string;
  error: unknown;
  onRetry: () => void;
}

export function RefreshError({ what, error, onRetry }: RefreshErrorProps) {
  return (
    <ErrorState
      error={error}
      message={`${what} could not be refreshed and may be out of date.`}
      onRetry={onRetry}
    />
  );
}
