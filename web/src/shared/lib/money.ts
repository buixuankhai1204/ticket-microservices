export function minorUnitDigits(currency: string): number {
  const options = new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
  }).resolvedOptions();
  return options.maximumFractionDigits ?? 2;
}

export function formatMoney(
  minor: number,
  currency: string,
  locale?: string,
): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  }).format(minor / 10 ** minorUnitDigits(currency));
}
