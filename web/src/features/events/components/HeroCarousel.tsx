import { useEffect, useState } from 'react';
import { useReducedMotion } from '@/shared/lib/useReducedMotion';
import { cn } from '@/shared/ui/cn';
import type { TicketEvent } from '../api/events';
import { FeaturedEvent } from './FeaturedEvent';

export const HERO_INTERVAL_MS = 6_000;

const control =
  'inline-flex min-h-10 min-w-10 items-center justify-center rounded-pill bg-chrome/70 px-3 text-small font-medium text-chrome-ink hover:bg-chrome focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chrome-ink';

export function HeroCarousel({ events }: { events: TicketEvent[] }) {
  const reducedMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = events.length;
  const current = events[index % count];
  const autoplay = !reducedMotion && !paused && count > 1;

  useEffect(() => {
    if (!autoplay) {
      return;
    }
    const timer = window.setInterval(
      () => setIndex((at) => (at + 1) % count),
      HERO_INTERVAL_MS,
    );
    return () => window.clearInterval(timer);
  }, [autoplay, count]);

  if (!current) {
    return null;
  }
  const step = (by: number) => setIndex((at) => (at + by + count) % count);

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured events"
      className="relative"
    >
      <article
        aria-roledescription="slide"
        aria-label={`${(index % count) + 1} of ${count}`}
        aria-live={autoplay ? 'off' : 'polite'}
      >
        <FeaturedEvent key={current.id} event={current} />
      </article>
      {count > 1 && (
        <div className="absolute inset-x-0 bottom-3 flex items-center justify-between gap-2 px-4 sm:px-8">
          <div className="flex items-center gap-1">
            <button
              type="button"
              className={control}
              aria-label="Previous event"
              onClick={() => step(-1)}
            >
              ‹
            </button>
            <button
              type="button"
              className={control}
              aria-label="Next event"
              onClick={() => step(1)}
            >
              ›
            </button>
            {!reducedMotion && (
              <button
                type="button"
                className={control}
                aria-pressed={paused}
                onClick={() => setPaused((was) => !was)}
              >
                {paused ? 'Play' : 'Pause'}
              </button>
            )}
          </div>
          <ul className="flex items-center">
            {events.map((event, at) => (
              <li key={event.id}>
                <button
                  type="button"
                  aria-label={`Show ${event.name}`}
                  aria-current={at === index % count}
                  className="group flex size-10 items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chrome-ink"
                  onClick={() => setIndex(at)}
                >
                  <span
                    className={cn(
                      'block size-2.5 rounded-pill border border-chrome-ink',
                      at === index % count ? 'bg-chrome-ink' : 'bg-chrome/60',
                    )}
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
