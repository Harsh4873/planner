# Planner

Planner is a five-tab daily dashboard served at `/planner/`. The owner chooses a date with the previous, Today, and next controls.

| Tab | What it shows |
| --- | --- |
| Food | Meals, macro totals, targets, remaining amounts, and partial totals when a meal lacks a value. |
| Calendar | Saved events plus optional read-only Google Calendar events for the selected day. |
| Goals | Goals and next actions, with completion stored on the current device. |
| Workout | The day's session, exercises, and notes, with a link to harsh.bet/gym. |
| Health | Sleep, steps, completed workouts, and a seven-day summary. |

## Privacy and encryption

Published day files contain encrypted envelopes, never plaintext day JSON. Each write uses AES-256-GCM with a key derived by PBKDF2-SHA256 using 310000 iterations, a fresh random 16-byte salt, and a fresh random 12-byte IV. The JSON envelope has exactly `v`, `alg`, `kdf`, `iter`, `salt`, `iv`, and `ct`; the last three are Base64 strings. The passphrase is required to unlock encrypted days. The owner can forget it on the device. Import JSON is local-only and stays in that browser's storage; it does not write a published file. Google access is read-only, and its token stays in memory or session storage.

## Data contract

`public/data/index.json` contains `{"v":1,"dates":["YYYY-MM-DD"]}`. Dates are valid calendar dates. Each indexed date has a `public/data/days/YYYY-MM-DD.json.enc` file containing an encrypted envelope. There are no plaintext day files in `public/data/days`.

The decrypted object has `date` (required `YYYY-MM-DD`) and optional `updatedAt` (ISO timestamp). All sections are optional. Times below use `HH:MM` in 24-hour local time. Numeric values are nonnegative.

| Section | Fields and types |
| --- | --- |
| `food` | `meals`: array of objects. Each meal has `name`: string (required); `time`: local time; `kcal`: number in kcal; `protein_g`, `carbs_g`, `fat_g`, `fiber_g`: numbers in grams; `items`: string array. |
| `calendar` | `events`: array of objects. Each event has `title`: string (required); `start`, `end`: local times; `allDay`: boolean. |
| `goals` | `items`: array of objects. Each item has `id`, `text`: strings (required); `kind`: `goal` or `next`; `done`: boolean. |
| `workout` | `session`, `source`, `notes`: strings; `exercises`: array of objects with `name`: string (required), `sets`: nonnegative number, `reps`, `weight`, `notes`: strings. |
| `health` | `sleep`: object with `hours`: number in hours and `bed`, `wake`: local times; `steps`: step count; `workouts`: array of objects with `type`: string (required), `minutes`: number in minutes, `kcal`: number in kcal, `notes`: string. |

**EXAMPLE — fake plaintext Day for illustrating the contract only. Do not publish this file.**

```json
{
  "date": "2099-01-01",
  "updatedAt": "2099-01-01T12:00:00.000Z",
  "food": { "meals": [{ "name": "Moonberry toast", "time": "08:15", "kcal": 123, "protein_g": 7, "carbs_g": 18, "fat_g": 3, "fiber_g": 2, "items": ["moonberries", "toast"] }] },
  "calendar": { "events": [{ "title": "Visit the cloud museum", "start": "14:00", "end": "14:30", "allDay": false }] },
  "goals": { "items": [{ "id": "fake-1", "text": "Draw a paper spaceship", "kind": "goal", "done": false }] },
  "workout": { "session": "Pretend circuit", "source": "manual", "notes": "Imaginary session", "exercises": [{ "name": "Air squats", "sets": 2, "reps": "8", "weight": "none", "notes": "Easy pace" }] },
  "health": { "sleep": { "hours": 8, "bed": "22:00", "wake": "06:00" }, "steps": 42, "workouts": [{ "type": "Walk", "minutes": 5, "kcal": 12, "notes": "Around the room" }] }
}
```

## Writing data

A bot can write one section at a time from the repository root:

```bash
npm run planner -- write --date 2099-01-01 --section food --json '{"meals":[{"name":"Moonberry toast","kcal":123}]}'
npm run planner -- read --date 2099-01-01
npm run planner -- list
```

`--merge` merges object fields and appends arrays in that section. `--file PATH` reads section JSON from a file; omitting both `--json` and `--file` reads stdin. `--help` lists all options. A write checks an existing encrypted day before creating a new date, so the owner cannot silently mix passphrases. The writer stores only encrypted day files and updates the index.

Set `PLANNER_PASSPHRASE` directly, or use `PLANNER_PASSPHRASE_FILE`. If neither is set, the writer reads `/home/box/.config/planner/passphrase`. `PLANNER_DATA_DIR` overrides the default repository `public/data` directory. Keep passphrase sources outside the repository.

The owner can also use **Import JSON locally** in the app to paste a Day or an array of Days, or choose a JSON file. Imported sections override fetched sections for the same date on that device.

## Calendar and Workout

Google Calendar is optional and read-only. Enable the Google Calendar API, create a Google OAuth Web client for the site's origin, and set the repository Actions variable `GOOGLE_CLIENT_ID` or paste the client ID on the Calendar tab. The build passes the Actions variable to `VITE_GOOGLE_CLIENT_ID`. The app requests calendar read scopes; it does not need a client secret.

The Workout tab links to harsh.bet/gym. That site has no public data feed, so a bot copies the day's session into the `workout` section using the writer.

## Local checks and deployment

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

The dev app is at `http://localhost:5173/planner/`. The GitHub Pages workflow runs tests, typecheck, and build, validates the `/planner/` base path and encrypted data files, then deploys `dist/` on pushes to `main` or manual workflow runs. Do not place plaintext day files in the published data directory.
