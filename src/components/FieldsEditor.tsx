import { useEffect, useState } from 'react';
import { labelProblem, type Field } from '../lib/fields';
import { addField, removeField, updateField, type Doc } from '../lib/session';
import { TYPE_LABELS, type FieldType } from '../lib/values';
import type { Change } from './MatchStep';

function NameInput({ field, fields, change }: { field: Field; fields: Field[]; change: Change }) {
  const [draft, setDraft] = useState(field.label);
  useEffect(() => setDraft(field.label), [field.label]);
  const problem = labelProblem(fields, field.id, draft);
  const save = () => {
    if (problem || draft.trim() === field.label) return;
    change((d) => updateField(d, field.id, { label: draft }), `Renamed ${field.label} to ${draft.trim()}`);
  };
  return (
    <div className="name">
      <input aria-label={`Name of ${field.label}`} aria-invalid={!!problem} aria-describedby={problem ? `p-${field.id}` : undefined} value={draft} maxLength={60}
        onChange={(e) => setDraft(e.target.value)} onBlur={save}
        onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setDraft(field.label); }} />
      {problem && <span id={`p-${field.id}`} className="why wrong" role="alert">{problem} Still saved as {field.label}.</span>}
    </div>
  );
}

export function FieldsEditor({ doc, headers, change }: { doc: Doc; headers: string[]; change: Change }) {
  return (
    <section className="panel" aria-labelledby="fields-h">
      <div className="head">
        <h2 id="fields-h">Fields to import into</h2>
        <button onClick={() => change((d) => addField(d, 'New field'), 'Added a field')}>Add a field</button>
      </div>
      <ul className="fields">
        {doc.fields.map((f) => {
          const at = doc.matches.findIndex((m) => m.field === f.id);
          return (
            <li key={f.id}>
              <NameInput field={f} fields={doc.fields} change={change} />
              <select aria-label={`Type of ${f.label}`} value={f.type} onChange={(e) => change((d) => updateField(d, f.id, { type: e.target.value as FieldType }), `${f.label} is now checked as ${e.target.value}`)}>
                {Object.entries(TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <label className="check"><input type="checkbox" checked={f.required} aria-label={`${f.label} is required`}
                onChange={(e) => change((d) => updateField(d, f.id, { required: e.target.checked }), `${f.label} is ${e.target.checked ? 'required' : 'optional'}`)} /><span>Required</span></label>
              <button aria-label={`Remove ${f.label}`} onClick={() => change((d) => removeField(d, f.id), `Removed ${f.label}`)}>Remove</button>
              <span className="source">{at >= 0 ? `From ${headers[at]}` : 'No column yet'}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
