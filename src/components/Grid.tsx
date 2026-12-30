import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { FieldType } from '../lib/values';
import { checkCell, type Checker, type Row, type Spot, type Target } from '../lib/rows';
import { useWindow } from './useWindow';

export const ROW = 58;
/** Column number used for the skip/include button at the end of each row. */
export const ACTION = -1;
const MIN: Record<FieldType, number> = { text: 10, email: 15, phone: 11, date: 11 }; // rem
const SIDES = 4 + 6.5 + 6.5;

export interface Editing extends Spot { start?: string; chain: boolean }
export type Finish = 'enter' | 'tab' | 'back' | 'blur' | 'cancel';

function CellEditor({ value, start, target, onFinish }: { value: string; start?: string; target: Target; onFinish: (how: Finish, value: string) => boolean }) {
  const [draft, setDraft] = useState(start ?? value);
  const box = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  useLayoutEffect(() => { box.current!.focus({ preventScroll: true }); if (start === undefined) box.current!.select(); }, []);
  const finish = (how: Finish) => { if (!done.current) done.current = !onFinish(how, draft); };
  const problem = checkCell(draft, target.field);
  return (
    <div className="editor">
      <textarea ref={box} rows={1} aria-label={target.field.label} aria-invalid={!!problem} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => finish('blur')}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          e.stopPropagation();
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish('enter'); }
          else if (e.key === 'Tab') { e.preventDefault(); finish(e.shiftKey ? 'back' : 'tab'); }
          else if (e.key === 'Escape') { e.preventDefault(); finish('cancel'); }
        }} />
      <span className={problem ? 'msg bad' : 'msg'} role="status">{problem ?? 'Looks good'}</span>
    </div>
  );
}

interface Props {
  rows: Row[]; targets: Target[]; check: Checker; cursor: Spot | null; editing: Editing | null; scrollKey: string;
  onCursor: (s: Spot) => void; onEdit: (e: Editing) => void;
  /** Returns true when the editor should stay open. */
  onFinish: (how: Finish, value: string) => boolean;
  onSet: (s: Spot, value: string) => void; onSkip: (row: Row) => void;
}

/** A spreadsheet-like grid: arrow keys move, Enter or typing edits, and only the rows in view exist in the page. */
export function Grid({ rows, targets, check, cursor, editing, scrollKey, onCursor, onEdit, onFinish, onSet, onSkip }: Props) {
  const { ref, onScroll, from, to } = useWindow(rows.length, ROW);
  const follow = useRef(false);
  const cols = [...targets.map((t) => t.col), ACTION];
  const at = cursor ? rows.findIndex((r) => r.id === cursor.id) : -1;
  const shown = Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
  if (at >= 0 && at < from) shown.unshift(at); // keep the active row alive when it is scrolled away
  else if (at >= to) shown.push(at);
  // One stop for the Tab key: the active cell, or the first one drawn.
  const tabStop: Spot | null = at >= 0 && cursor && cols.includes(cursor.col) ? cursor : rows[from] ? { id: rows[from]!.id, col: cols[0]! } : null;

  useLayoutEffect(() => { ref.current!.scrollTop = 0; }, [scrollKey]);
  const isEditing = !!editing;
  useLayoutEffect(() => {
    if (!cursor || !(follow.current || isEditing || ref.current!.contains(document.activeElement))) return;
    follow.current = false;
    const cell = ref.current!.querySelector<HTMLElement>(`[data-cell="${cursor.id}:${cursor.col}"]`);
    if (!cell) return;
    if (!isEditing) cell.focus({ preventScroll: true });
    cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [cursor, isEditing]);

  function finish(how: Finish, value: string): boolean {
    const stay = onFinish(how, value);
    if (!stay && how !== 'blur') follow.current = true;
    return stay;
  }

  function onKey(e: KeyboardEvent, row: number, col: number) {
    const c = cols.indexOf(col);
    const go = (r: number, k: number) => {
      e.preventDefault();
      follow.current = true;
      onCursor({ id: rows[Math.max(0, Math.min(rows.length - 1, r))]!.id, col: cols[Math.max(0, Math.min(cols.length - 1, k))]! });
    };
    const jump = Math.max(1, Math.floor(ref.current!.clientHeight / ROW) - 1);
    const mod = e.ctrlKey || e.metaKey;
    if (e.altKey) return;
    if (e.key === 'ArrowDown') go(row + 1, c);
    else if (e.key === 'ArrowUp') go(row - 1, c);
    else if (e.key === 'ArrowRight') go(row, c + 1);
    else if (e.key === 'ArrowLeft') go(row, c - 1);
    else if (e.key === 'PageDown') go(row + jump, c);
    else if (e.key === 'PageUp') go(row - jump, c);
    else if (e.key === 'Home') go(mod ? 0 : row, 0);
    else if (e.key === 'End') go(mod ? rows.length - 1 : row, cols.length - 1);
    else if (col === ACTION || mod) return;
    else if (e.key === 'Enter' || e.key === 'F2' || e.key === ' ') { e.preventDefault(); onEdit({ id: rows[row]!.id, col, chain: false }); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onSet({ id: rows[row]!.id, col }, ''); }
    else if (e.key.length === 1 && !e.nativeEvent.isComposing) { e.preventDefault(); onEdit({ id: rows[row]!.id, col, start: e.key, chain: false }); }
  }

  // Every row is its own CSS grid, so the tracks depend only on the field types, never on what a row contains.
  const widths = targets.map((t) => MIN[t.field.type]);
  const template = {
    gridTemplateColumns: `4rem 6.5rem ${widths.map((w) => `minmax(${w}rem, ${w}fr)`).join(' ')} 6.5rem`,
    minWidth: `${widths.reduce((a, b) => a + b, SIDES)}rem`,
  };
  return (
    <div ref={ref} className="grid" role="grid" aria-label="Rows" aria-rowcount={rows.length + 1} aria-colcount={targets.length + 3} onScroll={onScroll} style={{ height: `min(calc(100vh - 13rem), ${rows.length * ROW + 62}px)` }}>
      <div className="tr th" role="row" aria-rowindex={1} style={template}>
        <span role="columnheader" className="num">Row</span><span role="columnheader">Status</span>
        {targets.map((t) => <span key={t.col} role="columnheader">{t.field.label}</span>)}
        <span role="columnheader">Include</span>
      </div>
      <div className="body" role="rowgroup" style={{ height: rows.length * ROW }}>
        {shown.map((i) => {
          const r = rows[i]!;
          const issues = check(r);
          const tab = (col: number) => (tabStop?.id === r.id && tabStop.col === col ? 0 : -1);
          return (
            <div key={r.id} className={`tr${r.skip ? ' skipped' : ''}`} role="row" aria-rowindex={i + 2} style={{ ...template, top: i * ROW }}>
              <span role="rowheader" className="num">{r.line}</span>
              <span role="gridcell" className={`state ${r.skip ? 'skip' : issues.length ? 'bad' : 'ok'}`} title={r.skip ?? undefined}>{r.skip ? 'Skipped' : issues.length ? `${issues.length} to fix` : 'Ready'}</span>
              {targets.map((t) => {
                const value = r.cells[t.col] ?? '';
                if (editing?.id === r.id && editing.col === t.col) {
                  return <div key={t.col} role="gridcell" className="td" data-cell={`${r.id}:${t.col}`}><CellEditor value={value} start={editing.start} target={t} onFinish={finish} /></div>;
                }
                const problem = issues.find((x) => x.col === t.col)?.message;
                const was = r.original[t.col] ?? '';
                return (
                  <div key={t.col} role="gridcell" className={`td${problem && !r.skip ? ' bad' : ''}`} data-cell={`${r.id}:${t.col}`} tabIndex={tab(t.col)} title={problem ? `${value || 'Empty'}: ${problem}` : value || undefined}
                    onClick={() => onEdit({ id: r.id, col: t.col, chain: false })} onFocus={() => { if (cursor?.id !== r.id || cursor.col !== t.col) onCursor({ id: r.id, col: t.col }); }} onKeyDown={(e) => onKey(e, i, t.col)}>
                    <span className="val">{value || <span className="blank">Empty</span>}</span>
                    {problem && !r.skip ? <span className="msg bad">{problem}</span> : was !== value ? <span className="msg was">was {was.trim() || 'empty'}</span> : null}
                  </div>
                );
              })}
              <span role="gridcell" className="act">
                <button data-cell={`${r.id}:${ACTION}`} tabIndex={tab(ACTION)} aria-label={`${r.skip ? 'Include' : 'Skip'} row ${r.line}`} onFocus={() => { if (cursor?.id !== r.id || cursor.col !== ACTION) onCursor({ id: r.id, col: ACTION }); }}
                  onKeyDown={(e) => onKey(e, i, ACTION)} onClick={() => onSkip(r)}>{r.skip ? 'Include' : 'Skip'}</button>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
