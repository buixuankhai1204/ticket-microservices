import { describe, expect, it } from 'vitest';
import { fetchAllPages, TooManyItemsError } from './fetchAllPages';

function paged(total: number, limit: number) {
  const asked: number[] = [];
  let running = 0;
  let mostAtOnce = 0;
  const fetchPage = async (offset: number) => {
    asked.push(offset);
    running += 1;
    mostAtOnce = Math.max(mostAtOnce, running);
    await new Promise((resolve) => setTimeout(resolve, 1));
    running -= 1;
    const end = Math.min(offset + limit + 1, total);
    return {
      data: Array.from({ length: end - offset }, (_, index) => offset + index),
      pagination: { limit, offset, total, has_more: offset + limit < total },
    };
  };
  return { asked, fetchPage, mostAtOnce: () => mostAtOnce };
}

describe('fetchAllPages', () => {
  it('merges every page once and in order, a few requests at a time', async () => {
    const source = paged(95, 10);

    const items = await fetchAllPages(source.fetchPage, {
      keyOf: String,
      concurrency: 3,
    });

    expect(items).toEqual(Array.from({ length: 95 }, (_, index) => index));
    expect(source.asked).toHaveLength(10);
    expect(source.mostAtOnce()).toBe(3);
  });

  it('stops after the first page when there is too much to load', async () => {
    const source = paged(2001, 100);

    await expect(
      fetchAllPages(source.fetchPage, { keyOf: String, maxItems: 2000 }),
    ).rejects.toEqual(new TooManyItemsError(2001));
    expect(source.asked).toEqual([0]);
  });
});
