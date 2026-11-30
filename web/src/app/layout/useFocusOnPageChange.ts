import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

export function useFocusOnPageChange<T extends HTMLElement>() {
  const { pathname } = useLocation();
  const content = useRef<T>(null);
  const shown = useRef(pathname);

  useEffect(() => {
    if (shown.current !== pathname) {
      shown.current = pathname;
      content.current?.focus({ preventScroll: true });
    }
  }, [pathname]);

  return content;
}
