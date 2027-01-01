"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";

import { useSetArenaName } from "../../hooks/main/useTeam";
import type { ArenaNameEditorProps } from "@gshl-lib/types/team-props";

export function ArenaNameEditor({ team }: ArenaNameEditorProps) {
  const save = useSetArenaName(team.franchiseId);
  const [draft, setDraft] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const defaultName = (team.name ?? "Team") + " Arena";
  if (draft === null) {
    return (
      <div className="mt-1 flex items-center gap-1 text-xs text-slate-600">
        <span className="min-w-0 break-words">
          {team.arenaName ?? defaultName}
        </span>
        <button
          type="button"
          aria-label="Edit arena name"
          title="Edit arena name"
          className="inline-flex size-7 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-slate-500"
          onClick={() => {
            setError("");
            setDraft(team.arenaName ?? "");
          }}
        >
          <Pencil size={14} aria-hidden="true" />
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
