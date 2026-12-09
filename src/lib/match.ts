import { FIELDS, fieldByKey } from './fields';
import type { Table } from './csv';

export type Source = 'rule' | 'ai' | 'you';
export interface Match { field: string | null; source: Source | null; confidence?: number }

export const norm = (h: string) => h.toLowerCase().replace(/[_\-.]+/g, ' ').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

/** Step 1: exact and alias matches on the header text. Cheap, instant and predictable. */
export function ruleMatch(headers: string[]): Match[] {
  const taken = new Set<string>();
  return headers.map((h) => {
    const n = norm(h);
    const f = FIELDS.find((f) => !taken.has(f.key) && (norm(f.label) === n || f.key.replace(/_/g, ' ') === n || f.aliases.includes(n)));
    if (!f) return { field: null, source: null };
    taken.add(f.key);
    return { field: f.key, source: 'rule' };
  });
}

/** Step 2: ask the model about only the columns the rules couldn't place, with a few sample values each. */
export function buildMatchPrompt(table: Table, matches: Match[]) {
  const open = FIELDS.filter((f) => !matches.some((m) => m.field === f.key));
  const columns = table.headers
    .map((h, i) => ({ h, i }))
    .filter(({ i }) => !matches[i]!.field)
    .map(({ h, i }) => {
      const samples = table.rows.map((r) => r[i]!).filter(Boolean).slice(0, 4);
      return `- "${h}": ${samples.map((s) => JSON.stringify(s.slice(0, 60))).join(', ') || '(empty)'}`;
    });
  const system = [
    'You match spreadsheet columns to the fields of an import.',
    'Use the column name and the sample values. Only match when you are fairly sure.',
    'Each field can be used at most once. Use "none" when a column fits no field.',
    'confidence is a number from 0 to 1.',
    'Return JSON only: {"mappings": [{"column": string, "field": string, "confidence": number}]}.',
  ].join('\n');
  const user = `Fields still open:\n${open.map((f) => `- ${f.key} (${f.label})`).join('\n')}\n\nColumns to match:\n${columns.join('\n')}`;
  return { system, user, count: columns.length };
}

export const MATCH_SCHEMA = {
  type: 'object',
  properties: {
    mappings: {
      type: 'array',
      items: {
        type: 'object',
        properties: { column: { type: 'string' }, field: { type: 'string' }, confidence: { type: 'number' } },
        required: ['column', 'field', 'confidence'],
      },
    },
  },
  required: ['mappings'],
};

/** Apply the model's suggestions, but only the ones that are valid, confident and don't clash. */
export function applyAiMatches(headers: string[], matches: Match[], raw: unknown, minConfidence = 0.6): Match[] {
  const list = (raw as { mappings?: unknown })?.mappings;
  if (!Array.isArray(list)) throw new Error('reply has no mappings');
  const next = matches.map((m) => ({ ...m }));
  const used = new Set(next.map((m) => m.field).filter(Boolean));
  const best = [...list]
    .filter((m): m is { column: string; field: string; confidence: number } => typeof m?.column === 'string' && typeof m?.field === 'string' && typeof m?.confidence === 'number')
    .sort((a, b) => b.confidence - a.confidence);
  for (const s of best) {
    const i = headers.findIndex((h) => norm(h) === norm(s.column));
    if (i < 0 || next[i]!.field || s.confidence < minConfidence || !fieldByKey.has(s.field) || used.has(s.field)) continue;
    next[i] = { field: s.field, source: 'ai', confidence: Math.round(s.confidence * 100) / 100 };
    used.add(s.field);
  }
  return next;
}
