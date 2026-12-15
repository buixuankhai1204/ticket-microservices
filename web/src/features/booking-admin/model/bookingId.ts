const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function readId(value: string | null): string | undefined {
  const id = value?.trim().toLowerCase();
  return id && UUID.test(id) ? id : undefined;
}
