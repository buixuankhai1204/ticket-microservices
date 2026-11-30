import { useSearchParams } from 'react-router';

export function readOffset(value: string | null): number {
  const offset = Number(value);
  return Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
}

export function useOffsetParam() {
  const [params, setParams] = useSearchParams();
  const offset = readOffset(params.get('offset'));

  const setOffset = (next: number) => {
    setParams((current) => {
      const updated = new URLSearchParams(current);
      if (next > 0) {
        updated.set('offset', String(next));
      } else {
        updated.delete('offset');
      }
      return updated;
    });
  };

  return [offset, setOffset] as const;
}
