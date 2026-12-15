import { useSearchParams } from 'react-router';
import { formatSort, readSort, type SortState } from './sort';

export function useSortParam(name = 'sort') {
  const [params, setParams] = useSearchParams();
  const sort = readSort(params.get(name));

  const setSort = (next: SortState | undefined) => {
    setParams(
      (current) => {
        const updated = new URLSearchParams(current);
        const value = formatSort(next);
        if (value) {
          updated.set(name, value);
        } else {
          updated.delete(name);
        }
        return updated;
      },
      { replace: true },
    );
  };

  return [sort, setSort] as const;
}
