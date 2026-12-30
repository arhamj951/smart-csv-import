# Smart CSV Import

**[Try the live demo](https://arhamj951.github.io/smart-csv-import/)**

Turn a spreadsheet with whatever column names it happens to have into a clean file. Rules match the columns first and AI helps with the rest, every row is checked, and you fix what's left in an editable table.

![Smart CSV Import: column matches marked as matched by a rule or suggested by AI with a confidence score, next to the editable list of fields to import into](docs/screenshot.png)

An original app, designed and written from scratch. It explores how to import messy files with rules first and AI second.

## What it does

- **Opens real files.** Drop a `.csv` or `.tsv`, pick one, or paste cells from a spreadsheet. Up to 50,000 rows.
- **Matches columns and says why.** Each match shows sample values and where it came from: a rule, the AI (with its confidence) or you. A field can only come from one column, so picking one that is in use moves it and tells you what was freed.
- **Lets you change the target.** Rename fields, make them required or optional, change their type, or keep a column as a new field. The starting fields are for contacts, but any table works.
- **Fixes the common mess in one click.** Spaces, emails, phone numbers, dates, names in capitals, and exact duplicate rows. Every fix opens a preview first, and you can untick any change.
- **Makes the rest quick to fix by hand.** Edit cells in place with live checking, filter to rows with problems, jump from one problem to the next, skip rows, undo and redo.
- **Saves both halves.** Clean rows as CSV or JSON, and rejected rows as a CSV with all their original columns, their row number and the reason.

## The interesting parts

**It never guesses a date.** `14/02/2023` can only be read one way, so it is converted. `03/04/2026` can't, so the app asks whether the day or month comes first, and shows how many other dates in that column settle the question. Two-digit years are asked about too.

**What you see is what gets saved.** Nothing is cleaned silently on the way out. A cell that was changed shows what it was before.

**The AI only suggests.** Only the columns the rules couldn't place are sent, each with its name and up to four sample values, along with the field names. You can turn this off. A suggestion is used only if the field exists, the model is at least 60% sure, and it doesn't clash with a match or a choice you made while waiting. If the AI is down, everything else still works.

**Long files stay responsive.** The table is windowed by hand: rows have a fixed height, so only the ones in view are in the page, plus the active one so keyboard focus is never lost. Rows are never mutated, which means one edit re-checks one row, and undo history shares everything that didn't change.

**The parser copes with real exports.** Commas, semicolons, tabs and pipes, quoted fields, line breaks inside cells, Windows line endings, byte-order marks, Excel's `sep=` line, and UTF-8, UTF-16 or Windows-1252 text. Rows with too many cells keep their extra values, and an unclosed quote is reported instead of quietly swallowing the file.

**Saved CSVs are safe to open.** Cells that a spreadsheet could run as a formula get a leading apostrophe. Phone numbers such as `+447700900123` and negative numbers are left alone because they can't call anything. JSON is saved untouched.

## Run it yourself

```sh
npm install
npm run dev      # http://localhost:5173
npm test
```

The AI runs on a small Cloudflare Worker using the free Workers AI tier (`worker/`). To use your own:

```sh
cd worker && npx wrangler deploy
VITE_AI_URL=https://<your-worker>.workers.dev npm run dev
```

Add your site's address to `ALLOWED` in `worker/src/index.js`.

## Stack

React 19, TypeScript, Vite, Vitest, Cloudflare Workers AI (Llama 3.3 70B). No CSV, table or date library.

The logic is plain functions in `src/lib`, each with tests in `test`: `csv` (reading and writing), `values` (checking and tidying one value), `match`, `rows`, `fixes`, `session` (edits and undo) and `export`.

## License

MIT
