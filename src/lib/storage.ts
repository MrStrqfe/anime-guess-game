// localStorage access that never throws. Storage can be blocked (private
// mode, browser settings); the game still works then, it just won't persist.

export function readItem(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: carry on without saving.
  }
}

export function removeItem(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage unavailable: there was nothing saved anyway.
  }
}
