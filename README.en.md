# Cleaning Duty Roster

[繁體中文](README.md) | English

A daily cleaning duty roster where every member is a tangyuan (glutinous rice ball) character. It works out who is on duty, lets you swap by dragging, and keeps the cleaning checklist and a change log. The interface is in Traditional Chinese.
The same source runs on your own computer, on a remote host, and in a Muse space.

## Roster scene

Members sit in their own places and now and then get up to enjoy the view, have coffee or water, nap on the sofa, stretch, or chat with someone. All names shown are fictional.

| Winter (November–February) | Summer (March–October) |
|---|---|
| ![Winter roster scene: tangyuan in knitted hats and scarves, with mountains at sunset outside the window](docs/order-winter.gif) | ![Summer roster scene: tangyuan in striped vests and straw hats, with a bay outside the window](docs/order-summer.gif) |

## Features

- **Today (今日)**: who is on duty, why a day has no duty, and who is next.
- **Calendar (月曆)**: the whole month. Click a date to assign someone or clear the assignment; drag or click two days to swap them.
- **Roster order (輪值順序)**: drag, click or long-press two members to swap them. Add, edit, deactivate or delete members. A nickname, if set, is shown instead of the name.
- **Cleaning checklist (清潔流程)**: add, edit, delete and reorder the daily tasks.
- **Change log (操作紀錄)**: who changed what and when, with before and after values and filters.
- **Settings (設定)**: start date and first member, skipping weekends, holidays and make-up workdays, outfit season, and login account mapping.
- **Widget**: today's and the next person on duty (Muse).

## Where it runs

| Environment | Start | Sign-in | Google holiday sync |
|---|---|---|---|
| Local | `bun run start` | None; accepts connections from this computer only | Yes, from the public calendar |
| Remote host | `HOST=0.0.0.0 APP_PASSWORD=… bun run start` | Shared password | Yes, from the public calendar |
| Muse | `bun run pack:muse`, then update the space | Platform account | Yes, read by Muse |

Holidays come from Google's public "Holidays in Taiwan" calendar. No sign-in or API key is needed, but the server must be able to reach `calendar.google.com`. Opening the page refreshes this year's and next year's holidays if the last sync was more than 20 hours ago; "立即同步" on the settings page does it at once. Holidays and make-up workdays added by hand are never overwritten, and a failed sync keeps the existing data.

### Local

Requires [Bun](https://bun.sh) 1.3 or later.

```bash
bun install
bun run start        # http://localhost:3000
```

### Remote host

```bash
bun install --frozen-lockfile
HOST=0.0.0.0 PORT=3000 APP_PASSWORD='a password of 12+ characters' DB_PATH=/var/lib/duty-schedule/app.db bun run start
```

- If `HOST` is not a loopback address, the server will not start without `APP_PASSWORD`. The browser asks you to sign in; any user name works.
- Put an HTTPS reverse proxy in front. The password is sent with HTTP Basic authentication, which is readable in transit without HTTPS.
- Everyone who has the password has owner rights, and all changes are logged under the same name, so the log cannot tell people apart.
- Create the folder for `DB_PATH` first, on a disk that persists.
- `/healthz` is for health checks and needs no password.

### Muse

```bash
bun run pack:muse    # creates dist/zhi-ri-sheng-lun-zhi-biao.zip
```

Give the ZIP to Muse to update the existing space. The steps are in `MUSE-UPDATE.md` inside the ZIP (source in `muse/`, in Chinese).
The Muse versions of `package.json` and the lockfile are also in `muse/` and are swapped in when packing. The system `zip` command is required.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Port |
| `HOST` | `127.0.0.1` | Address to listen on |
| `APP_PASSWORD` | None | Access password; required for remote use, at least 12 characters |
| `DB_PATH` | `./local.db` | Location of the SQLite file |
| `OWNER_NAME` | `擁有者` ("Owner") | Owner name shown on screen and in the change log |
| `CHECKLIST_NOTICE` | A generic reminder | Reminder at the bottom of the cleaning checklist page |

You can put these in `.env`; see `.env.example`.

## Development

```bash
bun run dev          # reloads the page and restarts the server on changes
bun run typecheck
```

| Path | Contents |
|---|---|
| `client/src/App.tsx`, `Widget.tsx` | Main screens, widget |
| `client/src/tangyuan.tsx` | Characters, accessories and expressions (SVG) |
| `client/src/breaks.tsx` | Scene seating, break spots, walking routes and activity labels |
| `client/src/livingRoom.tsx`, `decor.tsx` | Room background, decorations shared by all pages |
| `client/src/theme.css` | Theme colours and animations |
| `server/src/actions.ts`, `schema.ts` | Server actions, table definitions |
| `drizzle/` | Database migrations |
| `data/` | Fictional sample data imported on first start |
| `private/` | Real data, kept out of Git; mirrors the project paths and takes priority when importing and when packing for Muse |
| `local/`, `sdk/` | Standalone server and a stand-in for `@hatch/space-sdk` (local and remote) |
| `muse/` | Muse-only configuration and update notes |

## Data

- The first start creates the database and imports `private/data/`, or the fictional samples in `data/` if that folder does not exist. Later changes are stored only in the database. New migrations are applied at startup and keep your data.
- To back up, stop the server and copy the database file.
- `*.db`, `private/` and `.env` are not committed to Git. Do not put real member data in `data/` or in the source.
