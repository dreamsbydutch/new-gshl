"use client";

import { useState } from "react";
import type { GSHLTeam } from "@gshl-types";
import { useSetArenaName } from "../../hooks/main/useTeam";

export function ArenaNameEditor({ team }: { team: GSHLTeam }) {
  const save = useSetArenaName(team.franchiseId);
  const [draft, setDraft] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const defaultName = (team.name ?? "Team") + " Arena";
  if (draft === null) {
    return (
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
        <span>{team.arenaName ?? defaultName}</span>
        <button
          type="button"
          className="font-semibold underline"
          onClick={() => {
            setError("");
            setDraft(team.arenaName ?? "");
          }}
        >
          Edit arena name
        </button>
      </div>
    );
  }
  async function submit(name: string) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await save(name);
      setDraft(null);
    } catch {
      setError("Could not save the arena name. Please try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      className="mt-1 flex flex-wrap items-center gap-2 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(draft);
      }}
    >
      <label className="flex items-center gap-2">
        Arena name
        <input
          autoFocus
          maxLength={80}
          placeholder={defaultName}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          disabled={pending}
          className="rounded border px-2 py-1"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-slate-900 px-3 py-1 text-white"
      >
        {pending ? "Saving..." : "Save"}
      </button>
      <button type="button" disabled={pending} onClick={() => setDraft(null)}>
        Cancel
      </button>
      {error && <span role="alert">{error}</span>}
    </form>
  );
}
