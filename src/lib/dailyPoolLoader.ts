import type { PoolAnime } from "../game/daily";

// Browser-only loader for the daily pool.
//
// The pool is a static file in public/, not part of the JS bundle, so it
// downloads in parallel with the app code. Browsers revalidate it on each
// visit and only download it again when it has changed.
const POOL_URL = "/data/dailyPool.json";

const MAX_ATTEMPTS = 3;

let poolPromise: Promise<PoolAnime[]> | null = null;

// Fetches the pool once per page (every caller shares the same promise), and
// retries transient failures with exponential backoff plus jitter so a
// network blip doesn't break the daily.
export function loadDailyPool(): Promise<PoolAnime[]> {
  if (!poolPromise) {
    poolPromise = fetchWithRetry().catch((error) => {
      poolPromise = null; // let a later call try again
      throw error;
    });
  }
  return poolPromise;
}

async function fetchWithRetry(): Promise<PoolAnime[]> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(POOL_URL);
      if (!response.ok) throw new Error(`Daily pool request failed with status ${response.status}`);
      return await response.json();
    } catch (error) {
      if (attempt >= MAX_ATTEMPTS) throw error;
      const backoff = 500 * 2 ** (attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, backoff + Math.random() * backoff));
    }
  }
}
