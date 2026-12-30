import { toCsv } from './csv';
import { statusOf, type Checker, type Row, type Target } from './rows';

const ready = (rows: Row[], check: Checker) => rows.filter((r) => statusOf(r, check) === 'ready');

export const cleanCsv = (rows: Row[], targets: Target[], check: Checker) =>
  toCsv(targets.map((t) => t.field.key), ready(rows, check).map((r) => targets.map((t) => r.cells[t.col] ?? '')));

export const cleanJson = (rows: Row[], targets: Target[], check: Checker) =>
  JSON.stringify(ready(rows, check).map((r) => Object.fromEntries(targets.map((t) => [t.field.key, r.cells[t.col] || null]))), null, 2);

export const reasonFor = (row: Row, check: Checker) => row.skip ?? check(row).map((i) => `${i.label}: ${i.message}`).join('; ');

/** Rejected rows keep every column of the original file, so they can be corrected and imported again. */
export function rejectedCsv(rows: Row[], headers: string[], check: Checker): string {
  const free = (name: string) => { let h = name; for (let n = 2; headers.includes(h); n++) h = `${name} ${n}`; return h; };
  return toCsv([...headers, free('Row in file'), free('Reason')],
    rows.filter((r) => statusOf(r, check) !== 'ready').map((r) => [...r.cells, String(r.line), reasonFor(r, check)]));
}

export const baseName = (file: string) => file.replace(/\.[^.]+$/, '') || 'import';
