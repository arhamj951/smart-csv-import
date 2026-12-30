/** Small, dependency-free CSV reader and writer. */
export interface Table {
  headers: string[];
  rows: string[][];
  /** Row number of each entry in `rows`, as a spreadsheet would show it (blank rows are dropped but still counted). */
  lines: number[];
  delimiter: string;
  /** Things worth telling the person about how the file was read. */
  notes: string[];
}

const DELIMITERS = [',', ';', '\t', '|'];

/** Count each delimiter outside quotes in the first rows, and prefer the one that splits every row the same way. */
export function detectDelimiter(text: string): string {
  const records: number[][] = [];
  let counts = DELIMITERS.map(() => 0);
  let quoted = false;
  let blank = true;
  const end = () => { if (!blank) records.push(counts); counts = DELIMITERS.map(() => 0); blank = true; };
  for (let i = 0; i < text.length && i < 100_000 && records.length < 25; i++) {
    const ch = text[i]!;
    if (ch === '"') { quoted = !quoted; blank = false; }
    else if (quoted) continue;
    else if (ch === '\n' || ch === '\r') end();
    else {
      const d = DELIMITERS.indexOf(ch);
      if (d >= 0) counts[d]!++;
      if (ch.trim() || d >= 0) blank = false;
    }
  }
  if (records.length < 25) end();
  const head = records[0] ?? [];
  let best = ',';
  let bestScore = 0;
  DELIMITERS.forEach((d, i) => {
    const n = head[i] ?? 0;
    const score = n * (records.filter((r) => r[i] === n).length / records.length);
    if (score > bestScore) { best = d; bestScore = score; }
  });
  return best;
}

export function parseCsv(input: string, forced?: string): Table {
  let text = input.replace(/^\uFEFF/, '');
  const hint = text.match(/^sep=(.)\r?\n/i); // Excel's own "sep=;" first line
  if (hint) text = text.slice(hint[0].length);
  const delimiter = forced ?? hint?.[1] ?? detectDelimiter(text);

  const rows: string[][] = [];
  const lines: number[] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closed = false;
  let line = 1;
  let openedAt = 0;
  const endRow = () => {
    row.push(field); field = ''; closed = false;
    if (row.some((c) => c.trim() !== '')) { rows.push(row); lines.push(line); }
    row = []; line++;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === '"' && field === '' && !closed) { quoted = true; openedAt = line; }
    else if (ch === delimiter) { row.push(field); field = ''; closed = false; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else field += ch;
  }
  if (field || row.length) endRow();

  const notes: string[] = [];
  if (quoted) notes.push(`A quote mark opened in row ${openedAt} is never closed, so everything after it was read as one cell. Check the end of the file.`);

  const first = rows.shift() ?? [];
  lines.shift();
  // Rows wider than the header keep their extra values in added columns instead of losing them.
  let width = first.length;
  const wide: number[] = [];
  rows.forEach((r, i) => {
    let used = r.length;
    while (used > first.length && !r[used - 1]!.trim()) used--;
    if (used > first.length) { wide.push(lines[i]!); width = Math.max(width, used); }
  });
  if (wide.length) {
    const list = wide.slice(0, 5).join(', ') + (wide.length > 5 ? ' and more' : '');
    notes.push(`${wide.length === 1 ? 'Row' : 'Rows'} ${list} ${wide.length === 1 ? 'has' : 'have'} more cells than the header row. The extra values are kept in added columns, but check those rows line up.`);
  }
  const headers = Array.from({ length: width }, (_, i) => first[i]?.trim() || `Column ${i + 1}`);
  return { headers, rows: rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? '')), lines, delimiter, notes };
}

/**
 * Stop a spreadsheet running a cell as a formula: anything starting with = + - or @ gets a leading apostrophe.
 * Plain numbers and phone numbers such as +44 7700 900123 can't call anything, so they are left alone.
 */
export function guardFormula(v: string): string {
  if (/^\s*[+-][\d\s().-]*$/.test(v)) return v;
  return /^\s*[=+\-@＝＋－＠]/.test(v) || /^[\t\r\n]/.test(v) ? `'${v}` : v;
}

const cell = (v: string) => {
  const s = guardFormula(v);
  return /[",;\t\n\r]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (headers: string[], rows: string[][]) => [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');

/** Decode a file's bytes: UTF-8, UTF-16 with a byte-order mark, or the Windows encoding older Excel exports use. */
export function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); }
}

export const MAX_ROWS = 50_000;
export const MAX_BYTES = 25 * 1024 * 1024;

/** Read a file, or throw an Error whose message can be shown as it is. */
export function readBytes(bytes: Uint8Array): Table {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) throw new Error('That is an Excel workbook, not a CSV. In Excel or Google Sheets, save or download it as CSV and try again.');
  return readText(decode(bytes));
}

export function readText(text: string): Table {
  if (text.includes('\u0000')) throw new Error("That doesn't look like a text file. Choose a CSV or TSV file.");
  const t = parseCsv(text);
  if (!t.headers.length) throw new Error('That file is empty.');
  if (!t.rows.length) throw new Error('That file has a header row but no rows under it.');
  if (t.rows.length > MAX_ROWS) throw new Error(`That file has ${t.rows.length.toLocaleString('en')} rows. The limit here is ${MAX_ROWS.toLocaleString('en')}, so split it and try again.`);
  return t;
}
