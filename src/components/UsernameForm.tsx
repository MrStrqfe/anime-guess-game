import { useState, type FormEvent } from "react";
import { ApiError } from "../api/request";
import { USERNAME_PATTERN } from "../game/friendsView";

const RULES = "Use 3 to 20 letters, numbers or underscores.";

function errorText(error: unknown): string {
  const status = error instanceof ApiError ? error.status : 0;
  if (status === 400) return RULES;
  if (status === 409) return "That username is taken.";
  if (status === 403) return "You can only change it once every 30 days.";
  return "That didn't work. Please try again.";
}

interface UsernameFormProps {
  current?: string; // changing it, rather than choosing the first one
  onSave(username: string): Promise<void>;
  onCancel?(): void;
}

export default function UsernameForm({ current = "", onSave, onCancel }: UsernameFormProps) {
  const [value, setValue] = useState(current);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const username = value.trim();
    if (!USERNAME_PATTERN.test(username)) {
      setError(RULES);
      return;
    }
    setError("");
    setBusy(true);
    try {
      await onSave(username);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="flex flex-col gap-2.5 text-left" onSubmit={handleSubmit}>
      <input
        aria-label="Username"
        className="friends-input"
        placeholder="Username"
        value={value}
        maxLength={20}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => setValue(event.target.value)}
      />
      <p className="m-0 text-[12px] leading-snug text-dim tracking-[-0.01em]">
        Other players can find you by this name, so don't use your real name.
      </p>
      {error && (
        <p className="m-0 text-[13px] text-danger tracking-[-0.01em]" role="alert">
          {error}
        </p>
      )}
      <div className="mt-1 flex items-center justify-center gap-4">
        <button type="submit" className="cta-btn" disabled={busy}>
          Save
        </button>
        {onCancel && (
          <button type="button" className="text-btn" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
