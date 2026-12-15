import { useEffect, type ReactNode } from 'react';

interface PageHeadingProps {
  title: string;
  children?: ReactNode;
}

export function PageHeading({ title, children }: PageHeadingProps) {
  useEffect(() => {
    document.title = `${title} · Tickets`;
  }, [title]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-heading font-semibold break-words">{title}</h1>
      {children}
    </div>
  );
}
