import type { Table } from './csv';
import { DEFAULT_FIELDS, keyFor, labelProblem, newField, type Field } from './fields';
import { applySuggestions, ruleMatch, type Match, type Suggestion } from './match';
import type { Row } from './rows';
import { guessType } from './values';

/** Everything the person can change. Snapshots share unchanged rows, so keeping a history is cheap. */
export interface Doc { fields: Field[]; matches: Match[]; rows: Row[] }
export type Step = 'match' | 'review';
interface Entry { doc: Doc; did: string; step: Step }
export interface Session { name: string; headers: string[]; notes: string[]; step: Step; doc: Doc; past: Entry[]; future: Entry[] }

const HISTORY = 100;

export function startSession(table: Table, name: string): Session {
  const fields = DEFAULT_FIELDS;
  return {
    name, headers: table.headers, notes: table.notes, step: 'match', past: [], future: [],
    doc: {
      fields,
      matches: ruleMatch(table.headers, fields),
      rows: table.rows.map((cells, id) => ({ id, line: table.lines[id]!, cells, original: cells, skip: null })),
    },
  };
}

export const commit = (s: Session, doc: Doc, did: string): Session =>
  (doc === s.doc ? s : { ...s, doc, past: [...s.past.slice(1 - HISTORY), { doc: s.doc, did, step: s.step }], future: [] });

/** Undo also returns to the step where the change was made, so it is never undone out of sight. */
export function undo(s: Session): Session {
  const last = s.past.at(-1);
  return last ? { ...s, doc: last.doc, step: last.step, past: s.past.slice(0, -1), future: [{ ...last, doc: s.doc }, ...s.future] } : s;
}
export function redo(s: Session): Session {
  const [next, ...future] = s.future;
  return next ? { ...s, doc: next.doc, step: next.step, past: [...s.past, { ...next, doc: s.doc }], future } : s;
}

/** AI answers arrive late. Merge them under whatever the person has done since, including in the undo history. */
export function mergeAi(s: Session, list: Suggestion[]): Session {
  const merge = (doc: Doc): Doc => ({ ...doc, matches: applySuggestions(doc.matches, doc.fields, list) });
  const all = (es: Entry[]) => es.map((e) => ({ ...e, doc: merge(e.doc) }));
  return { ...s, doc: merge(s.doc), past: all(s.past), future: all(s.future) };
}

const mapRow = (doc: Doc, id: number, fn: (r: Row) => Row): Doc => ({ ...doc, rows: doc.rows.map((r) => (r.id === id ? fn(r) : r)) });

export const editCell = (doc: Doc, id: number, col: number, value: string): Doc =>
  (doc.rows[id]!.cells[col] === value ? doc : mapRow(doc, id, (r) => ({ ...r, cells: r.cells.map((c, i) => (i === col ? value : c)) })));

export const setSkip = (doc: Doc, id: number, skip: string | null): Doc => mapRow(doc, id, (r) => ({ ...r, skip }));

/** A field can only come from one column: picking one that is in use moves it and frees the other column. */
export function assign(doc: Doc, col: number, field: string | null): { doc: Doc; freed: number | null } {
  if (doc.matches[col]!.field === field && doc.matches[col]!.source) return { doc, freed: null };
  const at = field ? doc.matches.findIndex((m, i) => i !== col && m.field === field) : -1;
  const matches = doc.matches.map((m, i): Match => (i === col ? { field, source: 'you' } : i === at ? { field: null, source: 'you' } : m));
  return { doc: { ...doc, matches }, freed: at < 0 ? null : at };
}

export function addField(doc: Doc, label: string, col?: number): Doc {
  const f = newField(doc.fields, label, col === undefined ? 'text' : guessType(doc.rows.slice(0, 200).map((r) => r.cells[col] ?? '')));
  const next = { ...doc, fields: [...doc.fields, f] };
  return col === undefined ? next : assign(next, col, f.id).doc;
}

/** Keep every column that has no match yet, each as a new field named after its header. */
export const keepUnmatched = (doc: Doc, headers: string[]): Doc =>
  headers.reduce((d, h, col) => (d.matches[col]!.field ? d : addField(d, h, col)), doc);

export function updateField(doc: Doc, id: string, change: Partial<Pick<Field, 'label' | 'type' | 'required'>>): Doc {
  if (change.label !== undefined && labelProblem(doc.fields, id, change.label)) return doc;
  const rename = change.label !== undefined ? { label: change.label.trim(), key: keyFor(change.label) } : {};
  return { ...doc, fields: doc.fields.map((f) => (f.id === id ? { ...f, ...change, ...rename } : f)) };
}

export const removeField = (doc: Doc, id: string): Doc => ({
  ...doc,
  fields: doc.fields.filter((f) => f.id !== id),
  matches: doc.matches.map((m) => (m.field === id ? { field: null, source: 'you' } : m)),
});
