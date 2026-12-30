import { describe, expect, it } from 'vitest';
import { checkValue, guessType, readDate, tidyCase, tidyDate, tidyEmail, tidyPhone, tidySpaces } from '../src/lib/values';

describe('readDate', () => {
  it.each([
    ['2023-07-09', '2023-07-09'], ['2023/7/9', '2023-07-09'], ['14/02/2023', '2023-02-14'], ['02/14/2023', '2023-02-14'], ['05.05.2024', '2024-05-05'],
    ['3 Mar 2024', '2024-03-03'], ['05-Mar-2024', '2024-03-05'], ['June 18, 2024', '2024-06-18'], ['1st September 2024', '2024-09-01'], ['4 Sept 2024', '2024-09-04'],
    ['2024-03-05T10:30:00Z', '2024-03-05'], ['14/02/2023 10:30', '2023-02-14'],
  ])('%s is %s', (raw, iso) => expect(readDate(raw)).toEqual({ iso }));
  it.each([['31/04/2024', 'impossible'], ['2024-02-30', 'impossible'], ['tomorrow', 'unknown'], ['3 Marble 2024', 'unknown'], ['45123', 'unknown'], ['2024-03-055', 'unknown']])('%s is %s', (raw, bad) => expect(readDate(raw)).toEqual({ bad }));
  it('never guesses which part is the day', () => {
    expect(readDate('03/04/2026')).toEqual({ needs: ['order'] });
    expect(tidyDate('03/04/2026')).toBe('03/04/2026');
    expect(tidyDate('03/04/2026', { order: 'dmy' })).toBe('2026-04-03');
    expect(tidyDate('03/04/2026', { order: 'mdy' })).toBe('2026-03-04');
    expect(tidyDate('25/03/2026', { order: 'mdy' })).toBe('2026-03-25'); // only readable one way
  });
  it('never guesses a century', () => {
    expect(readDate('14/02/85')).toEqual({ needs: ['order', 'century'] });
    expect(readDate('5-Mar-85')).toEqual({ needs: ['century'] });
    expect(tidyDate('14/02/85', { order: 'dmy', century: 1900 })).toBe('1985-02-14');
    expect(tidyDate('14/02/85', { order: 'mdy', century: 1900 })).toBe('14/02/85');
  });
});

describe('checkValue', () => {
  it.each([
    ['a@b.co', 'email', null], ['a@b', 'email', 'not a valid email'], ['a..b@c.co', 'email', 'not a valid email'], [' a@b.co', 'email', 'has spaces around it'],
    ['+44 7700 900123', 'phone', null], ['12', 'phone', 'phone number is too short'], ['4.4770E+11', 'phone', 'was shortened by a spreadsheet, so digits are lost'],
    ['020 7946 0000 ext 5', 'phone', 'has something other than a phone number in it'], ['5550104477/5550104478', 'phone', 'looks like two phone numbers'],
    ['2024-01-02', 'date', null], ['3 Mar 2024', 'date', 'not YYYY-MM-DD yet'], ['03/04/2026', 'date', 'day first or month first?'], ['31/04/2024', 'date', 'not a real date'],
    ['anything', 'text', null],
  ] as const)('%j as %s', (raw, type, out) => expect(checkValue(raw, type)).toBe(out));
});

describe('tidying', () => {
  it('spaces', () => expect(tidySpaces('  a \u00a0 b\u200b\nc ')).toBe('a b\nc'));
  it('emails, only when the result is valid', () => {
    expect(tidyEmail(' MailTo:Amy@X.CO, ')).toBe('amy@x.co');
    expect(tidyEmail('Amy <AMY@x.co>')).toBe('amy@x.co');
    expect(tidyEmail('LENA@EXAMPLE')).toBe('LENA@EXAMPLE');
  });
  it('phones, only when the number is sound', () => {
    expect(tidyPhone('+44 7700 900123')).toBe('+447700900123');
    expect(tidyPhone('(555) 010-4477')).toBe('5550104477');
    expect(tidyPhone('+44 (0)20 7946 0000')).toBe('+442079460000');
    expect(tidyPhone('555 0104477 ext 9')).toBe('555 0104477 ext 9');
  });
  it.each([['KWAME', 'Kwame'], ['jonas berg', 'Jonas Berg'], ["O'BRIEN", "O'Brien"], ["mary's", "Mary's"], ['anne-marie', 'Anne-Marie'], ['ÉLODIE', 'Élodie'], ['McDonald', 'McDonald'], ['JD', 'JD'], ['名前', '名前']])('case %s', (a, b) => expect(tidyCase(a)).toBe(b));
  it('guesses a type only when every value agrees', () => {
    expect(guessType(['a@b.co', 'C@D.CO'])).toBe('email');
    expect(guessType(['2024-01-01', '03/04/2026'])).toBe('date');
    expect(guessType(['2024-01-01', 'soon'])).toBe('text');
    expect(guessType(['', ' '])).toBe('text');
  });
});
