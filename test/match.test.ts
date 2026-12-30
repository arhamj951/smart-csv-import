import { describe, expect, it } from 'vitest';
import { parseCsv } from '../src/lib/csv';
import { DEFAULT_FIELDS as F, labelProblem, newField } from '../src/lib/fields';
import { applySuggestions, buildMatchPrompt, readSuggestions, ruleMatch } from '../src/lib/match';
import { SAMPLE } from '../src/sample';

const t = parseCsv(SAMPLE);
const rules = ruleMatch(t.headers, F);

describe('ruleMatch', () => {
  it('catches the obvious columns, says why, and leaves the rest', () => {
    expect(rules.map((m) => m.field)).toEqual(['first_name', null, null, null, null, null, 'country', null, null]);
    expect([rules[0]!.via, rules[6]!.via]).toEqual(['alias', 'name']);
  });
  it('sees through punctuation and camelCase', () => expect(ruleMatch(['E-mail', 'firstName', 'created_at'], F).map((m) => m.field)).toEqual(['email', 'first_name', 'signup_date']));
  it("prefers a field's own name to its other names", () => expect(ruleMatch(['Title', 'Job title'], F).map((m) => m.field)).toEqual([null, 'job_title']));
  it('never uses a field twice, and copes with other alphabets', () => expect(ruleMatch(['Email', 'email', '名前'], F).map((m) => m.field)).toEqual(['email', null, null]));
});

describe('AI matching', () => {
  const prompt = buildMatchPrompt(t.headers, t.rows, rules, F);
  it('sends only the open columns and fields', () => {
    expect(prompt.sent.map((s) => s.name)).toEqual(['Family', 'Contact e-mail', 'Mobile no.', 'Employer / Org', 'What they do', 'Customer since', 'Notes']);
    expect(prompt.user).toContain('- signup_date (Sign-up date)');
    expect(prompt.user).not.toContain('- country (');
  });
  it('stays inside the service limits for very wide files', () => {
    const headers = Array.from({ length: 200 }, (_, i) => `"col" ${i} `.repeat(30));
    const p = buildMatchPrompt(headers, [headers.map(() => '"'.repeat(200))], headers.map(() => ({ field: null, source: null })), F);
    expect(p.user.length).toBeLessThanOrEqual(15_000);
    expect(p.sent.length).toBeGreaterThan(10);
  });
  it('accepts only valid, confident, non-clashing suggestions', () => {
    const list = readSuggestions({ mappings: [
      { column: 'Contact e-mail', field: 'email', confidence: 0.98 },
      { column: 'family', field: 'last_name', confidence: 0.9 },
      { column: 'Mobile no.', field: 'email', confidence: 0.7 }, // clash
      { column: 'Notes', field: 'company', confidence: 0.3 }, // not confident
      { column: 'What they do', field: 'favourite_food', confidence: 0.99 }, // not a field
      { column: 'Employer / Org', field: 'company', confidence: 95 }, // not a confidence
      { column: 'Given name', field: 'last_name', confidence: 0.99 }, // never asked about
      null, 'nonsense',
    ] }, prompt.sent, F);
    const m = applySuggestions(rules, F, list);
    expect(m.map((x) => x.field)).toEqual(['first_name', 'last_name', 'email', null, null, null, 'country', null, null]);
    expect(m[2]).toMatchObject({ source: 'ai', confidence: 0.98 });
    expect(() => readSuggestions({}, prompt.sent, F)).toThrow();
  });
  it('tells two columns with the same name apart', () => {
    const sent = [{ col: 0, name: 'Name' }, { col: 3, name: 'Name' }];
    const list = readSuggestions({ mappings: [{ column: 'Name', field: 'first_name', confidence: 1 }, { column: 'Name', field: 'last_name', confidence: 1 }] }, sent, F);
    expect(list.map((s) => s.col)).toEqual([0, 3]);
  });
});

describe('fields', () => {
  it('stops blank and clashing names', () => {
    expect(labelProblem(F, 'phone', ' ')).toMatch(/name/);
    expect(labelProblem(F, 'phone', 'e-mail'.replace('-', ''))).toMatch(/Email/);
    expect(labelProblem(F, 'phone', 'Phone')).toBeNull();
  });
  it('numbers a new field when the name is taken', () => expect(newField(F, 'Email', 'email')).toMatchObject({ id: 'email_2', key: 'email_2', label: 'Email 2' }));
});
