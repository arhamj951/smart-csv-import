/** Small, dependency-free CSV parser: quoted fields, escaped quotes, CRLF, BOM, and comma/semicolon/tab detection. */
export interface Table { headers: string[]; rows: string[][]; delimiter: string }

export function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const counts = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length - 1] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0]![1] > 0 ? counts[0]![0] : ',';
}

export function parseCsv(input: string, delimiter = detectDelimiter(input)): Table {
  const text = input.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);

  const headers = (rows.shift() ?? []).map((h, i) => h.trim() || `Column ${i + 1}`);
  const width = headers.length;
  return { headers, rows: rows.map((r) => Array.from({ length: width }, (_, i) => (r[i] ?? '').trim())), delimiter };
}

const escape = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export const toCsv = (headers: string[], rows: string[][]) => [headers, ...rows].map((r) => r.map(escape).join(',')).join('\n');
