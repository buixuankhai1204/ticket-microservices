import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { connectAuth } from '@/shared/api/http';
import { createQueryClient } from '@/shared/api/queryClient';
import { sessionStore } from '@/shared/session/sessionStore';
import { ToastProvider } from '@/shared/ui/ToastProvider';

connectAuth({ token: sessionStore.token, rejected: sessionStore.rejected });

function clearWhenUserChanges(client: QueryClient): () => void {
  let userId = sessionStore.getState().session?.userId;
  return sessionStore.subscribe(() => {
    const next = sessionStore.getState().session?.userId;
    if (next !== userId) {
      userId = next;
      client.clear();
    }
  });
}

interface ProvidersProps {
  children: ReactNode;
  client?: QueryClient;
}

export function Providers({ children, client }: ProvidersProps) {
  const [queryClient] = useState(() => client ?? createQueryClient());

  useEffect(() => clearWhenUserChanges(queryClient), [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}
