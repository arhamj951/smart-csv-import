import { useEffect, useRef, useState } from 'react';
import { MAX_BYTES, readBytes, readText, type Table } from './lib/csv';
import { missingRequired } from './lib/rows';
import { commit, mergeAi, redo, startSession, undo, type Doc, type Session } from './lib/session';
import { aiMatch } from './ai';
import { bigSample, SAMPLE, SAMPLE_NAME } from './sample';
import { MatchStep, type AiState } from './components/MatchStep';
import { Review } from './components/Review';
import { Upload } from './components/Upload';

const REPO = 'https://github.com/arhamj951/smart-csv-import';
const STEPS = ['Choose a file', 'Match columns', 'Fix and save'];
const paint = () => new Promise((r) => setTimeout(r, 30));

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [previous, setPrevious] = useState<Session | null>(null);
  const [ai, setAi] = useState<AiState>('idle');
  const [useAi, setUseAi] = useState(true);
  const [reading, setReading] = useState('');
  const [error, setError] = useState('');
  const [said, setSaid] = useState('');
  const [dragging, setDragging] = useState(false);
  const asking = useRef<AbortController | null>(null);
  const loads = useRef(0);

  const step = !session ? 0 : session.step === 'match' ? 1 : 2;
  const ready = !!session && !missingRequired(session.doc.fields, session.doc.matches).length && session.doc.matches.some((m) => m.field);

  const stopAi = () => { asking.current?.abort(); asking.current = null; };

  async function askAi(s: Session) {
    stopAi();
    const ctrl = new AbortController();
    asking.current = ctrl;
    setAi('working');
    const timer = setTimeout(() => ctrl.abort(), 30_000);
    try {
      const list = await aiMatch(s.headers, s.doc, ctrl.signal);
      if (asking.current !== ctrl) return;
      setSession((now) => now && mergeAi(now, list));
      setAi('done');
    } catch (e) {
      if (asking.current !== ctrl) return; // stopped on purpose
      console.warn('Smart CSV Import: AI unavailable', e);
      setAi('failed');
    } finally { clearTimeout(timer); }
  }

  /** `read` may throw an Error with a message for the person. */
  async function load(name: string, read: () => Promise<Table> | Table) {
    const turn = ++loads.current;
    setError(''); setSaid(''); setReading(name);
    await paint();
    try {
      const table = await read();
      if (turn !== loads.current) return;
      const s = startSession(table, name);
      setSession(s); setPrevious(null);
      const unmatched = s.doc.matches.some((m) => !m.field);
      if (unmatched && useAi) askAi(s);
      else setAi(unmatched ? 'off' : 'done');
    } catch (e) {
      if (turn === loads.current) setError(e instanceof Error && e.message ? e.message : "That file couldn't be read.");
    } finally { if (turn === loads.current) setReading(''); }
  }

  const loadFile = (f: File) => load(f.name, async () => {
    if (f.size > MAX_BYTES) throw new Error('That file is over 25 MB. Split it and try again.');
    return readBytes(new Uint8Array(await f.arrayBuffer()));
  });
  const loadSample = (big: boolean) => load(big ? 'customers-10000.csv' : SAMPLE_NAME, () => readText(big ? bigSample(10_000) : SAMPLE));

  const change = (edit: (d: Doc) => Doc, did: string) => { setSession((s) => s && commit(s, edit(s.doc), did)); setSaid(did); };
  const back = () => { const last = session?.past.at(-1); if (last) { setSession(undo(session!)); setSaid(`Undone: ${last.did}`); } };
  const again = () => { const next = session?.future[0]; if (next) { setSession(redo(session!)); setSaid(`Redone: ${next.did}`); } };
  const go = (to: Session['step']) => {
    if (to === 'review' && ai === 'working') { stopAi(); setAi('off'); }
    setSaid('');
    setSession((s) => s && { ...s, step: to });
  };
  const startOver = () => { if (ai === 'working') { stopAi(); setAi('off'); } setPrevious(session); setSession(null); setSaid(''); setError(''); };

  // Page-wide drop, paste and undo keys. The ref always holds this render's handlers.
  const live = { drop(f: File | undefined) {
    if (!f) return;
    if (session) setSaid('Choose Start over before opening another file'); else loadFile(f);
  }, paste(e: ClipboardEvent) {
    const text = e.clipboardData?.getData('text/plain');
    if (!session && text?.trim()) load('pasted-cells.csv', () => readText(text));
  }, key(e: KeyboardEvent) {
    const typing = (e.target as HTMLElement).closest?.('input:not([type=checkbox]), textarea, dialog');
    if (typing || !(e.metaKey || e.ctrlKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); back(); }
    else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); again(); }
  } };
  const handlers = useRef(live);
  useEffect(() => { handlers.current = live; });
  useEffect(() => {
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setDragging(true); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDragging(false); };
    const drop = (e: DragEvent) => { setDragging(false); if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); handlers.current.drop(e.dataTransfer.files[0]); } };
    const paste = (e: ClipboardEvent) => handlers.current.paste(e);
    const key = (e: KeyboardEvent) => handlers.current.key(e);
    window.addEventListener('dragover', over); window.addEventListener('dragleave', leave); window.addEventListener('drop', drop);
    window.addEventListener('paste', paste); window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('dragover', over); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop);
      window.removeEventListener('paste', paste); window.removeEventListener('keydown', key);
    };
  }, []);

  const shown = useRef(0);
  useEffect(() => {
    if (shown.current !== step) document.querySelector<HTMLElement>('h2[data-step]')?.focus();
    shown.current = step;
  }, [step]);

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>Smart CSV Import</h1>
          <p>Turn a messy spreadsheet into a clean file. Rules match the columns first, AI helps with the rest, and every row is checked.</p>
        </div>
        <nav aria-label="Site">
          {session && <button onClick={startOver}>Start over</button>}
          <a className="button" href={REPO}>Code on GitHub</a>
          <a href="https://arhamj951.github.io/">By Arham Jamshaid</a>
        </nav>
      </header>

      <div className="steps">
        <ol aria-label="Progress">
          {STEPS.map((label, i) => (
            <li key={label} aria-current={step === i ? 'step' : undefined}>
              {session && i > 0 && i !== step ? <button disabled={i === 2 && !ready} onClick={() => go(i === 1 ? 'match' : 'review')}><b>{i + 1}</b> {label}</button> : <span><b>{i + 1}</b> {label}</span>}
            </li>
          ))}
        </ol>
        {session && (
          <div className="undo">
            <p className="said" role="status">{said}</p>
            <button disabled={!session.past.length} onClick={back}>Undo</button>
            <button disabled={!session.future.length} onClick={again}>Redo</button>
          </div>
        )}
      </div>

      <main>
        {!session && <Upload dragging={dragging} reading={reading} error={error} useAi={useAi} previous={previous?.name ?? null}
          onFile={loadFile} onSample={loadSample} onUseAi={setUseAi} onResume={() => { loads.current++; setReading(''); setSession(previous); setPrevious(null); }} />}
        {session?.step === 'match' && <MatchStep session={session} ai={ai} change={change} onAskAi={() => askAi(session)} onNext={() => go('review')} />}
        {session?.step === 'review' && <Review session={session} change={change} say={setSaid} onBack={() => go('match')} />}
      </main>
    </div>
  );
}
