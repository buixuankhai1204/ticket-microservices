import { z } from 'zod';

export const pageInfoSchema = z.object({
  limit: z.number().int(),
  offset: z.number().int(),
  total: z.number().int(),
  has_more: z.boolean(),
});

export type PageInfo = z.infer<typeof pageInfoSchema>;

export interface Page<T> {
  data: T[];
  pagination: PageInfo;
}

export function pageOf<T>(item: z.ZodType<T>): z.ZodType<Page<T>> {
  return z.object({ data: z.array(item), pagination: pageInfoSchema });
}
