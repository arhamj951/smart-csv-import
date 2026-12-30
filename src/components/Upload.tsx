import { useRef } from 'react';

interface Props {
  dragging: boolean; reading: string; error: string; useAi: boolean; previous: string | null;
  onFile: (f: File) => void; onSample: (big: boolean) => void; onUseAi: (on: boolean) => void; onResume: () => void;
}

export function Upload({ dragging, reading, error, useAi, previous, onFile, onSample, onUseAi, onResume }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <section className={`panel drop${dragging ? ' over' : ''}`} aria-busy={!!reading}>
      <h2 tabIndex={-1} data-step>{dragging ? 'Drop the file to open it' : 'Choose a CSV or TSV file'}</h2>
      <p>Drop it anywhere on this page, or paste cells copied from a spreadsheet. The separator is detected for you, and files can have up to 50,000 rows.</p>
      <div className="actions">
        <button className="primary" disabled={!!reading} onClick={() => input.current?.click()}>Choose a file</button>
        <button disabled={!!reading} onClick={() => onSample(false)}>Try a messy sample</button>
        <button disabled={!!reading} onClick={() => onSample(true)}>Try 10,000 rows</button>
      </div>
      <input ref={input} type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" hidden
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
      <p className="said" role="status">{reading && `Reading ${reading}…`}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <label className="check">
        <input type="checkbox" checked={useAi} onChange={(e) => onUseAi(e.target.checked)} />
        <span>Ask AI about columns the rules can't match. It is sent the field names, those column names and up to four sample values from each. Everything else stays in your browser.</span>
      </label>
      {previous && <p className="resume">You still have {previous} open. <button onClick={onResume}>Go back to it</button></p>}
    </section>
  );
}
