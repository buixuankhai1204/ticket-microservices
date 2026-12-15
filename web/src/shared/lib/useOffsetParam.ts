import { useSearchParams } from 'react-router';

function readOffset(value: string | null): number {
  const offset = Number(value);
  return Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
}

export function useOffsetParam(name = 'offset') {
  const [params, setParams] = useSearchParams();
  const offset = readOffset(params.get(name));

  const setOffset = (next: number) => {
    setParams((current) => {
      const updated = new URLSearchParams(current);
      if (next > 0) {
        updated.set(name, String(next));
      } else {
        updated.delete(name);
      }
      return updated;
    });
  };

  return [offset, setOffset] as const;
}
