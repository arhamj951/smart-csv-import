import { useMemo, useRef, useState } from 'react';
import { parseCsv, toCsv, type Table } from './lib/csv';
import { FIELDS } from './lib/fields';
import { ruleMatch, type Match } from './lib/match';
import { checkRows, missingRequired } from './lib/rows';
import { aiMatch } from './ai';
import { SAMPLE, SAMPLE_NAME } from './sample';

const REPO = 'https://github.com/arhamj951/smart-csv-import';
type Step = 'upload' | 'match' | 'done';

export function App() {
  const [step, setStep] = useState<Step>('upload');
  const [fileName, setFileName] = useState('');
  const [table, setTable] = useState<Table | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [aiState, setAiState] = useState<'idle' | 'working' | 'done' | 'failed'>('idle');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  async function load(text: string, name: string) {
    setError('');
    const t = parseCsv(text);
    if (!t.headers.length || !t.rows.length) { setError("That file has no rows to import. Check it's a CSV with a header row."); return; }
    if (t.rows.length > 5000) { setError('This demo handles up to 5,000 rows. Try a smaller file.'); return; }
    const rules = ruleMatch(t.headers);
    setTable(t); setFileName(name); setMatches(rules); setStep('match');
    if (rules.every((m) => m.field)) { setAiState('done'); return; }
    setAiState('working');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30_000);
    try { setMatches(await aiMatch(t, rules, ctrl.signal)); setAiState('done'); }
    catch (e) { console.warn('Smart CSV Import: AI unavailable', e); setAiState('failed'); }
    finally { clearTimeout(timer); }
  }

  const results = useMemo(() => (table ? checkRows(table, matches) : []), [table, matches]);
  const good = results.filter((r) => !r.errors.length);
  const badRows = results.filter((r) => r.errors.length);
  const missing = missingRequired(matches);
  const mappedFields = FIELDS.filter((f) => matches.some((m) => m.field === f.key));

  const choose = (col: number, field: string) => setMatches((ms) => ms.map((m, i) => {
    if (i === col) return field ? { field, source: 'you' } : { field: null, source: null };
    return field && m.field === field ? { field: null, source: null } : m; // a field can only be used once
  }));

  function download() {
    const csv = toCsv(mappedFields.map((f) => f.key), good.map((r) => mappedFields.map((f) => r.values[f.key] ?? '')));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = fileName.replace(/\.csv$/i, '') + '-clean.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const reset = () => { setStep('upload'); setTable(null); setMatches([]); setAiState('idle'); setError(''); };

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>Smart CSV Import</h1>
          <p className="lede">Bring a spreadsheet with whatever column names it has. Columns are matched to the import by simple rules first and AI second, you check the matches, and every row is cleaned and checked before it goes in.</p>
        </div>
        <nav className="top-links">{step !== 'upload' && <button className="ghost" onClick={reset}>Start over</button>}<a className="ghost" href={REPO}>Code on GitHub</a></nav>
      </header>

      <ol className="stepper" aria-label="Progress">
        {(['upload', 'match', 'done'] as Step[]).map((s, i) => (
          <li key={s} className={step === s ? 'on' : (['upload', 'match', 'done'].indexOf(step) > i ? 'past' : '')} aria-current={step === s ? 'step' : undefined}>
            {['Choose a file', 'Match columns', 'Import'][i]}
          </li>
        ))}
      </ol>

      {step === 'upload' && (
        <section className="panel drop" onDragOver={(e) => e.preventDefault()} onDrop={async (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) load(await f.text(), f.name); }}>
          <h2>Choose a CSV file</h2>
          <p className="empty">Drop it here, or pick one. Commas, semicolons and tabs all work. Nothing leaves your browser except the column names and a few sample values, which go to the AI.</p>
          <div className="actions center">
            <button className="primary" onClick={() => fileInput.current?.click()}>Choose a file</button>
            <button className="secondary" onClick={() => load(SAMPLE, SAMPLE_NAME)}>Use a messy sample</button>
          </div>
          <input ref={fileInput} type="file" accept=".csv,text/csv,.tsv,text/plain" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) load(await f.text(), f.name); e.target.value = ''; }} />
          {error && <p className="error">{error}</p>}
        </section>
      )}

      {step === 'match' && table && (
        <div className="grid">
          <section className="panel" aria-labelledby="map-h">
            <div className="panel-head">
              <h2 id="map-h">Match columns</h2>
              <span className="tag">{fileName} · {table.rows.length} rows</span>
            </div>
            <p className="status" aria-live="polite">
              {aiState === 'working' && 'Rules matched what they could. Asking the AI about the rest…'}
              {aiState === 'done' && 'Check the matches below. Change any that look wrong.'}
              {aiState === 'failed' && "The AI didn't respond, so only the rule matches are filled in. Match the rest yourself."}
            </p>
            <table className="map">
              <thead><tr><th>Your column</th><th>Sample</th><th>Imports as</th></tr></thead>
              <tbody>
                {table.headers.map((h, i) => {
                  const m = matches[i]!;
                  return (
                    <tr key={i}>
                      <td className="col">{h}</td>
                      <td className="sample">{table.rows.map((r) => r[i]).find(Boolean) ?? '—'}</td>
                      <td>
                        <select aria-label={`Import ${h} as`} value={m.field ?? ''} onChange={(e) => choose(i, e.target.value)}>
                          <option value="">Don't import</option>
                          {FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}{f.required ? ' (required)' : ''}</option>)}
                        </select>
                        {m.source && <span className={`src ${m.source}`}>{m.source === 'rule' ? 'Matched by name' : m.source === 'ai' ? `AI suggested · ${Math.round((m.confidence ?? 0) * 100)}% sure` : 'Your choice'}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <section className="panel" aria-labelledby="check-h" aria-live="polite">
            <div className="panel-head">
              <h2 id="check-h">Row check</h2>
              <span className="tag">{good.length} ready · {badRows.length} with problems</span>
            </div>
            {missing.length > 0 ? (
              <p className="error">Match a column to {missing.map((f) => f.label).join(' and ')} to continue. {missing.length > 1 ? 'They are' : 'It is'} required.</p>
            ) : (
              <>
                {badRows.length > 0 && (
                  <ul className="problems">
                    {badRows.map((r) => (
                      <li key={r.index}><strong>Row {r.index + 2}</strong>{r.errors.map((e, i) => <span key={i}>{e}</span>)}</li>
                    ))}
                  </ul>
                )}
                <p className="hint">Rows with problems are skipped. Everything else is cleaned: emails lower-cased, phone numbers reduced to digits, dates turned into YYYY-MM-DD.</p>
                <div className="actions">
                  <button className="primary" disabled={!good.length} onClick={() => setStep('done')}>Import {good.length} {good.length === 1 ? 'row' : 'rows'}</button>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {step === 'done' && table && (
        <section className="panel" aria-labelledby="done-h">
          <div className="panel-head">
            <h2 id="done-h">Imported {good.length} of {table.rows.length} rows</h2>
            <div className="actions tight"><button className="primary" onClick={download}>Download clean CSV</button></div>
          </div>
          <div className="scroll">
            <table className="preview">
              <thead><tr>{mappedFields.map((f) => <th key={f.key}>{f.label}</th>)}</tr></thead>
              <tbody>{good.map((r) => <tr key={r.index}>{mappedFields.map((f) => <td key={f.key}>{r.values[f.key] ?? ''}</td>)}</tr>)}</tbody>
            </table>
          </div>
          {badRows.length > 0 && <p className="hint">{badRows.length} skipped: {badRows.map((r) => `row ${r.index + 2}`).join(', ')}. Fix them in the file and import again.</p>}
        </section>
      )}

      <footer className="foot">Built by <a href="https://arhamj951.github.io/">Arham Jamshaid</a>. Rules and code do the checking; AI only suggests column matches, and you confirm them.</footer>
    </div>
  );
}

