import { describe, expect, it } from 'vitest';
import { parseCsv, readText } from '../src/lib/csv';
import { cleanCsv, cleanJson, rejectedCsv } from '../src/lib/export';
import { applyChanges, CELL_FIXES, dateQuestions, findDuplicates, nameColumns, planFixes } from '../src/lib/fixes';
import { countRows, filterRows, makeChecker, missingRequired, nextProblem, targetsOf, visibleRange } from '../src/lib/rows';
import { addField, assign, commit, editCell, keepUnmatched, mergeAi, redo, removeField, setSkip, startSession, undo, updateField, type Doc } from '../src/lib/session';
import { bigSample, SAMPLE } from '../src/sample';

const IDS = ['first_name', 'last_name', 'email', 'phone', 'company', 'job_title', 'country', 'signup_date'];
const start = (text = SAMPLE) => startSession(readText(text), 'customers-export.csv');
const matched = (text = SAMPLE): Doc => { const { doc } = start(text); return doc.matches.reduce((d, _, col) => (IDS[col] ? assign(d, col, IDS[col]).doc : d), doc); };
const look = (doc: Doc) => { const targets = targetsOf(doc.fields, doc.matches); return { targets, check: makeChecker(targets) }; };

describe('one-click fixes', () => {
  const doc = matched();
  const { targets, check } = look(doc);

  it('previews every change without touching the rows', () => {
    const plan = planFixes(doc.rows, targets, CELL_FIXES, { casing: nameColumns(targets) });
    expect(plan.find((c) => c.line === 3 && c.label === 'Email')).toMatchObject({ from: 'TOMAS@REYES.DEV', to: 'tomas@reyes.dev' });
    expect(plan.find((c) => c.line === 5 && c.label === 'Last name')?.to).toBe('Mensah');
    expect(plan.some((c) => c.from === '03/04/2026' || c.from === '05/01/2025')).toBe(false);
    expect(doc.rows[1]!.cells[2]).toBe('TOMAS@REYES.DEV');
  });
  it('asks about unclear dates, with evidence from the rest of the column', () => {
    expect(dateQuestions(doc.rows, targets)).toEqual([{ col: 7, label: 'Sign-up date', example: '05/01/2025', order: 3, century: 0, dayFirst: 2, monthFirst: 0 }]);
    const plan = planFixes(doc.rows, targets, ['dates'], { dates: { 7: { order: 'dmy' } } });
    expect(plan.find((c) => c.from === '03/04/2026')?.to).toBe('2026-04-03');
  });
  it('only finds exact duplicates, among included rows', () => {
    expect(findDuplicates(doc.rows, targets)).toEqual([{ id: 8, line: 10, of: 8 }]);
    expect(findDuplicates(setSkip(doc, 6, 'Skipped by you').rows, targets)).toEqual([]);
    expect(findDuplicates(editCell(doc, 8, 0, 'mei').rows, targets)).toEqual([]);
  });
  it('leaves only the problems that need a person', () => {
    const rows = applyChanges(doc.rows, planFixes(doc.rows, targets, CELL_FIXES, { dates: { 7: { order: 'dmy' } }, casing: nameColumns(targets) }));
    expect(rows.flatMap((r) => check(r).map((i) => `${r.line} ${i.label}: ${i.message}`))).toEqual([
      '4 Email: not a valid email', '5 Sign-up date: not a real date', '6 Email: missing', '7 Phone: phone number is too short',
    ]);
    expect(planFixes(rows, targets, CELL_FIXES, { casing: nameColumns(targets) })).toEqual([]); // nothing left to do
    expect(rows[2]!.cells[8]).toBe(doc.rows[2]!.cells[8]);
  });
  it('leaves skipped rows alone', () => expect(planFixes(setSkip(doc, 1, 'x').rows, targets, ['emails']).some((c) => c.id === 1)).toBe(false));
});

describe('reviewing rows', () => {
  const doc = matched('First name,Last,Email,Phone\nA,,bad,1\nB,,b@b.co,\nC,,,\n');
  const { targets, check } = look(doc);

  it('counts and filters, keeping rows that were just changed', () => {
    expect(countRows(doc.rows, check)).toEqual({ all: 3, problems: 2, ready: 1, skipped: 0 });
    const fixed = editCell(doc, 2, 2, 'c@c.co');
    expect(filterRows(fixed.rows, check, 'problems', new Set()).map((r) => r.id)).toEqual([0]);
    expect(filterRows(fixed.rows, check, 'problems', new Set([2])).map((r) => r.id)).toEqual([0, 2]);
  });
  it('walks through the problems and wraps round', () => {
    const seen = [];
    let at = null;
    for (let i = 0; i < 4; i++) { at = nextProblem(doc.rows, check, targets, at); seen.push([at!.id, at!.col]); }
    expect(seen).toEqual([[0, 2], [0, 3], [2, 2], [0, 2]]);
    expect(nextProblem(doc.rows, check, targets, { id: 0, col: -1 })).toEqual({ id: 2, col: 2 });
    expect(nextProblem([doc.rows[1]!], check, targets, null)).toBeNull();
    expect(nextProblem(setSkip(doc, 0, 'x').rows, check, targets, null)).toEqual({ id: 2, col: 2 });
  });
  it('re-checks only the edited row', () => {
    const next = editCell(doc, 0, 2, 'a@a.co');
    expect(next.rows[1]).toBe(doc.rows[1]);
    expect(check(next.rows[0]!).map((i) => i.label)).toEqual(['Phone']);
  });
  it('draws a small window of a long list', () => {
    expect(visibleRange(0, 580, 58, 10_000)).toEqual([0, 17]);
    expect(visibleRange(58 * 5000, 580, 58, 10_000)).toEqual([4994, 5017]);
    expect(visibleRange(1e9, 580, 58, 20)).toEqual([13, 20]);
    expect(visibleRange(0, 580, 58, 0)).toEqual([0, 0]);
  });
});

describe('session', () => {
  it('undoes and redoes, going back to the step where the change was made', () => {
    let s = start();
    s = commit(s, assign(s.doc, 1, 'last_name').doc, 'match');
    s = { ...s, step: 'review' };
    s = commit(s, editCell(s.doc, 0, 0, 'Mira'), 'edit');
    const latest = s.doc;
    s = undo(s);
    expect([s.step, s.doc.rows[0]!.cells[0]]).toEqual(['review', 'Amira']);
    s = undo(s);
    expect([s.step, s.doc.matches[1]!.field]).toEqual(['match', null]);
    expect(undo(s)).toBe(s);
    expect(redo(redo(s)).doc).toBe(latest);
    expect(commit(s, s.doc, 'nothing')).toBe(s);
  });
  it('moves a field that is already in use instead of using it twice', () => {
    const { doc, freed } = assign(start().doc, 1, 'first_name');
    expect(freed).toBe(0);
    expect(doc.matches.filter((m) => m.field === 'first_name')).toHaveLength(1);
    expect(doc.matches[0]).toEqual({ field: null, source: 'you' });
  });
  it('never lets a late AI answer override a choice, and keeps it through undo', () => {
    let s = start();
    s = commit(s, assign(s.doc, 1, null).doc, 'leave out Family');
    s = mergeAi(s, [{ col: 1, field: 'last_name', confidence: 1 }, { col: 2, field: 'email', confidence: 0.9 }]);
    expect(s.doc.matches.slice(1, 3).map((m) => m.field)).toEqual([null, 'email']);
    expect(undo(s).doc.matches[2]!.field).toBe('email');
  });
  it('edits the target fields', () => {
    let d = start().doc;
    d = updateField(d, 'first_name', { label: 'Contact Name', required: false });
    expect(d.fields[0]).toMatchObject({ id: 'first_name', key: 'contact_name', label: 'Contact Name', required: false });
    expect(updateField(d, 'phone', { label: 'Email' })).toBe(d);
    expect(missingRequired(d.fields, d.matches).map((f) => f.id)).toEqual(['email']);
    d = removeField(d, 'country');
    expect(d.matches[6]!.field).toBeNull();
  });
  it('can import any file by keeping its columns as new fields', () => {
    const s = start('Order,Placed,Buyer\n1,2024-01-02,a@b.co\n2,2024-01-03,c@d.co');
    const d = keepUnmatched(s.doc, s.headers);
    expect(d.fields.slice(-3).map((f) => [f.key, f.type])).toEqual([['order', 'text'], ['placed', 'date'], ['buyer', 'email']]);
    expect(d.matches.every((m) => m.field)).toBe(true);
    expect(addField(d, 'New field').fields.at(-1)!.key).toBe('new_field');
  });
});

describe('saving', () => {
  const doc = setSkip(matched('First name,Last,Email,Phone,Company,Reason\nA,,a@a.co,+441234567,=1+1,x\nB,,bad,,,\nC,,c@c.co,,,'), 2, 'Skipped by you');
  const { targets, check } = look(doc);
  it('saves clean rows as CSV with formulas made safe', () => {
    expect(parseCsv(cleanCsv(doc.rows, targets, check))).toMatchObject({ headers: ['first_name', 'last_name', 'email', 'phone', 'company', 'job_title'], rows: [['A', '', 'a@a.co', '+441234567', "'=1+1", 'x']] });
  });
  it('saves clean rows as JSON with the values untouched', () => {
    expect(JSON.parse(cleanJson(doc.rows, targets, check))).toEqual([{ first_name: 'A', last_name: null, email: 'a@a.co', phone: '+441234567', company: '=1+1', job_title: 'x' }]);
  });
  it('saves rejected rows with every original column, the row number and the reason', () => {
    const t = parseCsv(rejectedCsv(doc.rows, ['First name', 'Last', 'Email', 'Phone', 'Company', 'Reason'], check));
    expect(t.headers.slice(-3)).toEqual(['Reason', 'Row in file', 'Reason 2']);
    expect(t.rows.map((r) => r.slice(-2))).toEqual([['3', 'Email: not a valid email'], ['4', 'Skipped by you']]);
  });
});

it('plans, checks and applies every fix to 10,000 rows quickly', () => {
  const doc = matched(bigSample(10_000));
  const { targets, check } = look(doc);
  const begin = performance.now();
  const rows = applyChanges(doc.rows, planFixes(doc.rows, targets, CELL_FIXES, { dates: { 7: { order: 'dmy' } }, casing: nameColumns(targets) }));
  const n = countRows(rows, check);
  expect(performance.now() - begin).toBeLessThan(2000);
  expect(findDuplicates(rows, targets).length).toBeGreaterThan(10);
  expect(n.ready).toBeGreaterThan(9000);
  expect(n.problems).toBeGreaterThan(100);
});
