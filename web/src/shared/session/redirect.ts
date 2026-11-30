export function loginPath(next: string): string {
  return `/login?${new URLSearchParams({ next })}`;
}

export function registerPath(next: string): string {
  return `/register?${new URLSearchParams({ next })}`;
}

export function safeNext(next: string | null): string {
  if (!next?.startsWith('/')) {
    return '/';
  }
  const url = new URL(next, window.location.origin);
  const leaves =
    url.origin !== window.location.origin || url.pathname.startsWith('//');
  if (leaves || url.pathname === '/login' || url.pathname === '/register') {
    return '/';
  }
  return `${url.pathname}${url.search}${url.hash}`;
}
