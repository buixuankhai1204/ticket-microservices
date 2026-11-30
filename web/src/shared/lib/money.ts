const formatters = new Map<string, Intl.NumberFormat>();

function formatterFor(currency: string, locale?: string): Intl.NumberFormat {
  const key = `${locale ?? ''} ${currency}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { style: 'currency', currency });
    formatters.set(key, formatter);
  }
  return formatter;
}

export function minorUnitDigits(currency: string): number {
  return (
    formatterFor(currency, 'en').resolvedOptions().maximumFractionDigits ?? 2
  );
}

export function formatMoney(
  minor: number,
  currency: string,
  locale?: string,
): string {
  return formatterFor(currency, locale).format(
    minor / 10 ** minorUnitDigits(currency),
  );
}
