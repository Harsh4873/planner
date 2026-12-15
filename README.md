# Planner

A private, local-first daily planner for harsh.bet/planner, with two-way Google Calendar sync.

Live at [harsh.bet/planner](https://harsh.bet/planner/). Docs at [harsh.bet/planner/documentation](https://harsh.bet/planner/documentation/).

## What it does

- **Today:** a dashboard of glass cards. Day timeline (Morning, Afternoon, Evening, Anytime) with local and Google events, a "Tell me" box that understands plain English ("dentist Tue 4pm", "pilates every mon and wed 8am", "move gym to 6 pm", "done laundry"), daily rings, streak, mood and energy, sleep gauge, water, supplements, steps, reading timer, habit counters, weekly dots, quick tasks with swipe to finish or postpone, habit checklists, box breathing, medals and an evening check-in.
- **Week:** a week grid by hour with overlap layout, an all-day row and a now line, plus a month view. Click an empty slot to add an event.
- **Health:** five tabs built only from what the owner logs. Overview (readiness, weekly running volume, latest run, daily fueling and a coach, nutrition and recovery summary), Body (HRV, resting heart rate, a body battery slider, sleep score, training load and a physio check-in for sore spots), Running (weekly plan, a run log with pace, recent runs, races with a countdown and a projected finish), Training (a daily blueprint of repeating blocks with lift sets, top set and volume) and Fueling (calories and macros against targets, meals and hydration). Typing "ran 8 km in 45 min" on Today logs a run. Readiness and Daily fueling can also be shown as Today cards from Edit.
- **Notes:** searchable notes with pinning and autosave.
- **Coaches:** short notes on sleep, water, movement, mood and habits, based on the last seven days.
- **Goals:** top 10 goals for the year, a habit table and a life wheel.
- **Edit:** show, hide, reorder and rename cards, edit habit lists, daily targets and event categories.
- **Me:** name, theme (blue, green or red), 24-hour clock, Google connection, export, import and backup.

Starter items such as the sample supplements and counters are placeholders for the owner to edit or delete.

## Privacy

- Data lives in this browser (`localStorage`). Nothing is sent anywhere unless the owner connects Google.
- Google access is opt-in. The access token stays in memory and the tab's session storage, never in `localStorage` or in exports. Fetched calendar events are cached in `localStorage` so the week view opens fast; Disconnect clears that cache.
- Exports leave out the Google client ID.
- Missing data stays missing. Nothing is invented to fill a gap. Readiness needs at least two inputs, and HRV and resting heart rate only count once there are two earlier days to compare against.

## Google Calendar setup

The app needs a Google OAuth **Web** client ID. It never needs a client secret.

1. In the Google Cloud console, create a project.
2. Enable the **Google Calendar API** and the **Google Drive API** (Drive is only used for the optional backup in the app's private app-data folder).
3. Set up the OAuth consent screen as **External**, leave it in **Testing**, and add the owner's Google account as a test user.
4. Create credentials: **OAuth client ID**, type **Web application**. Authorized JavaScript origins: `https://harsh.bet` and `http://localhost:5173`. No redirect URIs are needed.
5. Give the app the client ID in one of two ways:
   - Set a repository Actions variable named `GOOGLE_CLIENT_ID` (Settings, Secrets and variables, Actions, Variables). The deploy workflow passes it to the build as `VITE_GOOGLE_CLIENT_ID`.
   - Or open the app, go to **Me**, paste the ID into the Google card and press **Save and connect**.

For local development, put `VITE_GOOGLE_CLIENT_ID=...` in `.env.local` (git ignores it).

Scopes requested: `calendar.events` (read and write events), `calendar.calendarlist.readonly` (list calendars) and `drive.appdata` (the optional backup file).

## Local checks

```bash
npm ci
npm test
npm run typecheck
npm run build
```

Dev server: http://localhost:5173/planner/

## Themes

Themes are CSS variables on `[data-theme]` in `src/styles.css`. To change a colour, edit the `--a1`, `--a2`, `--a3` and `--blob*` values for that theme. To add a theme, copy a block, add its name to `ThemeName` in `src/types.ts` and to `THEMES` in `src/views/me.ts`.

## Deployment

Pushes to `main` run `.github/workflows/deploy-pages.yml`, which tests, type-checks, builds and deploys `dist/` with GitHub Pages. The user site `Harsh4873/harsh4873.github.io` carries the harsh.bet domain, so this repository is served at `/planner/` because it is named `planner`. This repository has no `CNAME` file.
