# The Next.js server owns the Daily's rules

The browser used to judge Daily guesses itself and report its own result to a Supabase SQL function, so scoring lived in both `daily.js` and `daily.sql`, and anyone could submit an invented score. We decided that the Next.js server judges each Daily guess and works out the points, using one tested TypeScript module, with Supabase kept as the Postgres database and login provider. This keeps the Distribution and Friends Leaderboard honest enough to be fun and gives the rules a single home.

## Considered Options

- **Keep the rules in Supabase SQL functions.** No server needed, but the rules stay duplicated and are harder to test.
- **Replace Supabase with another Postgres host and auth library.** Would mean migrating accounts and rebuilding Google and Discord sign-in for no gain to players.

## Consequences

- The Daily needs a connection, so the old site's offline caching goes away.
- Guests need an anonymous identity so the server can track their guesses.
- Practice stays judged in the browser, because its results are never compared between players.
