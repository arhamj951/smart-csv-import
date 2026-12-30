/** Reading, checking and tidying single values. Nothing here guesses: if a value could mean two things, it says so. */
export type FieldType = 'text' | 'email' | 'phone' | 'date';
export const TYPE_LABELS: Record<FieldType, string> = { text: 'Text', email: 'Email', phone: 'Phone', date: 'Date' };

export type DateOrder = 'dmy' | 'mdy';
export interface DateAnswers { order?: DateOrder; century?: 1900 | 2000 }
export type DateReading = { iso: string } | { needs: ('order' | 'century')[] } | { bad: 'impossible' | 'unknown' };

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const TIME = /[T\s,]+\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*(z|[ap]m|[+-]\d{2}:?\d{2})?$/i;

const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
    ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
};
const orImpossible = (v: string | null): DateReading => (v ? { iso: v } : { bad: 'impossible' });

export function readDate(raw: string, answers: DateAnswers = {}): DateReading {
  const s = raw.trim().replace(TIME, '');
  let m = s.match(/^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/);
  if (m) return orImpossible(iso(+m[1]!, +m[3]!, +m[4]!));

  m = s.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})$/);
  if (m) {
    const [a, b] = [+m[1]!, +m[3]!];
    if (m[4]!.length === 2) {
      // 23/04/05 could be read three ways, so both answers are needed.
      const needs = [!answers.order && 'order', !answers.century && 'century'].filter(Boolean) as ('order' | 'century')[];
      if (needs.length) return { needs };
      const y = answers.century! + +m[4]!;
      return orImpossible(answers.order === 'dmy' ? iso(y, b, a) : iso(y, a, b));
    }
    const y = +m[4]!;
    const dmy = iso(y, b, a);
    const mdy = iso(y, a, b);
    if (dmy && mdy && dmy !== mdy) return answers.order ? { iso: answers.order === 'dmy' ? dmy : mdy } : { needs: ['order'] };
    return orImpossible(dmy ?? mdy);
  }

  const dayFirst = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]+)\.?,?[\s-]+(\d{4}|\d{2})$/i);
  const monthFirst = s.match(/^([a-z]+)\.?[\s-]+(\d{1,2})(?:st|nd|rd|th)?,?[\s-]+(\d{4})$/i);
  const [day, name, year] = dayFirst ? [dayFirst[1]!, dayFirst[2]!, dayFirst[3]!] : monthFirst ? [monthFirst[2]!, monthFirst[1]!, monthFirst[3]!] : [];
  if (!day || !name || !year) return { bad: 'unknown' };
  const word = name.toLowerCase() === 'sept' ? 'sep' : name.toLowerCase();
  const month = word.length >= 3 ? MONTHS.findIndex((x) => x.startsWith(word)) + 1 : 0;
  if (!month) return { bad: 'unknown' };
  if (year.length === 2 && !answers.century) return { needs: ['century'] };
  return orImpossible(iso(year.length === 2 ? answers.century! + +year : +year, month, +day));
}

const EMAIL = /^[^\s@,;:<>()"]+@(?:[\p{L}\d](?:[\p{L}\d-]*[\p{L}\d])?\.)+\p{L}[\p{L}\d-]*[\p{L}\d]$/u;
export const isEmail = (s: string) => EMAIL.test(s) && !s.includes('..');

const digitsOf = (s: string) => s.replace(/\D/g, '');
function phoneProblem(s: string): string | null {
  if (/^\d(\.\d+)?e\+?\d+$/i.test(s)) return 'was shortened by a spreadsheet, so digits are lost';
  if (!/^\+?[\d\s().\-/\u2010-\u2015]+$/.test(s)) return 'has something other than a phone number in it';
  if (s.split('/').filter((p) => digitsOf(p).length >= 7).length > 1) return 'looks like two phone numbers';
  const n = digitsOf(s).length;
  return n < 7 ? 'phone number is too short' : n > 15 ? 'phone number is too long' : null;
}

/** What is wrong with a filled-in value, in a few plain words, or null if it can be imported as it is. */
export function checkValue(raw: string, type: FieldType): string | null {
  if (type === 'text') return null;
  if (raw !== raw.trim()) return 'has spaces around it';
  if (type === 'email') return isEmail(raw) ? null : 'not a valid email';
  if (type === 'phone') return phoneProblem(raw);
  const d = readDate(raw);
  if ('iso' in d) return d.iso === raw ? null : 'not YYYY-MM-DD yet';
  if ('needs' in d) return d.needs.includes('order') ? 'day first or month first?' : 'which century?';
  return d.bad === 'impossible' ? 'not a real date' : 'date not recognised';
}

/** Would this value be fine after the one-click fixes? Used to judge whether a column fits a field. */
export function looksRight(raw: string, type: FieldType): boolean {
  if (type === 'text') return true;
  if (type === 'email') return isEmail(tidyEmail(raw));
  if (type === 'phone') return phoneProblem(raw.trim()) === null;
  return !('bad' in readDate(raw));
}

/** Pick a type for a new field, only when every sample agrees. */
export function guessType(values: string[]): FieldType {
  const v = values.filter((x) => x.trim()).slice(0, 50);
  if (!v.length) return 'text';
  if (v.every((x) => looksRight(x, 'email'))) return 'email';
  return v.every((x) => looksRight(x, 'date')) ? 'date' : 'text';
}

// Tidying. Each returns the value unchanged when it can't be sure of the result.

export const tidySpaces = (s: string) => s.replace(/\u200b/g, '').replace(/[^\S\n]+/g, ' ').trim();

export function tidyEmail(s: string): string {
  const inner = s.match(/<([^<>]+)>\s*$/)?.[1] ?? s;
  const e = inner.trim().replace(/^mailto:/i, '').replace(/[.,;]+$/, '').toLowerCase();
  return isEmail(e) ? e : s;
}

export function tidyPhone(s: string): string {
  const t = s.trim();
  if (phoneProblem(t)) return s;
  if (!t.startsWith('+')) return digitsOf(t);
  return `+${digitsOf(t.replace(/\(0\)/, ''))}`; // +44 (0)20 ... drops the trunk zero
}

export function tidyDate(s: string, answers?: DateAnswers): string {
  const d = readDate(s, answers);
  return 'iso' in d ? d.iso : s;
}

/** Fix SHOUTING and all-lower-case names. Mixed case (McDonald, de Souza) and initials (JD) are left alone. */
export function tidyCase(s: string): string {
  const upper = s === s.toUpperCase();
  if (s.toUpperCase() === s.toLowerCase() || (!upper && s !== s.toLowerCase())) return s;
  if (upper && s.replace(/[^\p{L}]/gu, '').length <= 2) return s;
  return s.toLowerCase().replace(/(^|[\s\-.(/])(\p{L})|(['’])(\p{L})(?=\p{L})/gu, (_, a, b, q, c) => (b ? a + b.toUpperCase() : q + c.toUpperCase()));
}
