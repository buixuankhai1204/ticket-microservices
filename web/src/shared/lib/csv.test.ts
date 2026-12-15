import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from './csv';

describe('csv cells', () => {
  it('quotes a text cell that starts like a formula and leaves numbers alone', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(
      `"'=HYPERLINK(""http://x"")"`,
    );
    expect(csvCell('+1')).toBe(`"'+1"`);
    expect(csvCell('-2')).toBe(`"'-2"`);
    expect(csvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`);
    expect(csvCell(' =1+1')).toBe(`"' =1+1"`);
    expect(csvCell('\t=1')).toBe(`"'\t=1"`);
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell(12.5)).toBe('12.5');
    expect(csvCell(null)).toBe('');
  });

  it('quotes cells holding a comma, a quote or a line break and keeps plain text bare', () => {
    expect(csvCell('Hall A, floor 2')).toBe('"Hall A, floor 2"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell('Plain show')).toBe('Plain show');
  });

  it('joins a header row and the data rows', () => {
    expect(toCsv(['Name', 'Seats'], [['=cmd', 3]])).toBe(
      `Name,Seats\r\n"'=cmd",3`,
    );
  });
});
