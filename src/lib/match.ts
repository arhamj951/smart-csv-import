import { norm, type Field } from './fields';

export type Source = 'rule' | 'ai' | 'you';
/** `field` is a field id. A null field with source "you" means the person chose not to import the column. */
export interface Match { field: string | null; source: Source | null; via?: 'name' | 'alias'; confidence?: number }

/** Step 1: match on the header text. Cheap, instant and predictable. The field's own name beats its other names. */
export function ruleMatch(headers: string[], fields: Field[]): Match[] {
  const out: Match[] = headers.map(() => ({ field: null, source: null }));
  const names = headers.map(norm);
  const taken = new Set<string>();
  for (const via of ['name', 'alias'] as const) {
    names.forEach((n, i) => {
      if (out[i]!.field || !n) return;
      const f = fields.find((f) => !taken.has(f.id) && (via === 'name' ? [norm(f.label), norm(f.key)] : f.aliases.map(norm)).includes(n));
      if (!f) return;
      taken.add(f.id);
      out[i] = { field: f.id, source: 'rule', via };
    });
  }
  return out;
}

export interface Prompt { system: string; user: string; sent: { col: number; name: string }[] }
/** The AI service accepts 16,000 characters and answers in at most 900 tokens, so very wide files are cut short. */
const MAX_PROMPT = 15_000;
const MAX_COLUMNS = 30;

/** Step 2: ask the model about only the columns the rules couldn't place, with a few sample values each. */
export function buildMatchPrompt(headers: string[], rows: string[][], matches: Match[], fields: Field[]): Prompt {
  const open = fields.filter((f) => !matches.some((m) => m.field === f.id)).slice(0, 60);
  let user = `Fields still open:\n${open.map((f) => `- ${f.key} (${f.label})`).join('\n')}\n\nColumns to match:`;
  const sent: Prompt['sent'] = [];
  for (let col = 0; open.length && col < headers.length && sent.length < MAX_COLUMNS; col++) {
    if (matches[col]!.source) continue;
    const name = headers[col]!.replace(/\s+/g, ' ').slice(0, 80);
    const samples = samplesOf(rows, col, 4).map((s) => JSON.stringify(s.slice(0, 60)));
    const line = `\n- "${name}": ${samples.join(', ') || '(empty)'}`;
    if (user.length + line.length > MAX_PROMPT) break;
    user += line;
    sent.push({ col, name });
  }
  const system = [
    'You match spreadsheet columns to the fields of an import.',
    'Use the column name and the sample values. Only match when you are fairly sure.',
    'Each field can be used at most once. Use "none" when a column fits no field.',
    'confidence is a number from 0 to 1.',
    'Return JSON only: {"mappings": [{"column": string, "field": string, "confidence": number}]}.',
  ].join('\n');
  return { system, user, sent };
}

/** The first few different, non-empty values of a column. */
export function samplesOf(rows: string[][], col: number, max: number): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    const v = r[col]?.trim();
    if (v) out.add(v);
    if (out.size >= max) break;
  }
  return [...out];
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

export interface Suggestion { col: number; field: string; confidence: number }

/** Turn the model's reply into suggestions about real columns and real fields. Everything else is dropped. */
export function readSuggestions(raw: unknown, sent: Prompt['sent'], fields: Field[]): Suggestion[] {
  const list = (raw as { mappings?: unknown } | null)?.mappings;
  if (!Array.isArray(list)) throw new Error('reply has no mappings');
  const seen = new Set<number>();
  return list.flatMap((m) => {
    if (typeof m?.column !== 'string' || typeof m.field !== 'string' || typeof m.confidence !== 'number' || !(m.confidence >= 0 && m.confidence <= 1)) return [];
    const left = sent.filter((s) => !seen.has(s.col));
    const at = left.find((s) => s.name === m.column) ?? left.find((s) => norm(s.name) !== '' && norm(s.name) === norm(m.column));
    if (!at) return [];
    seen.add(at.col);
    const f = fields.find((f) => f.key === m.field);
    return f ? [{ col: at.col, field: f.id, confidence: m.confidence }] : [];
  });
}

/** Accept only confident suggestions, best first, that don't clash with a match or a choice already made. */
export function applySuggestions(matches: Match[], fields: Field[], list: Suggestion[], minConfidence = 0.6): Match[] {
  const next = [...matches];
  const used = new Set(next.map((m) => m.field));
  for (const s of [...list].sort((a, b) => b.confidence - a.confidence)) {
    if (s.confidence < minConfidence || !next[s.col] || next[s.col]!.source || used.has(s.field) || !fields.some((f) => f.id === s.field)) continue;
    next[s.col] = { field: s.field, source: 'ai', confidence: s.confidence };
    used.add(s.field);
  }
  return next;
}
