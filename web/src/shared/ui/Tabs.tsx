import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { cn } from './cn';

interface Tab {
  value: string;
  label: string;
  content: ReactNode;
}

interface TabsProps {
  label: string;
  tabs: readonly Tab[];
  value: string;
  onChange: (value: string) => void;
}

export function Tabs({ label, tabs, value, onChange }: TabsProps) {
  const id = useId();
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const selected = Math.max(
    tabs.findIndex((tab) => tab.value === value),
    0,
  );
  const current = tabs[selected]?.value;
  const [opened, setOpened] = useState<string[]>([]);

  if (current !== undefined && !opened.includes(current)) {
    setOpened([...opened, current]);
  }

  const move = (event: KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowLeft: selected - 1,
      ArrowRight: selected + 1,
      Home: 0,
      End: tabs.length - 1,
    };
    const step = steps[event.key];
    if (step === undefined) {
      return;
    }
    event.preventDefault();
    const next = tabs[(step + tabs.length) % tabs.length];
    if (next) {
      buttons.current.get(next.value)?.focus();
      onChange(next.value);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        role="tablist"
        aria-label={label}
        className="flex gap-1 overflow-x-auto border-b border-line"
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.value}
            ref={(button) => {
              if (button) {
                buttons.current.set(tab.value, button);
              }
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${tab.value}`}
            aria-controls={`${id}-panel-${tab.value}`}
            aria-selected={index === selected}
            tabIndex={index === selected ? 0 : -1}
            className={cn(
              'min-h-10 border-b-2 px-4 text-small font-medium whitespace-nowrap transition-colors duration-(--duration-fast) ease-standard focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
              index === selected
                ? 'border-primary text-primary'
                : 'border-transparent text-ink-muted hover:text-ink',
            )}
            onClick={() => onChange(tab.value)}
            onKeyDown={move}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab, index) => (
        <div
          key={tab.value}
          role="tabpanel"
          id={`${id}-panel-${tab.value}`}
          aria-labelledby={`${id}-tab-${tab.value}`}
          hidden={index !== selected}
        >
          {opened.includes(tab.value) && tab.content}
        </div>
      ))}
    </div>
  );
}
