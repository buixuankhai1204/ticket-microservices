import { useId, useState, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useSuggestions } from '@/features/events/api/useSuggestions';
import { SuggestionText } from '@/features/events/components/SuggestionText';
import { Button } from '@/shared/ui/Button';
import { cn } from '@/shared/ui/cn';

const SUGGEST_FROM = 2;

export function HeaderSearch({ className }: { className?: string }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const id = useId();
  const listId = `${id}-list`;
  const onList = pathname === '/';
  const current = onList ? (new URLSearchParams(search).get('q') ?? '') : '';
  const [text, setText] = useState(current);
  const [shown, setShown] = useState(current);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  if (shown !== current) {
    setShown(current);
    setText(current);
    setOpen(false);
  }

  const query = text.trim();
  const expanded = open && query.length >= SUGGEST_FROM;
  const { events, loading } = useSuggestions(query, expanded);
  const options = events.length + 1;
  const optionId = (index: number) => `${id}-option-${index}`;

  const close = () => {
    setOpen(false);
    setActive(-1);
  };

  const showAll = () => {
    close();
    const params = new URLSearchParams(onList ? search : '');
    params.delete('offset');
    if (query) {
      params.set('q', query);
    } else {
      params.delete('q');
    }
    void navigate({ pathname: '/', search: params.toString() });
  };

  const choose = (index: number) => {
    const event = events[index];
    if (!event) {
      showAll();
      return;
    }
    close();
    setText(current);
    void navigate(`/events/${event.id}`);
  };

  const onKeyDown = (key: KeyboardEvent<HTMLInputElement>) => {
    if (key.key === 'ArrowDown' || key.key === 'ArrowUp') {
      key.preventDefault();
      if (!expanded) {
        setOpen(true);
        return;
      }
      const step = key.key === 'ArrowDown' ? 1 : -1;
      const from = active < 0 && step < 0 ? 0 : active;
      setActive((from + step + options) % options);
    } else if (key.key === 'Escape' && expanded) {
      key.preventDefault();
      key.stopPropagation();
      close();
    } else if (key.key === 'Enter' && expanded && active >= 0) {
      key.preventDefault();
      choose(active);
    }
  };

  const option = (index: number) => ({
    id: optionId(index),
    role: 'option' as const,
    'aria-selected': active === index,
    tabIndex: -1,
    onMouseDown: (pressed: { preventDefault: () => void }) =>
      pressed.preventDefault(),
    onMouseEnter: () => setActive(index),
    onClick: () => choose(index),
    className: cn(
      'flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left text-small',
      active === index && 'bg-primary-soft',
    ),
  });

  return (
    <search className={cn('relative block min-w-0', className)}>
      <form
        className="flex gap-1 rounded-card border border-chrome-line bg-chrome-raised p-1"
        onSubmit={(event) => {
          event.preventDefault();
          showAll();
        }}
      >
        <label htmlFor={id} className="sr-only">
          Search events
        </label>
        <input
          id={id}
          type="search"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            expanded && active >= 0 ? optionId(active) : undefined
          }
          autoComplete="off"
          value={text}
          onChange={(change) => {
            setText(change.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onBlur={close}
          onKeyDown={onKeyDown}
          placeholder="Search by event or venue"
          maxLength={100}
          className="min-h-10 w-full min-w-0 rounded-control bg-surface px-3 text-small text-ink focus-visible:outline-2 focus-visible:outline-focus"
        />
        <Button type="submit">Search</Button>
      </form>
      <div
        id={listId}
        role="listbox"
        aria-label="Suggestions"
        hidden={!expanded}
        className="absolute inset-x-0 top-full z-40 mt-1 overflow-hidden rounded-card border border-line bg-surface text-ink shadow-overlay"
      >
        {expanded && (
          <>
            {events.map((event, index) => (
              <div key={event.id} {...option(index)}>
                <SuggestionText event={event} />
              </div>
            ))}
            <div {...option(events.length)}>
              <span className="font-medium text-primary-hover">
                All results for “{query}”
              </span>
            </div>
          </>
        )}
      </div>
      <output className="sr-only">
        {expanded &&
          (loading
            ? 'Loading suggestions'
            : `${events.length} ${events.length === 1 ? 'suggestion' : 'suggestions'}`)}
      </output>
    </search>
  );
}
