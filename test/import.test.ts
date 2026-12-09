import { describe, expect, it } from 'vitest';
import { parseCsv, toCsv } from '../src/lib/csv';
import { cleanDate } from '../src/lib/fields';
import { applyAiMatches, ruleMatch } from '../src/lib/match';
import { checkRows } from '../src/lib/rows';
import { SAMPLE } from '../src/sample';

describe('parseCsv', () => {
  it('detects semicolons and keeps quoted delimiters', () => {
    const t = parseCsv(SAMPLE);
    expect(t.delimiter).toBe(';');
    expect(t.headers).toHaveLength(9);
    expect(t.rows[2]![8]).toBe('Prefers email; no calls');
  });
  it('handles BOM, CRLF, escaped quotes and short rows', () => {
    const t = parseCsv('﻿a,b,c\r\n"x ""y""",2\r\n');
    expect(t.headers).toEqual(['a', 'b', 'c']);
    expect(t.rows).toEqual([['x "y"', '2', '']]);
  });
  it('round-trips through toCsv', () => {
    expect(parseCsv(toCsv(['a', 'b'], [['1,2', 'say "hi"']])).rows).toEqual([['1,2', 'say "hi"']]);
  });
});

describe('cleanDate', () => {
  it.each([
    ['2023-07-09', '2023-07-09'], ['14/02/2023', '2023-02-14'], ['3 Mar 2024', '2024-03-03'],
    ['June 18, 2024', '2024-06-18'], ['31/04/2024', null], ['tomorrow', null],
  ])('%s -> %s', (raw, out) => expect(cleanDate(raw)).toBe(out));
});

describe('matching', () => {
  const t = parseCsv(SAMPLE);
  it('rules catch the obvious columns and leave the rest', () => {
    expect(ruleMatch(t.headers).map((m) => m.field)).toEqual(['first_name', null, null, null, null, null, 'country', null, null]);
  });
  it('accepts only valid, confident, non-clashing AI suggestions', () => {
    const ai = { mappings: [
      { column: 'Contact e-mail', field: 'email', confidence: 0.98 },
      { column: 'Family', field: 'last_name', confidence: 0.9 },
      { column: 'Mobile no.', field: 'email', confidence: 0.7 },   // clash: email already taken
      { column: 'Notes', field: 'company', confidence: 0.3 },      // not confident
      { column: 'What they do', field: 'favourite_food', confidence: 0.99 }, // not a field
      { column: 'Given name', field: 'last_name', confidence: 0.99 },       // already matched by rule
    ] };
    const m = applyAiMatches(t.headers, ruleMatch(t.headers), ai);
    expect(m.map((x) => x.field)).toEqual(['first_name', 'last_name', 'email', null, null, null, 'country', null, null]);
    expect(m[2]).toMatchObject({ source: 'ai', confidence: 0.98 });
  });
});

describe('checkRows', () => {
  it('cleans good rows and explains bad ones', () => {
    const t = parseCsv(SAMPLE);
    const fields = ['first_name', 'last_name', 'email', 'phone', 'company', 'job_title', 'country', 'signup_date', null];
    const r = checkRows(t, fields.map((field) => ({ field, source: field ? 'you' as const : null })));
    expect(r[1]!.values).toMatchObject({ email: 'tomas@reyes.dev', phone: '5550104477', signup_date: '2023-07-09' });
    expect(r[0]!.values.phone).toBe('+447700900123');
    expect(r.filter((x) => x.errors.length).map((x) => [x.index, x.errors[0]!.split(':')[0]])).toEqual([
      [2, 'Email'], [3, 'Sign-up date'], [4, 'Email is missing'], [5, 'Phone'],
    ]);
  });
});
