import { useEffect, useMemo, useRef, useState } from 'react';
import { CELL_FIXES, dateQuestions, findDuplicates, nameColumns, planFixes, type CellChange, type CellFix, type Duplicate } from '../lib/fixes';
import type { Row, Target } from '../lib/rows';
import type { DateAnswers } from '../lib/values';
import { useWindow } from './useWindow';

export type FixKind = CellFix | 'all' | 'duplicates';
export const FIX_TITLES: Record<FixKind, string> = {
  all: 'All format fixes', trim: 'Trim spaces', emails: 'Tidy emails', phones: 'Tidy phone numbers', dates: 'Convert dates', casing: 'Fix capital letters', duplicates: 'Skip duplicate rows',
};
const ABOUT: Record<FixKind, string> = {
  all: 'Spaces, emails, phone numbers, dates and names in capitals, in one go.',
  trim: 'Removes spaces at the start and end, and repeated spaces inside.',
  emails: 'Lower-cases valid emails and removes extras such as "mailto:".',
  phones: 'Keeps the digits and a leading plus. Numbers that look wrong are left for you.',
  dates: 'Rewrites dates as YYYY-MM-DD. Times are dropped.',
  casing: 'Only changes values that are all capitals or all lower case. Pick the columns it may touch.',
  duplicates: 'Rows where every imported value is the same as an earlier row. They go to the rejected file, and you can include them again.',
};
const LINE = 64;
const n = (x: number) => x.toLocaleString('en');

/** Make spaces that are about to be removed visible. */
function Spaces({ text }: { text: string }) {
  return <>{text.split(/(^\s+|\s{2,}|\s+$)/).map((p, i) => (i % 2 ? <mark key={i}>{p.replace(/\s/g, '\u00a0')}</mark> : p))}</>;
}

interface Props { kind: FixKind; rows: Row[]; targets: Target[]; onClose: () => void; onCells: (c: CellChange[]) => void; onDuplicates: (d: Duplicate[]) => void }

export function FixDialog({ kind, rows, targets, onClose, onCells, onDuplicates }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!box.current!.open) box.current!.showModal(); }, []);
  const [answers, setAnswers] = useState<Record<number, DateAnswers>>({});
  const [casing, setCasing] = useState(() => nameColumns(targets));
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());

  const questions = useMemo(() => (kind === 'all' || kind === 'dates' ? dateQuestions(rows, targets) : []), [kind, rows, targets]);
  const cells = useMemo(() => (kind === 'duplicates' ? [] : planFixes(rows, targets, kind === 'all' ? CELL_FIXES : [kind], { dates: answers, casing })), [kind, rows, targets, answers, casing]);
  const dupes = useMemo(() => (kind === 'duplicates' ? findDuplicates(rows, targets) : []), [kind, rows, targets]);
  const items = kind === 'duplicates'
    ? dupes.map((d) => ({ key: `${d.id}`, line: d.line, label: 'whole row', from: targets.map((t) => rows[d.id]!.cells[t.col]).filter(Boolean).join(', '), to: `Skipped, same as row ${d.of}` }))
    : cells.map((c) => ({ key: `${c.id}:${c.col}`, line: c.line, label: c.label, from: c.from, to: c.to || 'Empty' }));
  const on = items.reduce((k, i) => k + (off.has(i.key) ? 0 : 1), 0);
  const list = useWindow(items.length, LINE);

  const answer = (col: number, a: DateAnswers) => setAnswers((s) => ({ ...s, [col]: { ...s[col], ...a } }));
  const toggle = (key: string) => setOff((s) => { const next = new Set(s); if (!next.delete(key)) next.add(key); return next; });
  const apply = () => (kind === 'duplicates' ? onDuplicates(dupes.filter((d) => !off.has(`${d.id}`))) : onCells(cells.filter((c) => !off.has(`${c.id}:${c.col}`))));

  return (
    <dialog ref={box} aria-labelledby="fix-h" onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet">
        <h2 id="fix-h">{FIX_TITLES[kind]}</h2>
        <p>{ABOUT[kind]}</p>

        {questions.map((q) => (
          <div key={q.col} className="ask">
            {q.order > 0 && (
              <fieldset>
                <legend>{q.label}: {n(q.order)} {q.order === 1 ? 'date' : 'dates'} could be read two ways, such as {q.example}. Which comes first?</legend>
                <div className="options">
                  {(['dmy', 'mdy'] as const).map((o) => <label key={o}><input type="radio" name={`order-${q.col}`} checked={answers[q.col]?.order === o} onChange={() => answer(q.col, { order: o })} /><span>{o === 'dmy' ? 'Day first' : 'Month first'}</span></label>)}
                </div>
                {(q.dayFirst > 0 || q.monthFirst > 0) && <p className="hint">Other dates in this column that can only be read one way: {n(q.dayFirst)} day first, {n(q.monthFirst)} month first.</p>}
              </fieldset>
            )}
            {q.century > 0 && (
              <fieldset>
                <legend>{q.label}: {n(q.century)} {q.century === 1 ? 'date has' : 'dates have'} a two-digit year. Which century?</legend>
                <div className="options">
                  {([1900, 2000] as const).map((c) => <label key={c}><input type="radio" name={`century-${q.col}`} checked={answers[q.col]?.century === c} onChange={() => answer(q.col, { century: c })} /><span>{c}s</span></label>)}
                </div>
              </fieldset>
            )}
            <p className="hint">Leave this unanswered to keep those dates as they are.</p>
          </div>
        ))}

        {(kind === 'casing' || kind === 'all') && targets.some((t) => t.field.type === 'text') && (
          <fieldset>
            <legend>Fix capital letters in</legend>
            <div className="options">
              {targets.filter((t) => t.field.type === 'text').map((t) => (
                <label key={t.col}><input type="checkbox" checked={casing.includes(t.col)} onChange={() => setCasing((s) => (s.includes(t.col) ? s.filter((c) => c !== t.col) : [...s, t.col]))} /><span>{t.field.label}</span></label>
              ))}
            </div>
          </fieldset>
        )}

        <div className="head">
          <p role="status"><strong>{items.length ? `${n(on)} of ${n(items.length)} changes ticked` : 'No changes to make with these settings'}</strong></p>
          {items.length > 0 && <button onClick={() => setOff(on ? new Set(items.map((i) => i.key)) : new Set())}>{on ? 'Untick all' : 'Tick all'}</button>}
        </div>
        <div className="changes" ref={list.ref} onScroll={list.onScroll} style={{ height: `min(40vh, ${items.length * LINE}px)` }}>
          <ul style={{ height: items.length * LINE }}>
            {items.slice(list.from, list.to).map((i, k) => (
              <li key={i.key} style={{ top: (list.from + k) * LINE }}>
                <label>
                  <input type="checkbox" checked={!off.has(i.key)} onChange={() => toggle(i.key)} />
                  <span className="where">Row {i.line}, {i.label}</span>
                  <del><Spaces text={i.from} /></del>
                  <ins>{i.to}</ins>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div className="actions end">
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!on} onClick={apply}>{kind === 'duplicates' ? `Skip ${n(on)} ${on === 1 ? 'row' : 'rows'}` : `Change ${n(on)} ${on === 1 ? 'value' : 'values'}`}</button>
        </div>
      </div>
    </dialog>
  );
}
