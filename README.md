# AniBlur (Anime Guess Game)

An interactive web game that challenges users to identify anime series by watching short, blurred opening video clips. Perfect for anime fans who want to test their knowledge and recognition skills!

---

> **Branches.** `nextjs` is the live site, and pushing to it deploys. `master` only serves the "AniBlur has moved" page at the old address, so never merge the two.

## Table of Contents

- Overview
- Features
- How to Play
- Accounts & Personal Stats
- Project Structure
- Technologies Used
- REST APIs Used
- Development
- Supabase Setup (for your own deployment)
- Planned Features
- Contributing
- License

---

## Overview

**Anime Guess Game** is a web-based trivia game where players watch the opening of an anime (blurred for added difficulty) and guess the anime's name. Each round features a new clip, and users earn points for each correct answer. The game currently uses both local and online databases for anime openings and supports multiple answers per video. Players can optionally create an account to track their personal stats across sessions and devices.

---

## Features

- **Daily mode** (the default screen): the same ten anime for everyone each day, drawn from the 1000 most popular TV anime. Clips unlock in stages (8s → 30s → 1 min) with a hint at each stage, and earlier guesses score more points. Results are shareable as an emoji grid, with a day streak and a countdown to the next Daily.
- **Compare with everyone**: after finishing the Daily, see how everyone scored **Today** and **This Week**, with your own place marked. No names, Guests included. From 20 results it also says "You beat X% of players".
- **Friends**: add people by username or with an invite link, and compare Daily points **Today** and **This Week**. Points stay hidden until you finish your own Daily.
- **Practice mode**: the original ten-round game, with Featured/Library clips and a year filter.
- Guess anime by watching opening clips.
- Blurred videos for increased challenge.
- Three guesses allowed per video.
- Point system with score and accuracy at the end.
- **Optional accounts** (email/password or Google) with Daily stats that follow you to any device: dailies played, top score, average points, perfect days and day streak.
- Guest play fully supported — signing in is never required.
- Option to toggle between local and online databases for anime openings.
- Input suggestions (autocomplete) for anime titles, with automatic failover across two independent APIs (Jikan, then AniList) plus a bundled offline list — suggestions keep working even during MyAnimeList outages.
- Forgiving answer matching: guesses are case- and punctuation-insensitive (e.g. "hells paradise" counts for *Hell's Paradise*), and clips accept multiple titles/spellings (e.g. both "Haikyu!!" and "Haikyuu").
- Responsive, modern UI.
- Volume and mute controls, keyboard shortcuts, and accessibility.
- Planned difficulty indicator (Easy/Medium/Hard) per clip.

---

## How to Play

### Daily

Everyone gets the same ten anime each day, a mix of famous and lesser known; a new Daily starts at your local midnight.

1. Listen to the first **8 seconds** of the blurred opening and guess the anime.
2. A wrong guess or **Skip** unlocks the next stage: the clip extends to **30 seconds**, then **1 minute**, the blur eases, and a hint appears (genres and season first, then studio and main character). On the last stage, Skip becomes **Give up**.
3. Earlier guesses score more:

   | Solved at | Points |
   |---|---|
   | 8 seconds, no hints | 100 |
   | 30 seconds, 1 hint | 60 |
   | 1 minute, 2 hints | 30 |
   | Missed | 0 |

4. After all ten (up to 1000 points), share your result:
   ```
   AniBlur Daily #12 · 640/1000
   🟩🟩🟨🟩🟨🟧🟩🟨🟧🟥
   ```
   🟩 8s · 🟨 30s · 🟧 1 min · 🟥 missed
5. The server saves your progress after every guess, so you can leave and carry on later the same day. A Daily only counts once all ten are done. Come back tomorrow to keep your day streak going.

### Practice

Switch to **Practice** at the top for a ten-round game you can replay any time. It keeps no stats.

1. Click **Start Game**.
2. Watch the blurred anime opening.
3. Enter your guess in the input field (autocomplete supported).
4. Submit your guess.
   - If correct: the blur is removed, and you earn a point.
   - If incorrect: retry up to three times.
5. Proceed to the next clip until all rounds are complete.
6. View your final score and accuracy!

**Additional controls:**  
- Press **Space** to play/pause the video.
- Use **Left/Right arrows** to adjust volume.
- Press **R** to restart the video, **M** to mute.

---

## Accounts & Personal Stats

Nobody needs an account to play. The first Daily guess creates a **Guest**, an anonymous player that remembers progress and streak in that browser. Guests who don't play for 90 days are deleted.

Sign in from the top-right corner (email/password or Google) to see **My Stats** and play from any device:

- **Dailies played**, **top score**, **average points**, **perfect days** (1000 points) and **day streak** (consecutive days with a finished Daily, any score).
- A new account keeps everything from the Guest who created it. An account with its own history only receives a recent Daily it hasn't started.

### Friends

Open **Friends** from the account menu or the results screen. It needs an account and a **username**, which you choose the first time and can change every 30 days.

- Search for a username to send a request, or share your **invite link**: anyone who opens it and presses **Add friend** becomes your friend at once. **New link** turns the old one off.
- Friends see your username, your points and whether you've finished. They never see your email or real name.
- Declining a request or removing someone is silent, and they can't ask again. You can still add them yourself.

### Fair play

The server decides which anime are in the Daily, judges every guess and works out the stats. The browser never receives the answers in advance and can't write results itself.

---

## Project Structure

```
src/
├── app/          # Next.js page, layout, global styles and the /api routes
├── components/   # UI; Game.tsx puts the screen together
├── hooks/        # React glue: game state, Daily, video playback, shortcuts
├── game/         # The rules: Daily picks, scoring, title matching, game state
├── lib/          # Browser storage, Supabase client, small helpers
├── api/          # Browser calls: our own server, AnimeThemes, autocomplete
├── server/       # Server only: judging, stats, database, the Daily pool
├── context/      # Sign-in state
└── data/         # Bundled Practice clips and their answers
public/data/      # Titles for the Daily's suggestions
public/videos/    # Bundled Practice clips
scripts/          # Pool builder, video compressor
supabase/         # Database setup
docs/             # Design, plans and decision records (docs/adr/)
GLOSSARY.md       # What the game's terms mean
```

`src/game/` has no React or browser imports, so the browser and the server share the same rules. Tests sit next to the code they cover.

---

## Technologies Used

- **Next.js** + **React** + **TypeScript**: UI and build tooling
- **Tailwind CSS**: styling
- **Vitest**: tests
- **Supabase**: Postgres database, accounts and Guests
- **Drizzle ORM**: database queries from the server
- Anime opening data fetched via public APIs:
  - [AnimeThemes.moe API](https://animethemes.moe/)
  - [Jikan.moe API](https://jikan.moe/) (primary autocomplete source)
  - [AniList GraphQL API](https://docs.anilist.co/) (autocomplete fallback when Jikan/MyAnimeList is down)

---

## REST APIs Used

The game pulls its data from a few public web APIs (none require an API key):

- **[AnimeThemes.moe API](https://api-docs.animethemes.moe/)** — `GET https://api.animethemes.moe/anime`. Fetches anime opening themes (filtered to OP-type themes, optionally by air year) along with their video files. The game picks the highest-quality clip per anime and builds the accepted-answer list from each show's title and slug. (`src/api/animeThemes.ts`)
- **[Jikan API v4](https://docs.api.jikan.moe/)** — `GET https://api.jikan.moe/v4/anime?q=...`. An unofficial MyAnimeList REST API; the primary source for the autocomplete dropdown, returning up to 5 TV anime matching the player's partial input. (`src/api/jikan.ts`)
- **[AniList API](https://docs.anilist.co/)** — `POST https://graphql.anilist.co`. Autocomplete fallback when Jikan is unreachable. Technically GraphQL rather than REST, but it fills the same role: searching anime titles during MyAnimeList outages. (`src/api/jikan.ts`)
- **[Supabase](https://supabase.com)** — the browser uses `supabase-js` only to sign in. Daily guesses and stats go to this app's own `/api` routes, which use the database directly. (`src/app/api/`, `src/server/`)

If all online sources are unavailable, the game falls back to the bundled local clip and title data in `src/data/`.

---

## Development

Needs Node 22.18 or later.

```bash
npm install
npm run dev      # start the local dev server
npm test         # run the tests
npm run typecheck   # check types
npm run build    # production build
npm run start    # run the production build locally
npm run build:pool  # rebuild the Daily anime pool and its titles
npm run optimize:videos  # compress Practice clips; do this before committing new ones
```

**Daily pool.** `scripts/build-daily-pool.mjs` takes the 1000 most popular TV anime from AniList, drops sequels, looks up each one's first clean opening on AnimeThemes, and writes `src/server/dailyPool.json` (about 700 anime, with answers) and `public/data/titles.json` (just the titles, for suggestions). Both are committed so every player gets the same picks. Only rebuild it deliberately: a new pool reshuffles every future day's anime.

**Preview other days.** In dev, add `?day=N` to the URL (e.g. `http://localhost:3000/?day=5`) to play Daily #N.

**Local database.** `npm run dev` keeps its own small Postgres in `.data/`, so nothing you play locally reaches the live database. Delete that folder to start over.

To enable sign-in locally, copy `.env.example` to `.env.local` and fill in your Supabase project's URL and publishable key. Without them everything else still works.

---

## Supabase Setup (for your own deployment)

1. Create a free project at [supabase.com](https://supabase.com).
2. Run `supabase/daily_games.sql` once in the SQL Editor, then `supabase/friends.sql`, then `supabase/cleanup.sql`, which deletes inactive Guests. (`schema.sql` and `daily.sql` belong to the old version of the site.)
3. **Authentication → Sign In / Providers**: Email is enabled by default (turning *Confirm email* off is recommended unless you configure custom SMTP — the built-in email service is heavily rate-limited). For Google, create an OAuth app pointing at `https://<project-ref>.supabase.co/auth/v1/callback` and paste its credentials in. Turn on **Allow anonymous sign-ins** too, which Guests need.
4. **Authentication → URL Configuration**: set the Site URL to your deployed URL and add `http://localhost:3000/**` plus `https://<your-site>/**` to the redirect allowlist.
5. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `DATABASE_URL` as environment variables on your host (for example, in Vercel's project settings). The first two are safe in the browser. `DATABASE_URL` is a secret; see `.env.example`.

---

## Planned Features

- Fix and enhance the Finish Game screen.
- Expand the local clip set; increase total rounds (score out of 10).
- Add a symbol to indicate Easy/Medium/Hard difficulty for each clip.
- Experimental: Audio-only mode for bonus points.
- Polish and refactor UI for accessibility and user experience.

---

## Contributing

Pull requests and feature suggestions are welcome! To contribute:

1. Fork this repository.
2. Create a feature branch.
3. Commit your changes with clear messages.
4. Open a pull request describing your contribution.

---

## License

This project is licensed under the MIT License.

---

**Live Demo:**  
[Play Anime Guess Game](https://mrstrqfe-anime-game.vercel.app/)
