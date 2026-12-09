# Smart CSV Import

**[Try the live demo](https://arhamj951.github.io/smart-csv-import/)**

Import a spreadsheet with whatever column names it happens to have. Columns are matched to the import by simple rules first and AI second, you confirm the matches, and every row is cleaned and checked before it goes in. Out comes a clean CSV.

![Smart CSV Import: column matches marked "Matched by name" or "AI suggested" with a confidence score, and a row check listing the rows that will be skipped and why](docs/screenshot.png)

I built AI-assisted CSV import in production. This is a standalone rebuild of the idea, written from scratch.

## How it works

1. **Parse anything.** A small built-in parser handles commas, semicolons or tabs (detected automatically), quoted fields, escaped quotes, Windows line endings and Excel's byte-order mark.
2. **Rules first.** Headers that match a field's name or a known alias ("Surname", "E-mail", "Tel") are matched instantly. No AI, no cost, no surprises.
3. **AI for the rest.** Only the leftover columns go to the model, each with a few sample values, so it can tell that "Customer since" holding `14/02/2023` is a sign-up date. The app accepts a suggestion only if the field exists, the model is at least 60% sure, and the field isn't already taken. Every match shows where it came from: matched by name, AI suggested (with its confidence), or your choice.
4. **You have the final say.** Change any match from a dropdown. A field can only be used once, and you can't continue until the required fields are matched.
5. **Every row is checked.** Emails must be valid and are lower-cased, phone numbers are reduced to digits, and dates in several formats become `YYYY-MM-DD` (impossible dates like 31 April are caught). Rows with problems are skipped with a plain reason.

Only column names and a few sample values are sent to the AI. The rows themselves never leave the browser.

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

React 19, TypeScript, Vite, Vitest, Cloudflare Workers AI (Llama 3.3 70B). No CSV library: the parser is about 40 lines and fully tested.

## License

MIT
