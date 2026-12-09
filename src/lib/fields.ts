/** The shape we import into. Each field knows its common header names and how to clean and check a value. */
export interface Field {
  key: string;
  label: string;
  required?: boolean;
  aliases: string[];
  /** Return the cleaned value, or an error message. Empty input is handled before this is called. */
  clean: (raw: string) => { value: string } | { error: string };
}

const ok = (value: string) => ({ value });
const bad = (error: string) => ({ error });

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
    ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
};

/** Accepts 2024-03-05, 05/03/2024 (day first), 5 Mar 2024, March 5, 2024. Ambiguous a/b/yyyy is read day-first. */
export function cleanDate(raw: string): string | null {
  const s = raw.trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return iso(+m[1]!, +m[2]!, +m[3]!);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) { const y = +m[3]! < 100 ? 2000 + +m[3]! : +m[3]!; return iso(y, +m[2]!, +m[1]!) ?? iso(y, +m[1]!, +m[2]!); }
  m = s.match(/^(\d{1,2})\s+([a-z]+)\.?,?\s+(\d{4})$/i);
  if (m) { const mo = MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase()) + 1; return mo ? iso(+m[3]!, mo, +m[1]!) : null; }
  m = s.match(/^([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/i);
  if (m) { const mo = MONTHS.indexOf(m[1]!.slice(0, 3).toLowerCase()) + 1; return mo ? iso(+m[3]!, mo, +m[2]!) : null; }
  return null;
}

export const FIELDS: Field[] = [
  { key: 'first_name', label: 'First name', required: true, aliases: ['first name', 'firstname', 'first', 'given name', 'forename'], clean: (v) => ok(v) },
  { key: 'last_name', label: 'Last name', aliases: ['last name', 'lastname', 'last', 'surname', 'family name'], clean: (v) => ok(v) },
  {
    key: 'email', label: 'Email', required: true, aliases: ['email', 'e-mail', 'email address', 'mail'],
    clean: (v) => { const e = v.toLowerCase(); return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) ? ok(e) : bad('not a valid email'); },
  },
  {
    key: 'phone', label: 'Phone', aliases: ['phone', 'phone number', 'telephone', 'mobile', 'cell', 'tel'],
    clean: (v) => { const d = v.replace(/[^\d+]/g, ''); const digits = d.replace(/\D/g, ''); return digits.length >= 7 && digits.length <= 15 ? ok(d.startsWith('+') ? `+${digits}` : digits) : bad('phone number has the wrong number of digits'); },
  },
  { key: 'company', label: 'Company', aliases: ['company', 'company name', 'organisation', 'organization', 'employer'], clean: (v) => ok(v) },
  { key: 'job_title', label: 'Job title', aliases: ['job title', 'title', 'role', 'position'], clean: (v) => ok(v) },
  { key: 'country', label: 'Country', aliases: ['country', 'nation'], clean: (v) => ok(v) },
  {
    key: 'signup_date', label: 'Sign-up date', aliases: ['signup date', 'sign up date', 'created', 'created at', 'joined', 'date joined', 'registered'],
    clean: (v) => { const d = cleanDate(v); return d ? ok(d) : bad('date not recognised'); },
  },
];

export const fieldByKey = new Map(FIELDS.map((f) => [f.key, f]));
