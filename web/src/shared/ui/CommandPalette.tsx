import * as Dialog from '@radix-ui/react-dialog';
import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { cn } from './cn';
import { useReturnFocus } from './useReturnFocus';

export interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
}

export interface PaletteGroup {
  heading: string;
  items: PaletteItem[];
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  placeholder: string;
  query: string;
  onQueryChange: (query: string) => void;
  groups: PaletteGroup[];
  onChoose: (groupHeading: string, item: PaletteItem) => void;
  status?: ReactNode;
  focusAfterChoice?: RefObject<HTMLElement | null>;
}

export function CommandPalette({
  open,
  onOpenChange,
  title,
  placeholder,
  query,
  onQueryChange,
  groups,
  onChoose,
  status,
  focusAfterChoice,
}: CommandPaletteProps) {
  const id = useId();
  const returnFocus = useReturnFocus();
  const chosen = useRef(false);
  const [active, setActive] = useState(0);
  const flat = groups.flatMap((group) =>
    group.items.map((item) => ({ heading: group.heading, item })),
  );
  const current = Math.min(active, Math.max(flat.length - 1, 0));
  const optionId = (index: number) => `${id}-option-${index}`;

  const choose = (index: number) => {
    const entry = flat[index];
    if (entry) {
      chosen.current = true;
      onChoose(entry.heading, entry.item);
    }
  };

  const onKeyDown = (key: KeyboardEvent<HTMLInputElement>) => {
    if (key.key === 'ArrowDown' || key.key === 'ArrowUp') {
      key.preventDefault();
      if (flat.length > 0) {
        const step = key.key === 'ArrowDown' ? 1 : -1;
        setActive((current + step + flat.length) % flat.length);
      }
    } else if (key.key === 'Enter' && flat.length > 0) {
      key.preventDefault();
      choose(current);
    }
  };

  const starts = groups.map((_, groupIndex) =>
    groups
      .slice(0, groupIndex)
      .reduce((count, group) => count + group.items.length, 0),
  );

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[10vh] left-1/2 z-50 flex max-h-[70vh] w-[min(36rem,calc(100vw-2rem))] -translate-x-1/2 flex-col overflow-hidden rounded-panel bg-surface text-ink shadow-overlay"
          onOpenAutoFocus={() => {
            chosen.current = false;
            returnFocus.onOpenAutoFocus();
          }}
          onCloseAutoFocus={(event) => {
            if (!chosen.current) {
              returnFocus.onCloseAutoFocus(event);
              return;
            }
            event.preventDefault();
            focusAfterChoice?.current?.focus({ preventScroll: true });
          }}
        >
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          <input
            type="text"
            role="combobox"
            aria-label={title}
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={
              flat.length > 0 ? optionId(current) : undefined
            }
            autoComplete="off"
            value={query}
            onChange={(change) => {
              onQueryChange(change.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            maxLength={100}
            className="min-h-12 w-full border-b border-line px-4 text-body focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
          />
          <div
            id={`${id}-list`}
            role="listbox"
            aria-label={title}
            className="flex-1 overflow-y-auto py-2"
          >
            {groups.map((group, groupIndex) => (
              <div
                key={group.heading}
                role="group"
                aria-label={group.heading}
                className="flex flex-col"
              >
                <p
                  aria-hidden="true"
                  className="px-4 py-1 text-caption font-semibold tracking-wide text-ink-muted uppercase"
                >
                  {group.heading}
                </p>
                {group.items.map((item, itemIndex) => {
                  const position = (starts[groupIndex] ?? 0) + itemIndex;
                  return (
                    <div
                      key={item.id}
                      id={optionId(position)}
                      role="option"
                      aria-selected={current === position}
                      tabIndex={-1}
                      onMouseEnter={() => setActive(position)}
                      onClick={() => choose(position)}
                      className={cn(
                        'flex cursor-pointer items-baseline justify-between gap-3 px-4 py-2 text-small',
                        current === position && 'bg-primary-soft',
                      )}
                    >
                      <span className="min-w-0 truncate font-medium">
                        {item.label}
                      </span>
                      {item.hint && (
                        <span className="shrink-0 text-caption text-ink-muted">
                          {item.hint}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          {status && (
            <output className="block border-t border-line px-4 py-2 text-small text-ink-muted">
              {status}
            </output>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
