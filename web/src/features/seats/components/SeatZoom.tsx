import { useState, type CSSProperties, type ReactNode } from 'react';
import { Button } from '@/shared/ui/Button';

const SIZES = ['1.5rem', '1.875rem', '2.25rem', '2.75rem', '3.25rem'];
const NORMAL = 2;

export function SeatZoom({ children }: { children: ReactNode }) {
  const [level, setLevel] = useState(NORMAL);

  return (
    <div className="flex flex-col gap-3">
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Seat map zoom</legend>
        <Button
          variant="secondary"
          aria-label="Zoom out"
          disabled={level === 0}
          onClick={() => setLevel(level - 1)}
        >
          −
        </Button>
        <Button
          variant="secondary"
          aria-label="Zoom in"
          disabled={level === SIZES.length - 1}
          onClick={() => setLevel(level + 1)}
        >
          +
        </Button>
        <Button
          variant="ghost"
          disabled={level === NORMAL}
          onClick={() => setLevel(NORMAL)}
        >
          Reset zoom
        </Button>
      </fieldset>
      <div style={{ '--seat': SIZES[level] } as CSSProperties}>{children}</div>
    </div>
  );
}
