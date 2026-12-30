import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { baseName, cleanCsv, cleanJson, rejectedCsv } from '../lib/export';
import { applyChanges, CELL_FIXES, dateQuestions, findDuplicates, nameColumns, planFixes } from '../lib/fixes';
import { checkCell, countRows, filterRows, makeChecker, nextProblem, targetsOf, type Filter, type Row, type Spot } from '../lib/rows';
import { editCell, setSkip, type Session } from '../lib/session';
import { FIX_TITLES, FixDialog, type FixKind } from './FixDialog';
import { Grid, type Editing, type Finish } from './Grid';
import type { Change } from './MatchStep';

const FILTERS: [Filter, string][] = [['all', 'All rows'], ['problems', 'With problems'], ['ready', 'Ready'], ['skipped', 'Skipped']];
const n = (x: number) => x.toLocaleString('en');
const rowsWord = (x: number) => `${n(x)} ${x === 1 ? 'row' : 'rows'}`;

function download(text: string, name: string, type: string) {
  const a = document.createElement('a');
  // The byte-order mark makes Excel read accents correctly.
  a.href = URL.createObjectURL(new Blob([type === 'text/csv' ? '\uFEFF' : '', text], { type: `${type};charset=utf-8` }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

interface Props { session: Session; change: Change; say: (s: string) => void; onBack: () => void }

export function Review({ session, change, say, onBack }: Props) {
  const { fields, matches, rows } = session.doc;
  const targets = useMemo(() => targetsOf(fields, matches), [fields, matches]);
  const check = useMemo(() => makeChecker(targets), [targets]);
  const [filter, setFilter] = useState<Filter>('all');
  const [keep, setKeep] = useState<ReadonlySet<number>>(new Set());
  const [cursor, setCursor] = useState<Spot | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [fixing, setFixing] = useState<FixKind | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const counts = useMemo(() => countRows(rows, check), [rows, check]);
  const visible = useMemo(() => filterRows(rows, check, filter, keep), [rows, check, filter, keep]);
  const later = useDeferredValue(rows); // fix counts can lag a moment behind typing on long files
  const fixes = useMemo(() => {
    const options = { casing: nameColumns(targets) };
    const asks = dateQuestions(later, targets).reduce((k, q) => k + Math.max(q.order, q.century), 0);
    const each = CELL_FIXES.map((kind) => ({ kind: kind as FixKind, count: planFixes(later, targets, [kind], options).length, asks: kind === 'dates' ? asks : 0 }));
    return { list: [...each, { kind: 'duplicates' as FixKind, count: findDuplicates(later, targets).length, asks: 0 }].filter((f) => f.count || f.asks), formats: each.filter((f) => f.count || f.asks).length };
  }, [later, targets]);

  const rejected = counts.problems + counts.skipped;
  const touch = (id: number) => setKeep((k) => new Set(k).add(id));
  const show = (f: Filter) => { setFilter(f); setKeep(new Set()); setCursor(null); setEditing(null); };
  const labelOf = (col: number) => targets.find((t) => t.col === col)?.field.label ?? '';

  function set({ id, col }: Spot, value: string) {
    if (rows[id]!.cells[col] === value) return;
    touch(id);
    change((d) => editCell(d, id, col, value), `Edited ${labelOf(col)} in row ${rows[id]!.line}`);
  }

  function goToProblem(from: Spot | null): boolean {
    const spot = nextProblem(visible, check, targets, from);
    if (!spot || (spot.id === from?.id && spot.col === from.col)) return false;
    setCursor(spot);
    setEditing({ ...spot, chain: true });
    return true;
  }

  function next() {
    if (goToProblem(cursor) || goToProblem(null)) return;
    const spot = nextProblem(rows, check, targets, null);
    if (!spot) return;
    show('all'); setCursor(spot); setEditing({ ...spot, chain: true });
  }

  function finish(how: Finish, value: string): boolean {
    if (!editing) return false;
    const here = { id: editing.id, col: editing.col };
    const target = targets.find((t) => t.col === here.col)!;
    if (how === 'enter' && editing.chain) {
      if (checkCell(value, target.field)) return true; // still wrong: stay, the reason is under the box
      set(here, value);
      if (!goToProblem(here)) { setEditing(null); setCursor(here); }
      return false;
    }
    if (how !== 'cancel') set(here, value);
    setEditing(null);
    if (how === 'blur') return false;
    const c = targets.indexOf(target) + (how === 'tab' ? 1 : how === 'back' ? -1 : 0);
    setCursor({ id: here.id, col: (targets[Math.max(0, Math.min(targets.length - 1, c))] ?? target).col });
    return false;
  }

  const skip = (r: Row) => { touch(r.id); change((d) => setSkip(d, r.id, r.skip ? null : 'Skipped by you'), `${r.skip ? 'Included' : 'Skipped'} row ${r.line}`); };
  const open = (kind: FixKind) => { opener.current = document.activeElement as HTMLElement; setFixing(kind); };
  function close() {
    setFixing(null);
    setTimeout(() => (opener.current?.isConnected ? opener.current : heading.current)?.focus());
  }
  const save = (kind: 'csv' | 'json' | 'rejected') => {
    const base = baseName(session.name);
    if (kind === 'csv') download(cleanCsv(rows, targets, check), `${base}-clean.csv`, 'text/csv');
    if (kind === 'json') download(cleanJson(rows, targets, check), `${base}-clean.json`, 'application/json');
    if (kind === 'rejected') download(rejectedCsv(rows, session.headers, check), `${base}-rejected.csv`, 'text/csv');
    say(kind === 'rejected' ? `Saved ${rowsWord(rejected)} to ${base}-rejected.csv, each with its reason` : `Saved ${rowsWord(counts.ready)} to ${base}-clean.${kind}${rejected ? `. ${rowsWord(rejected)} left out` : ''}`);
  };

  return (
    <section className="panel review" aria-labelledby="rev-h">
      <div className="bar">
        <div>
          <h2 id="rev-h" ref={heading} tabIndex={-1} data-step>{n(counts.ready)} of {rowsWord(rows.length)} ready</h2>
          <p>{counts.problems ? `${rowsWord(counts.problems)} to fix` : 'No problems left'}{counts.skipped ? `, ${n(counts.skipped)} skipped` : ''}. The table shows exactly what will be saved.</p>
        </div>
        <div className="actions">
          <button onClick={onBack}>Change column matches</button>
          <button disabled={!rejected} onClick={() => save('rejected')}>Save rejected rows</button>
          <button disabled={!counts.ready} onClick={() => save('json')}>Save as JSON</button>
          <button className={fixes.formats ? '' : 'primary'} disabled={!counts.ready} onClick={() => save('csv')}>Save as CSV</button>
        </div>
      </div>
      <div className="meter" aria-hidden="true">
        {(['ready', 'problems', 'skipped'] as const).map((k) => <i key={k} className={k} style={{ width: `${(counts[k] / Math.max(1, rows.length)) * 100}%` }} />)}
      </div>

      <div className="tools" role="group" aria-label="One-click fixes">
        {fixes.formats > 1 && <button className="primary" onClick={() => open('all')}>Preview all format fixes</button>}
        {fixes.list.map((f) => (
          <button key={f.kind} className={fixes.formats === 1 && f.kind !== 'duplicates' ? 'primary' : ''} onClick={() => open(f.kind)}>
            {FIX_TITLES[f.kind]} ({[f.count && n(f.count), f.asks && `${n(f.asks)} unclear`].filter(Boolean).join(', ')})
          </button>
        ))}
        {!fixes.list.length && <p>Nothing left for the one-click fixes.{counts.problems ? ' The rest need a person: use Next problem.' : ''}</p>}
      </div>

      <div className="tools">
        <div className="tabs" role="group" aria-label="Show">
          {FILTERS.map(([f, label]) => <button key={f} aria-pressed={filter === f} onClick={() => show(f)}>{label} ({n(counts[f])})</button>)}
        </div>
        <button disabled={!counts.problems} onClick={next}>Next problem</button>
        <p className="hint">{editing?.chain ? 'Enter saves and opens the next problem. Escape leaves it as it was.' : 'Select a cell to edit it. Enter saves, Escape cancels.'}</p>
      </div>

      {visible.length ? (
        <Grid rows={visible} targets={targets} check={check} cursor={cursor} editing={editing} scrollKey={filter} onCursor={setCursor}
          onEdit={(e) => { setCursor({ id: e.id, col: e.col }); setEditing(e); }} onFinish={finish} onSet={set} onSkip={skip} />
      ) : <p className="empty">{filter === 'problems' ? 'No rows with problems.' : filter === 'ready' ? 'No rows are ready yet. Start with the fixes above.' : 'No skipped rows.'}</p>}

      {fixing && (
        <FixDialog kind={fixing} rows={rows} targets={targets} onClose={close}
          onCells={(cs) => { change((d) => ({ ...d, rows: applyChanges(d.rows, cs) }), `Changed ${n(cs.length)} ${cs.length === 1 ? 'value' : 'values'}`); setKeep(new Set()); close(); }}
          onDuplicates={(ds) => {
            const of = new Map(ds.map((d) => [d.id, d.of]));
            change((d) => ({ ...d, rows: d.rows.map((r) => (of.has(r.id) ? { ...r, skip: `Exact duplicate of row ${of.get(r.id)}` } : r)) }), `Skipped ${n(ds.length)} duplicate ${ds.length === 1 ? 'row' : 'rows'}`);
            setKeep(new Set()); close();
          }} />
      )}
    </section>
  );
}
