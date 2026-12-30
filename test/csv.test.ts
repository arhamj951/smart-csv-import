import { describe, expect, it } from 'vitest';
import { decode, detectDelimiter, guardFormula, parseCsv, readBytes, readText, toCsv } from '../src/lib/csv';
import { bigSample, SAMPLE } from '../src/sample';

const bytes = (s: string) => new TextEncoder().encode(s);

describe('detectDelimiter', () => {
  it.each([
    ['comma', 'a,b,c\n1,2,3', ','],
    ['tab', 'a\tb\n1,5\t2,5', '\t'],
    ['pipe', 'a|b|c\n1|2|3', '|'],
    ['semicolon with a comma in the header', 'Name, full;Email;Phone\nA;b;1\nC;d;2', ';'],
    ['ignores delimiters inside quotes', '"a;b;c;d",e\n"1;2;3;4",5', ','],
    ['one column', 'email\na@b.co', ','],
  ])('%s', (_, text, d) => expect(detectDelimiter(text)).toBe(d));
});

describe('parseCsv', () => {
  it('reads the sample: semicolons, quoted delimiters and a line break inside a cell', () => {
    const t = parseCsv(SAMPLE);
    expect(t.delimiter).toBe(';');
    expect(t.headers).toHaveLength(9);
    expect(t.rows[2]![8]).toBe('Prefers email; no calls');
    expect(t.rows[4]![8]).toBe('Asked for a demo.\nCall after 3pm');
    expect(t.notes).toEqual([]);
  });
  it('handles BOM, CRLF, lone CR, escaped quotes, short rows and keeps spaces', () => {
    expect(parseCsv('\uFEFFa,b,c\r\n"x ""y""",2\r\n').rows).toEqual([['x "y"', '2', '']]);
    expect(parseCsv('a,b\r1, 2 \r').rows).toEqual([['1', ' 2 ']]);
    expect(parseCsv('a,b\n"",1').rows).toEqual([['', '1']]);
  });
  it('drops blank rows but keeps spreadsheet row numbers, counting a multi-line cell once', () => {
    const t = parseCsv('a,b\n"x\ny",1\n\n,\nz,2');
    expect(t.lines).toEqual([2, 5]);
  });
  it('keeps extra cells in added columns and says which rows had them', () => {
    const t = parseCsv('a,b\n1,2\n3,4,5\n6,7,,\n');
    expect(t.headers).toEqual(['a', 'b', 'Column 3']);
    expect(t.rows).toEqual([['1', '2', ''], ['3', '4', '5'], ['6', '7', '']]);
    expect(t.notes[0]).toContain('Row 3 has more cells');
  });
  it('warns about a quote that is never closed, and names blank headers', () => {
    const t = parseCsv('a,\n1,"2\n3,4');
    expect(t.headers).toEqual(['a', 'Column 2']);
    expect(t.notes[0]).toContain('row 2 is never closed');
  });
  it("honours Excel's sep= line", () => expect(parseCsv('sep=;\r\na;b\r\n1,5;2').rows).toEqual([['1,5', '2']]));
  it('reads 10,000 rows quickly', () => {
    const text = bigSample(10_000);
    const start = performance.now();
    expect(parseCsv(text).rows).toHaveLength(10_000);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('reading files', () => {
  it('decodes UTF-8, UTF-16 and Windows-1252', () => {
    expect(decode(bytes('Tomás'))).toBe('Tomás');
    expect(decode(new Uint8Array([0x54, 0xe1]))).toBe('Tá');
    expect(decode(new Uint8Array([0xff, 0xfe, 0x41, 0, 0x42, 0]))).toBe('AB');
  });
  it('explains files it cannot use', () => {
    expect(() => readBytes(new Uint8Array([0x50, 0x4b, 3, 4]))).toThrow(/Excel workbook/);
    expect(() => readText('')).toThrow(/empty/);
    expect(() => readText('a,b\n')).toThrow(/no rows/);
    expect(() => readText('a\u0000b')).toThrow(/text file/);
    expect(() => readText('a\n' + '1\n'.repeat(50_001))).toThrow(/50,001 rows/);
  });
});

describe('toCsv', () => {
  it('round-trips awkward values', () => {
    const row = ['1,2', 'say "hi"', 'two\nlines', ' spaced ', 'semi;colon', 'tab\there'];
    expect(parseCsv(toCsv(['a', 'b', 'c', 'd', 'e', 'f'], [row])).rows).toEqual([row]);
  });
  it.each(['=1+1', '@SUM(A1)', '+cmd|x', '-2+cmd', '\t=1', ' =1', '\r=1', '＝1'])('guards the formula %j', (v) => expect(guardFormula(v)).toBe(`'${v}`));
  it.each(['+44 7700 900123', '-12.50', '+1 (555) 010-4477', 'a=b', '', 'x@y.co'])('leaves %j alone', (v) => expect(guardFormula(v)).toBe(v));
  it('guards headers too', () => expect(toCsv(['=x'], [])).toBe("'=x"));
});
