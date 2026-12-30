import { readDate, tidyCase, tidyDate, tidyEmail, tidyPhone, tidySpaces, type DateAnswers } from './values';
import type { Row, Target } from './rows';

export type CellFix = 'trim' | 'emails' | 'phones' | 'dates' | 'casing';
export const CELL_FIXES: CellFix[] = ['trim', 'emails', 'phones', 'dates', 'casing'];

export interface FixOptions {
  /** Answers about unclear dates, per column. Unanswered dates are left as they are. */
  dates?: Record<number, DateAnswers>;
  /** Columns whose casing may be changed. */
  casing?: number[];
}
export interface CellChange { id: number; line: number; col: number; label: string; from: string; to: string }

function fixCell(kind: CellFix, v: string, { col, field }: Target, o: FixOptions): string {
  switch (kind) {
    case 'trim': return tidySpaces(v);
    case 'emails': return field.type === 'email' ? tidyEmail(v) : v;
    case 'phones': return field.type === 'phone' ? tidyPhone(v) : v;
    case 'dates': return field.type === 'date' ? tidyDate(v, o.dates?.[col]) : v;
    case 'casing': return field.type === 'text' && o.casing?.includes(col) ? tidyCase(v) : v;
  }
}

/** Work out every change the chosen fixes would make, without making any. Skipped rows are left alone. */
export function planFixes(rows: Row[], targets: Target[], kinds: CellFix[], options: FixOptions = {}): CellChange[] {
  const out: CellChange[] = [];
  for (const r of rows) {
    if (r.skip) continue;
    for (const t of targets) {
      const from = r.cells[t.col] ?? '';
      if (!from) continue;
      const to = kinds.reduce((v, k) => fixCell(k, v, t, options), from);
      if (to !== from) out.push({ id: r.id, line: r.line, col: t.col, label: t.field.label, from, to });
    }
  }
  return out;
}

export function applyChanges(rows: Row[], changes: CellChange[]): Row[] {
  const byRow = new Map<number, CellChange[]>();
  for (const c of changes) byRow.set(c.id, [...(byRow.get(c.id) ?? []), c]);
  return rows.map((r) => {
    const mine = byRow.get(r.id);
    if (!mine) return r;
    const cells = [...r.cells];
    for (const c of mine) cells[c.col] = c.to;
    return { ...r, cells };
  });
}

/** Person-name columns are safe to re-case. Companies (IBM) and countries (UK) are not, unless asked. */
export const nameColumns = (targets: Target[]) => targets
  .filter(({ field }) => field.type === 'text' && /\bname\b/i.test(field.label) && !/company|business|organi[sz]ation|product|file|user/i.test(field.label))
  .map((t) => t.col);

export interface DateQuestion {
  col: number; label: string; example: string;
  /** How many dates need each answer. */
  order: number; century: number;
  /** Dates in the same column that can only be read one way: evidence to help the person answer. */
  dayFirst: number; monthFirst: number;
}

export function dateQuestions(rows: Row[], targets: Target[]): DateQuestion[] {
  return targets.filter((t) => t.field.type === 'date').flatMap(({ col, field }) => {
    const q: DateQuestion = { col, label: field.label, example: '', order: 0, century: 0, dayFirst: 0, monthFirst: 0 };
    for (const r of rows) {
      const v = r.cells[col] ?? '';
      if (r.skip || !v.trim()) continue;
      const d = readDate(v);
      if ('needs' in d) {
        if (d.needs.includes('order')) { q.order++; q.example ||= v.trim(); }
        if (d.needs.includes('century')) q.century++;
      } else if ('iso' in d) {
        const m = v.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{4}/);
        if (m && +m[1]! > 12) q.dayFirst++;
        if (m && +m[2]! > 12) q.monthFirst++;
      }
    }
    return q.order || q.century ? [q] : [];
  });
}

export interface Duplicate { id: number; line: number; of: number }

/** Rows whose imported values are all identical to an earlier included row. */
export function findDuplicates(rows: Row[], targets: Target[]): Duplicate[] {
  const first = new Map<string, number>();
  const out: Duplicate[] = [];
  for (const r of rows) {
    if (r.skip) continue;
    const values = targets.map((t) => r.cells[t.col] ?? '');
    if (values.every((v) => !v.trim())) continue;
    const key = JSON.stringify(values);
    const of = first.get(key);
    if (of === undefined) first.set(key, r.line);
    else out.push({ id: r.id, line: r.line, of });
  }
  return out;
}
