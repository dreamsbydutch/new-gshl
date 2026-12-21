"use client";

import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@gshl-ui";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import type { NHLTeam } from "@gshl-types";
import {
  cn,
  findNhlTeamByAbbreviation,
  formatNumber,
  getRosterRatingClass,
} from "@gshl-utils";
import { playerRatingTier } from "@gshl-utils/features/player-rating-tiers";
import { contractOutlook } from "@gshl-utils/features/contract-outlook";
import type { indexRosterRatings } from "@gshl-utils/features/roster-categories";
import type { TradeAsset } from "@gshl-lib/types/trades";
import {
  TRADE_BLOCK_NOTE_LIMIT,
  isTradePick,
  isTradePlayer,
  playerSortOptions,
  positionGroups,
  sortTradePlayers,
  tradeAssetId,
  tradePositionIndex,
} from "@gshl-utils/features/trade-block";

export function TradeAssetDialog({
  mode,
  target,
  candidates,
  nhlTeams = [],
  ratingLookup,
  pending,
  onClose,
  onSave,
}: {
  mode: "add" | "edit";
  target?: TradeAsset;
  candidates: TradeAsset[];
  nhlTeams?: NHLTeam[];
  ratingLookup?: ReturnType<typeof indexRosterRatings>;
  pending: boolean;
  onClose: () => void;
  onSave: (
    items: Array<
      ({ playerId: string } | { pickId: string }) & { note: string }
    >,
  ) => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const edit = mode === "edit";
  const [review, setReview] = useState(edit);
  const [tab, setTab] = useState("players");
  const [sort, setSort] = useState<keyof typeof playerSortOptions>("overall");
  const [selected, setSelected] = useState<string[]>(
    edit && target ? [tradeAssetId(target)] : [],
  );
  const [notes, setNotes] = useState<Record<string, string>>(
    edit && target ? { [tradeAssetId(target)]: target.note ?? "" } : {},
  );
  const [generalNote, setGeneralNote] = useState("");
  function noteFor(row: TradeAsset) {
    return notes[tradeAssetId(row)] ?? (isTradePlayer(row) ? generalNote : "");
  }
  const [error, setError] = useState("");
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const available = candidates.filter(
    (row) => !row.listingId || (edit && row.listingId === target?.listingId),
  );
  const chosen = available.filter((row) =>
    selected.includes(tradeAssetId(row)),
  );
  const changed = (edit && !target) || chosen.length !== selected.length;
  const sortingPlayers = mode === "add" && tab === "players";
  const players = available.filter(isTradePlayer);
  const visible: TradeAsset[] = sortingPlayers
    ? sortTradePlayers(players, sort, ratingLookup)
    : tab === "players"
      ? players
      : available.filter(isTradePick);
  async function save() {
    if (changed || !chosen.length || pending) return;
    try {
      await onSave(
        chosen.map((row) => ({
          ...(isTradePick(row)
            ? { pickId: row.pickId }
            : { playerId: row.playerId }),
          note: noteFor(row),
        })),
      );
    } catch {
      setError(
        "Could not save these listings. Check that you still own each selection and try again.",
      );
    }
  }
  const title = edit
    ? "Edit listing"
    : review
      ? "Listing notes"
      : "Add to trade block";
  return (
    <dialog
      ref={ref}
      aria-labelledby="trade-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-lg overflow-hidden rounded-2xl bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50"
    >
      <div className="flex max-h-[85dvh] flex-col text-sm">
        <header className="border-b px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <h2 id="trade-dialog-title" className="text-lg font-semibold">
              {title}
            </h2>
            <button
              aria-label="Close"
              disabled={pending}
              className="grid size-10 place-items-center rounded-lg hover:bg-slate-100"
              onClick={onClose}
            >
              <X size={19} />
            </button>
          </div>
          {!review && (
            <>
              <div
                role="group"
                aria-label="Available assets"
                className="flex gap-1 rounded-xl bg-slate-100 p-1"
              >
                {["players", "picks"].map((key) => (
                  <button
                    className="min-h-10 flex-1 rounded-lg text-xs font-semibold aria-pressed:bg-white aria-pressed:shadow-sm"
                    key={key}
                    aria-pressed={tab === key}
                    onClick={() => setTab(key)}
                  >
                    {key === "players" ? "Players" : "Draft picks"} ·{" "}
                    {
                      available.filter((row) =>
                        key === "players" ? isTradePlayer(row) : isTradePick(row),
                      ).length
                    }
                  </button>
                ))}
              </div>
              {sortingPlayers && (
                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-600">
                  <label className="flex shrink-0 items-center gap-1">
                    Sort by
                    <select
                      value={sort}
                      onChange={(event) =>
                        setSort(
                          event.target.value as keyof typeof playerSortOptions,
                        )
                      }
                      className="h-9 rounded-lg border bg-white px-1 font-medium text-slate-900"
                    >
                      {Object.entries(playerSortOptions).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <span className="text-right text-[11px]">
                    Badges show season ratings
                  </span>
                </div>
              )}
            </>
          )}
        </header>
        <div
          key={review ? "review" : sortingPlayers ? sort : tab}
          className="min-h-0 space-y-2 overflow-y-auto overscroll-contain p-4"
        >
          {changed ? (
            <p role="alert">
              This selection is no longer available. Close and reopen the picker
              to refresh it.
            </p>
          ) : !review ? (
            <>
              {!visible.length && (
                <p className="py-6 text-center text-slate-500">
                  {tab === "players"
                    ? "No more players available."
                    : "No available picks in the next two drafts."}
                </p>
              )}
              {visible.map((row, index) => {
                const id = tradeAssetId(row),
                  pressed = selected.includes(id),
                  prev = visible[index - 1];
                const player = isTradePlayer(row) ? row : null;
                const outlook =
                  sortingPlayers && player?.isUnderContract
                    ? contractOutlook(
                        player.yearsRemaining,
                        player.expiryStatus,
                      )
                    : undefined;
                const team =
                  player && findNhlTeamByAbbreviation(nhlTeams, player.nhlTeam);
                const rating = player
                  ? ratingLookup?.(
                      player.playerId,
                      player.nhlApiId,
                      player.fullName,
                    )
                  : undefined;
                const tier = playerRatingTier(rating?.rank, rating?.group);
                return (
                  <div key={id}>
                    {sortingPlayers &&
                      sort === "position" &&
                      player &&
                      (!prev ||
                        !("playerId" in prev) ||
                        tradePositionIndex(prev) !==
                          tradePositionIndex(player)) && (
                        <h3 className="mb-2 mt-3 text-xs font-bold uppercase tracking-wide text-slate-500">
                          {positionGroups[tradePositionIndex(player)]}
                        </h3>
                      )}
                    {"pickId" in row &&
                      (!prev ||
                        !("pickId" in prev) ||
                        prev.seasonId !== row.seasonId) && (
                        <h3 className="mb-2 mt-3 text-xs font-bold uppercase tracking-wide text-slate-500">
                          {row.draft}
                        </h3>
                      )}
                    <button
                      type="button"
                      aria-pressed={pressed}
                      onClick={() => {
                        setSelected(
                          pressed
                            ? selected.filter((x) => x !== id)
                            : [...selected, id],
                        );
                        setError("");
                      }}
                      className={cn(
                        "flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left hover:border-slate-400 aria-pressed:border-emerald-600",
                        sortingPlayers
                          ? "aria-pressed:ring-1 aria-pressed:ring-emerald-600"
                          : "aria-pressed:bg-emerald-50",
                        outlook?.shade,
                      )}
                    >
                      <span
                        className={
                          "grid size-5 shrink-0 place-items-center rounded-md border " +
                          (pressed
                            ? "border-emerald-700 bg-emerald-700 text-white"
                            : "border-slate-300 bg-white")
                        }
                      >
                        {pressed && <Check size={14} />}
                      </span>
                      {player && team && (
                        <NHLLogo
                          team={team}
                          size={24}
                          className="mx-0 shrink-0"
                        />
                      )}
                      <span className="min-w-0 flex-1 font-medium">
                        {row.fullName}
                        {"playerId" in row && (
                          <span className="block text-xs font-normal text-slate-500">
                            {row.nhlPos.join("/") || row.posGroup}
                            {!team && " · " + (row.nhlTeam.join("/") || "FA")}
                            {row.isUnderContract && (
                              <span className={outlook?.text}>
                                {" · " + (outlook?.label ?? "Signed")}
                              </span>
                            )}
                          </span>
                        )}
                      </span>
                      {player && mode === "add" ? (
                        <span
                          className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-semibold tabular-nums ${tier?.class ?? getRosterRatingClass(null)}`}
                          title={tier?.range}
                        >
                          <span className="sr-only">
                            NHL season rating {tier?.range}{" "}
                          </span>
                          {rating ? formatNumber(rating.value, 2) : "--"}
                        </span>
                      ) : (
                        "playerId" in row &&
                        row.overallRating != null && (
                          <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold tabular-nums">
                            {row.overallRating.toFixed(1)}
                          </span>
                        )
                      )}
                    </button>
                  </div>
                );
              })}
            </>
          ) : (
            <>
              {!edit && chosen.some(isTradePlayer) && (
                <label className="block space-y-1 border-b pb-3 font-medium">
                  General notes
                  <textarea
                    className="block w-full rounded-lg border p-2 font-normal"
                    rows={2}
                    placeholder="What are you looking for?"
                    maxLength={TRADE_BLOCK_NOTE_LIMIT}
                    value={generalNote}
                    onChange={(e) => setGeneralNote(e.target.value)}
                  />
                  <span className="block text-xs font-normal text-slate-500">
                    Applies to all selected players unless you edit their note
                    below.
                  </span>
                </label>
              )}
              {chosen.map((row) => (
                <label
                  className="block space-y-1 pb-2 font-medium"
                  key={tradeAssetId(row)}
                >
                  {row.fullName}
                  <textarea
                    className="block w-full rounded-lg border p-2 font-normal"
                    rows={2}
                    placeholder="What are you looking for? (optional)"
                    maxLength={TRADE_BLOCK_NOTE_LIMIT}
                    value={noteFor(row)}
                    onChange={(e) =>
                      setNotes({ ...notes, [tradeAssetId(row)]: e.target.value })
                    }
                  />
                </label>
              ))}
            </>
          )}
        </div>
        <footer className="space-y-2 border-t p-3">
          {error && (
            <p role="alert" className="text-xs text-red-700">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {review && !edit ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  setReview(false);
                  setError("");
                }}
              >
                Back
              </Button>
            ) : (
              <span className="text-xs font-semibold">
                {selected.length} selected
              </span>
            )}
            {!review ? (
              <Button
                size="sm"
                disabled={changed || !selected.length}
                onClick={() => setReview(true)}
              >
                Add notes
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={pending || changed || !chosen.length}
                onClick={() => void save()}
              >
                {pending
                  ? "Saving…"
                  : edit
                    ? "Save note"
                    : "Add to block (" + chosen.length + ")"}
              </Button>
            )}
          </div>
        </footer>
      </div>
    </dialog>
  );
}
