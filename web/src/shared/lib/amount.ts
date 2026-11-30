import { minorUnitDigits } from './money';

export function parseAmount(text: string, currency: string): number | null {
  const digits = minorUnitDigits(currency);
  const parts = /^(\d+)(?:\.(\d+))?$/.exec(text.trim());
  const whole = parts?.[1];
  const fraction = parts?.[2] ?? '';
  if (whole === undefined || fraction.length > digits) {
    return null;
  }
  const minor = Number(`${whole}${fraction.padEnd(digits, '0')}`);
  return Number.isSafeInteger(minor) ? minor : null;
}

export function toAmount(minor: number, currency: string): string {
  const digits = minorUnitDigits(currency);
  const text = String(minor).padStart(digits + 1, '0');
  return digits === 0
    ? text
    : `${text.slice(0, -digits)}.${text.slice(-digits)}`;
}
