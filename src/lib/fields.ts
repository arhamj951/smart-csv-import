import type { FieldType } from './values';

/** The shape we import into. `id` never changes; `key` is the column name in the exported file. */
export interface Field { id: string; key: string; label: string; type: FieldType; required: boolean; aliases: string[] }

/** Compare names loosely: "E-mail", "e_mail" and "eMail" are all the same thing. */
export const norm = (h: string) => h.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').toLowerCase().replace(/[_\-./]+/g, ' ').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();

const field = (id: string, label: string, type: FieldType, required: boolean, aliases: string[]): Field => ({ id, key: id, label, type, required, aliases });

export const DEFAULT_FIELDS: Field[] = [
  field('first_name', 'First name', 'text', true, ['firstname', 'first', 'given name', 'forename']),
  field('last_name', 'Last name', 'text', false, ['lastname', 'last', 'surname', 'family name']),
  field('email', 'Email', 'email', true, ['e-mail', 'email address', 'e-mail address', 'mail']),
  field('phone', 'Phone', 'phone', false, ['phone number', 'telephone', 'mobile', 'cell', 'tel']),
  field('company', 'Company', 'text', false, ['company name', 'organisation', 'organization', 'employer']),
  field('job_title', 'Job title', 'text', false, ['title', 'role', 'position']),
  field('country', 'Country', 'text', false, ['nation']),
  field('signup_date', 'Sign-up date', 'date', false, ['signup date', 'created', 'created at', 'joined', 'date joined', 'registered']),
];

export const keyFor = (label: string) => norm(label).replace(/ /g, '_');

/** Why a field can't be called this, or null if it can. */
export function labelProblem(fields: Field[], id: string | null, label: string): string | null {
  const key = keyFor(label);
  if (!key) return 'Give the field a name.';
  const clash = fields.find((f) => f.id !== id && (f.key === key || norm(f.label) === norm(label)));
  return clash ? `Another field is already called ${clash.label}.` : null;
}

export function newField(fields: Field[], wanted: string, type: FieldType): Field {
  const base = keyFor(wanted) ? wanted.trim().slice(0, 60) : 'New field';
  let label = base;
  for (let n = 2; labelProblem(fields, null, label); n++) label = `${base} ${n}`;
  let id = keyFor(label);
  while (fields.some((f) => f.id === id)) id += '_';
  return { id, key: keyFor(label), label, type, required: false, aliases: [] };
}
