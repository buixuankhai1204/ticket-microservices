import { useId, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Button } from '@/shared/ui/Button';
import { cn } from '@/shared/ui/cn';

export function HeaderSearch({ className }: { className?: string }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const id = useId();
  const onList = pathname === '/';
  const current = onList ? (new URLSearchParams(search).get('q') ?? '') : '';
  const [text, setText] = useState(current);
  const [shown, setShown] = useState(current);
  if (shown !== current) {
    setShown(current);
    setText(current);
  }

  return (
    <search className={cn('block min-w-0', className)}>
      <form
        className="flex gap-1 rounded-lg bg-white p-1"
        onSubmit={(event) => {
          event.preventDefault();
          const params = new URLSearchParams(onList ? search : '');
          const query = text.trim();
          params.delete('offset');
          if (query) {
            params.set('q', query);
          } else {
            params.delete('q');
          }
          void navigate({ pathname: '/', search: params.toString() });
        }}
      >
        <label htmlFor={id} className="sr-only">
          Search events
        </label>
        <input
          id={id}
          type="search"
          value={text}
          onChange={(change) => setText(change.target.value)}
          placeholder="Search by event or venue"
          maxLength={100}
          className="min-h-10 w-full min-w-0 rounded-md px-3 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-700"
        />
        <Button type="submit">Search</Button>
      </form>
    </search>
  );
}
