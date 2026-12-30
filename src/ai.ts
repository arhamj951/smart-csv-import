import { buildMatchPrompt, MATCH_SCHEMA, readSuggestions, type Suggestion } from './lib/match';
import type { Doc } from './lib/session';

/** Free Cloudflare Workers AI endpoint (see /worker). Override with VITE_AI_URL. */
export const AI_URL: string = import.meta.env.VITE_AI_URL ?? 'https://smart-csv-import.arhamj951.workers.dev';

export async function aiMatch(headers: string[], doc: Doc, signal: AbortSignal): Promise<Suggestion[]> {
  const { system, user, sent } = buildMatchPrompt(headers, doc.rows.map((r) => r.cells), doc.matches, doc.fields);
  if (!sent.length) return [];
  const { mappings } = MATCH_SCHEMA.properties;
  const schema = { ...MATCH_SCHEMA, properties: { mappings: { ...mappings, minItems: sent.length } } };
  const res = await fetch(AI_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ system, user, schema }), signal });
  if (!res.ok) throw new Error(`AI service returned ${res.status}`);
  const { text } = (await res.json()) as { text?: string };
  if (!text) throw new Error('AI service returned no text');
  return readSuggestions(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)), sent, doc.fields);
}
