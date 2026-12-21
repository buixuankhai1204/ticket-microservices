import type { ReactNode } from 'react';

const benefits = [
  'Book up to 10 seats for an event.',
  'See whether each booking is confirmed.',
  'Order food, drinks and more with your booking.',
  'Cancel your own bookings and orders.',
];

export function AccountShell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-3xl overflow-hidden rounded-panel border border-line bg-surface md:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4 p-6">{children}</div>
      <aside
        aria-labelledby="benefits-heading"
        className="flex flex-col gap-3 bg-chrome p-6 text-chrome-ink"
      >
        <h2 id="benefits-heading" className="text-title font-semibold">
          With an account you can
        </h2>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-small">
          {benefits.map((benefit) => (
            <li key={benefit}>{benefit}</li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
