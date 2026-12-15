import type { PageInfo } from '../api/page';
import { Button } from './Button';

interface PaginationProps {
  page: PageInfo;
  onChange: (offset: number) => void;
}

export function Pagination({ page, onChange }: PaginationProps) {
  const { limit, offset, total } = page;
  if (offset === 0 && total <= limit) {
    return null;
  }
  const range =
    offset < total
      ? `${offset + 1}–${Math.min(offset + limit, total)} of ${total}`
      : `Nothing on this page, ${total} in total`;

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-2"
    >
      <p className="text-small">{range}</p>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          disabled={offset === 0}
          onClick={() => onChange(Math.max(0, Math.min(offset, total) - limit))}
        >
          Previous
        </Button>
        <Button
          variant="secondary"
          disabled={!page.has_more}
          onClick={() => onChange(offset + limit)}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}
