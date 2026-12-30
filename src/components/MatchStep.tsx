import { useMemo } from 'react';
import { samplesOf, type Match } from '../lib/match';
import { missingRequired } from '../lib/rows';
import { addField, assign, keepUnmatched, type Doc, type Session } from '../lib/session';
import { looksRight } from '../lib/values';
import { FieldsEditor } from './FieldsEditor';

export type AiState = 'idle' | 'working' | 'done' | 'failed' | 'off';
export type Change = (edit: (doc: Doc) => Doc, did: string) => void;

const NEW = '+new';
const FIT_ROWS = 1000;

function why(m: Match, header: string, label: string | undefined, ai: AiState): string {
  if (m.source === 'rule') return m.via === 'name' ? 'Matched by rule: same name as the field' : `Matched by rule: "${header}" is another name for ${label}`;
  if (m.source === 'ai') return `AI suggestion, ${Math.round((m.confidence ?? 0) * 100)}% sure, from the name and samples`;
  if (m.source === 'you') return m.field ? 'Chosen by you' : 'Left out';
  return ai === 'working' ? 'Asking the AI…' : ai === 'done' ? 'No confident match, so it is left out' : 'Not matched yet';
}

interface Props { session: Session; ai: AiState; change: Change; onAskAi: () => void; onNext: () => void }

export function MatchStep({ session, ai, change, onAskAi, onNext }: Props) {
  const { headers, doc, notes, name } = session;
  const { fields, matches, rows } = doc;
  const samples = useMemo(() => { const cells = rows.map((r) => r.cells); return headers.map((_, i) => samplesOf(cells, i, 3)); }, [rows, headers]);
  const fits = useMemo(() => matches.map((m, col) => {
    const f = fields.find((f) => f.id === m.field);
    if (!f || f.type === 'text') return null;
    const filled = rows.slice(0, FIT_ROWS).map((r) => r.cells[col] ?? '').filter((v) => v.trim());
    const wrong = filled.filter((v) => !looksRight(v, f.type)).length;
    return wrong ? `${wrong.toLocaleString('en')} of ${filled.length.toLocaleString('en')} values checked ${wrong === 1 ? "doesn't" : "don't"} look like ${f.type === 'email' ? 'an email' : `a ${f.type}`}` : null;
  }), [matches, fields, rows]);

  const missing = missingRequired(fields, matches);
  const mapped = matches.filter((m) => m.field).length;
  const unmatched = matches.length - mapped;
  const blocked = missing.length > 0 || !mapped;

  function choose(col: number, value: string) {
    const header = headers[col]!;
    if (value === NEW) return change((d) => addField(d, header, col), `Added a field for ${header}`);
    const label = fields.find((f) => f.id === value)?.label;
    const { freed } = assign(doc, col, value || null);
    change((d) => assign(d, col, value || null).doc, !label ? `${header} is left out`
      : freed === null ? `${label} now comes from ${header}` : `${label} now comes from ${header}, so ${headers[freed]} is left out`);
  }

  return (
    <>
      <section className="panel bar" aria-labelledby="map-h">
        <div>
          <h2 id="map-h" tabIndex={-1} data-step>Match columns</h2>
          <p role="status">
            {name}, {rows.length.toLocaleString('en')} {rows.length === 1 ? 'row' : 'rows'}.{' '}
            {ai === 'working' ? 'The rules matched what they could. Asking the AI about the rest…'
              : ai === 'failed' ? "The AI didn't answer, so match the remaining columns yourself or ask again."
              : ai === 'off' ? 'Matched by rules only.' : 'Check the matches and change any that look wrong.'}
          </p>
          {missing.length > 0 && ai !== 'working' && <p className="error">Still needed: {missing.map((f) => f.label).join(' and ')}. Choose a column for {missing.length > 1 ? 'them' : 'it'}, or untick Required.</p>}
          {!mapped && !missing.length && <p className="error">Match at least one column to continue.</p>}
        </div>
        <div className="actions">
          {(ai === 'failed' || ai === 'off') && unmatched > 0 && <button onClick={onAskAi}>{ai === 'failed' ? 'Ask the AI again' : 'Ask the AI'}</button>}
          <button className="primary" disabled={blocked} onClick={onNext}>Check {rows.length.toLocaleString('en')} {rows.length === 1 ? 'row' : 'rows'}</button>
        </div>
      </section>
      {notes.map((n) => <p key={n} className="note">{n}</p>)}

      <div className="columns">
        <section className="panel" aria-labelledby="cols-h">
          <div className="head">
            <h2 id="cols-h">Columns in your file</h2>
            {unmatched > 0 && ai !== 'working' && <button onClick={() => change((d) => keepUnmatched(d, headers), `Added ${unmatched} new ${unmatched === 1 ? 'field' : 'fields'}`)}>{unmatched === 1 ? 'Keep the other column as a new field' : `Keep the other ${unmatched} columns as new fields`}</button>}
          </div>
          <ul className="map">
            {headers.map((h, col) => {
              const m = matches[col]!;
              const label = fields.find((f) => f.id === m.field)?.label;
              return (
                <li key={col}>
                  <div className="from">
                    <strong>{h}</strong>
                    <span className="samples">{samples[col]!.length ? samples[col]!.map((s, i) => <span key={i}>{s}</span>) : <span>No values</span>}</span>
                  </div>
                  <div className="to">
                    <select aria-label={`Import ${h} as`} aria-describedby={`why-${col}`} value={m.field ?? ''} onChange={(e) => choose(col, e.target.value)}>
                      <option value="">Don't import</option>
                      {fields.map((f) => {
                        const at = matches.findIndex((x) => x.field === f.id);
                        return <option key={f.id} value={f.id}>{f.label}{at >= 0 && at !== col ? ` (move from ${headers[at]})` : f.required ? ' (required)' : ''}</option>;
                      })}
                      {!m.field && <option value={NEW}>A new field called {h}</option>}
                    </select>
                    <span id={`why-${col}`} className={`why ${m.field ? m.source : 'none'}`}>{why(m, h, label, ai)}</span>
                    {fits[col] && <span className="why wrong">{fits[col]}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
        <FieldsEditor doc={doc} headers={headers} change={change} />
      </div>
    </>
  );
}
