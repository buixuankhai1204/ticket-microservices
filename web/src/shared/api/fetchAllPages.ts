import type { Page } from './page';

export class TooManyItemsError extends Error {
  constructor(readonly total: number) {
    super(`${total} items are too many to load`);
    this.name = 'TooManyItemsError';
  }
}

interface FetchAllOptions<T> {
  keyOf: (item: T) => string;
  maxItems?: number;
  concurrency?: number;
}

export async function fetchAllPages<T>(
  fetchPage: (offset: number) => Promise<Page<T>>,
  {
    keyOf,
    maxItems = Number.POSITIVE_INFINITY,
    concurrency = 4,
  }: FetchAllOptions<T>,
): Promise<T[]> {
  const first = await fetchPage(0);
  const { total, limit } = first.pagination;
  if (total > maxItems) {
    throw new TooManyItemsError(total);
  }

  const offsets: number[] = [];
  for (let offset = limit; offset < total; offset += Math.max(limit, 1)) {
    offsets.push(offset);
  }

  const pages = [first];
  for (let start = 0; start < offsets.length; start += concurrency) {
    const batch = offsets.slice(start, start + concurrency);
    pages.push(...(await Promise.all(batch.map(fetchPage))));
  }

  const items = pages.flatMap((page) => page.data);
  return [...new Map(items.map((item) => [keyOf(item), item])).values()];
}
