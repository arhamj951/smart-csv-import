import type { Field } from './fields';
import type { Match } from './match';
import { checkValue } from './values';

export interface Row {
  id: number;
  /** Row number in the original spreadsheet. */
  line: number;
  cells: string[];
  original: string[];
  /** Why the row is left out, or null when it is included. */
  skip: string | null;
}
export interface Issue { col: number; label: string; message: string }
/** A field that has a column, in the order it will be exported. */
export interface Target { col: number; field: Field }
export type Checker = (row: Row) => Issue[];
export type Filter = 'all' | 'problems' | 'ready' | 'skipped';

export const targetsOf = (fields: Field[], matches: Match[]): Target[] => fields.flatMap((field) => {
  const col = matches.findIndex((m) => m.field === field.id);
  return col < 0 ? [] : [{ col, field }];
});

export const missingRequired = (fields: Field[], matches: Match[]) => fields.filter((f) => f.required && !matches.some((m) => m.field === f.id));

export const checkCell = (value: string, field: Field) => (value.trim() ? checkValue(value, field.type) : field.required ? 'missing' : null);

/** Check rows, remembering the answer per row object. Rows are never mutated, so one edit re-checks one row. */
export function makeChecker(targets: Target[]): Checker {
  const seen = new WeakMap<Row, Issue[]>();
  return (row) => {
    let issues = seen.get(row);
    if (!issues) {
      issues = targets.flatMap(({ col, field }) => {
        const message = checkCell(row.cells[col] ?? '', field);
        return message ? [{ col, label: field.label, message }] : [];
      });
      seen.set(row, issues);
    }
    return issues;
  };
}

export const statusOf = (row: Row, check: Checker): Exclude<Filter, 'all'> => (row.skip ? 'skipped' : check(row).length ? 'problems' : 'ready');

export function countRows(rows: Row[], check: Checker): Record<Filter, number> {
  const n = { all: rows.length, problems: 0, ready: 0, skipped: 0 };
  for (const r of rows) n[statusOf(r, check)]++;
  return n;
}

/** Rows to show. `keep` holds rows changed while filtering, so a row doesn't vanish the moment it is fixed. */
export const filterRows = (rows: Row[], check: Checker, filter: Filter, keep: ReadonlySet<number>) =>
  (filter === 'all' ? rows : rows.filter((r) => keep.has(r.id) || statusOf(r, check) === filter));

export interface Spot { id: number; col: number }

/** The next problem cell after `from`, reading left to right and top to bottom, going back to the start at the end. */
export function nextProblem(rows: Row[], check: Checker, targets: Target[], from: Spot | null): Spot | null {
  const order = new Map(targets.map((t, i) => [t.col, i]));
  const start = from ? rows.findIndex((r) => r.id === from.id) : -1;
  const at = from ? order.get(from.col) ?? targets.length : -1;
  const spot = (r: Row, ok: (i: number) => boolean): Spot | null => {
    if (r.skip) return null;
    const hit = check(r).find((x) => ok(order.get(x.col)!));
    return hit ? { id: r.id, col: hit.col } : null;
  };
  if (start >= 0) { const s = spot(rows[start]!, (i) => i > at); if (s) return s; }
  for (let k = 1; k <= rows.length; k++) {
    const i = (start + k + rows.length) % rows.length;
    const s = spot(rows[i]!, () => (i === start ? false : true));
    if (s) return s;
  }
  return start >= 0 ? spot(rows[start]!, (i) => i < at) : null;
}

/** Which rows of a long list to draw. */
export function visibleRange(scrollTop: number, height: number, rowHeight: number, count: number, extra = 6): [number, number] {
  const first = Math.min(Math.floor(Math.max(0, scrollTop) / rowHeight), Math.max(0, count - 1));
  return [Math.max(0, first - extra), Math.min(count, first + Math.ceil(height / rowHeight) + 1 + extra)];
}
