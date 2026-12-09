import { FIELDS, fieldByKey } from './fields';
import type { Table } from './csv';
import type { Match } from './match';

export interface RowResult { index: number; values: Record<string, string>; errors: string[] }

/** Clean every row with the chosen matches. A row with any error is skipped on import, with the reasons kept. */
export function checkRows(table: Table, matches: Match[]): RowResult[] {
  return table.rows.map((row, index) => {
    const values: Record<string, string> = {};
    const errors: string[] = [];
    matches.forEach((m, col) => {
      if (!m.field) return;
      const f = fieldByKey.get(m.field)!;
      const raw = row[col] ?? '';
      if (!raw) return;
      const r = f.clean(raw);
      if ('error' in r) errors.push(`${f.label}: ${r.error} ("${raw}")`);
      else values[f.key] = r.value;
    });
    for (const f of FIELDS) if (f.required && matches.some((m) => m.field === f.key) && !values[f.key] && !errors.some((e) => e.startsWith(f.label))) errors.push(`${f.label} is missing`);
    return { index, values, errors };
  });
}

export const missingRequired = (matches: Match[]) => FIELDS.filter((f) => f.required && !matches.some((m) => m.field === f.key));
