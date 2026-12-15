import { useRef } from 'react';

export function useReturnFocus() {
  const opener = useRef<Element | null>(null);
  const surrounding = useRef<Element | null>(null);

  return {
    onOpenAutoFocus: () => {
      opener.current = document.activeElement;
      surrounding.current = opener.current?.closest('[role="dialog"]') ?? null;
    },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      const target =
        [opener.current, surrounding.current].find(
          (element) => element?.isConnected,
        ) ?? document.querySelector('main');
      if (target instanceof HTMLElement) {
        target.focus();
      }
    },
  };
}
