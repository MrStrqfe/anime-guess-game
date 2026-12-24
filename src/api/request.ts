// Requests to our own server.

const TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;

// The server answered, but refused. Anything else thrown here means it
// couldn't be reached.
export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`The server answered with status ${status}`);
  }
}

export async function request<T>(path: string, token: string | null, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new ApiError(response.status);
  return response.json();
}

// Tries again after a short outage, waiting longer (and slightly randomly)
// each time. Only for requests that are safe to repeat.
export async function withRetries<T>(send: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await send();
    } catch (error) {
      const refused = error instanceof ApiError && error.status < 500;
      if (refused || attempt >= MAX_ATTEMPTS) throw error;
      const backoff = 500 * 2 ** (attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, backoff + Math.random() * backoff));
    }
  }
}
