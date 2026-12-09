import { applyAiMatches, buildMatchPrompt, MATCH_SCHEMA, type Match } from './lib/match';
import type { Table } from './lib/csv';

/** Free Cloudflare Workers AI endpoint (see /worker). Override with VITE_AI_URL. */
export const AI_URL: string = import.meta.env.VITE_AI_URL ?? 'https://smart-csv-import.arhamj951.workers.dev';

export async function aiMatch(table: Table, matches: Match[], signal: AbortSignal): Promise<Match[]> {
  const { system, user, count } = buildMatchPrompt(table, matches);
  if (count === 0) return matches;
  const schema = structuredClone(MATCH_SCHEMA) as typeof MATCH_SCHEMA & { properties: { mappings: { minItems?: number } } };
  schema.properties.mappings.minItems = count;
  const res = await fetch(AI_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ system, user, schema }), signal });
  if (!res.ok) throw new Error(`AI service returned ${res.status}`);
  const { text } = (await res.json()) as { text?: string };
  if (!text) throw new Error('AI service returned no text');
  return applyAiMatches(table.headers, matches, JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)));
}
