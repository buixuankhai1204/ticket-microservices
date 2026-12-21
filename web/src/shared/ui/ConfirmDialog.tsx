import * as Dialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { Button } from './Button';
import { useReturnFocus } from './useReturnFocus';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  dismissLabel: string;
  busy?: boolean;
  confirmDisabled?: boolean;
  children?: ReactNode;
  onConfirm: () => void;
  onDismiss: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  dismissLabel,
  busy = false,
  confirmDisabled = false,
  children,
  onConfirm,
  onDismiss,
}: ConfirmDialogProps) {
  const returnFocus = useReturnFocus();

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) {
          onDismiss();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-scrim" />
        <Dialog.Content
          className="fixed top-1/2 left-1/2 max-h-[calc(100vh-2rem)] w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-card bg-surface p-5 shadow-overlay"
          {...returnFocus}
        >
          <Dialog.Title className="text-title font-semibold">
            {title}
          </Dialog.Title>
          <Dialog.Description className="mt-2 text-small text-ink">
            {description}
          </Dialog.Description>
          {children}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="secondary" disabled={busy}>
                {dismissLabel}
              </Button>
            </Dialog.Close>
            <Button
              variant="danger"
              disabled={busy || confirmDisabled}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
