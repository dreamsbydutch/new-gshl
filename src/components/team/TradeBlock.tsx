"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import {
  ArrowDownWideNarrow,
  ArrowLeftRight,
  Check,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { useNHLTeams, useToast } from "@gshl-hooks";
import { useTradeBlockBoard } from "@gshl-hooks/features/useTradeBlockBoard";
import type {
  MarketCapSeasonProjection,
  MarketPositionSlot,
} from "@gshl-lib/types/market-snapshot";
import type { TradeAsset } from "@gshl-lib/types/trades";
import type { GSHLTeam, NHLTeam } from "@gshl-types";
import { Button, Skeleton } from "@gshl-ui";
import {
  findNhlTeamByAbbreviation,
  formatNumber,
  getPlayerNhlAbbreviation,
} from "@gshl-utils";
import {
  categories,
  goalieCategories,
  type indexCategories,
  type indexRosterRatings,
} from "@gshl-utils/features/roster-categories";
import { playerRatingTier } from "@gshl-utils/features/player-rating-tiers";
import { openMarketTable as t } from "@gshl-utils/features/open-market-table";
import {
  TRADE_BLOCK_NOTE_LIMIT,
  describeTradePlayerSalary,
  filterTradeAssets,
  getTradeBlockPerspective,
  isTradePick,
  isTradePlayer,
} from "@gshl-utils/features/trade-block";
import { TradeAssetDialog } from "./TradeAssetDialog";
import { TradeBuilderDialog } from "./TradeBuilderDialog";

export function TradeBlock({
  currentTeam,
  mode = "all",
  selectedPositions,
  capSeasons,
  onStartTrade,
}: {
  currentTeam: Pick<GSHLTeam, "ownerId" | "name" | "seasonId">;
  mode?: "all" | "league" | "myBlock";
  selectedPositions?: readonly MarketPositionSlot[];
  capSeasons?: readonly MarketCapSeasonProjection[];
  onStartTrade?: (asset?: TradeAsset) => void;
}) {
  const { data: nhlTeams } = useNHLTeams();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [picksOnly, setPicksOnly] = useState(false);
  const [seasonSort, setSeasonSort] = useState(false);
  const [dialog, setDialog] = useState<{
    mode: "add" | "edit" | "trade";
    listingId?: string | null;
  } | null>(null);
  const {
    market,
    lookup,
    ratingLookup,
    ratingsLoading,
    stats,
    listings,
    candidates,
    partners,
    viewer,
    viewerTeam,
    canManage,
  } = useTradeBlockBoard(
    currentTeam.seasonId,
    dialog?.mode === "add" || dialog?.mode === "trade",
  );
  if (!market.data)
    return (
      <div aria-label="Loading trade block" className="space-y-2">
        {[1, 2, 3].map((n) => (
          <Skeleton key={n} className="h-14 w-full" />
        ))}
      </div>
    );
  const perspective = getTradeBlockPerspective(
    listings,
    currentTeam.ownerId,
    viewer,
    canManage,
    market.data.isCommissioner,
  );
  const scopedListings =
    mode === "myBlock"
      ? perspective.teamListings
      : mode === "league"
        ? perspective.leagueListings
        : listings;
  const hasPicks = scopedListings.some(isTradePick);
  const activePositions = picksOnly ? undefined : selectedPositions;
  const rows = filterTradeAssets(scopedListings, {
    query: search,
    group: picksOnly ? "pick" : "all",
    positions: activePositions,
  });
  const target = listings.find((row) => row.listingId === dialog?.listingId);
  const viewerTeamName = viewerTeam?.name ?? currentTeam.name ?? "Your team";
  async function saveInlineNote(row: TradeAsset, note: string) {
    try {
      await market.saveBatch.mutateAsync([
        {
          ...(isTradePick(row)
            ? { pickId: row.pickId }
            : { playerId: row.playerId }),
          note,
        },
      ]);
    } catch {
      toast({
        variant: "destructive",
        title: "Could not save note",
        description: "Refresh the trade block and try again.",
      });
      throw new Error("Could not save note");
    }
  }
  async function remove(row: TradeAsset) {
    if (!row.listingId) return;
    try {
      await market.remove.mutateAsync({ listingId: row.listingId });
      toast({ title: "Listing removed", description: row.fullName });
    } catch {
      toast({
        variant: "destructive",
        title: "Could not remove listing",
        description: "Refresh the trade block and try again.",
      });
    }
  }
  return (
    <section
      aria-labelledby="trade-block-heading"
      className="w-full min-w-0 space-y-3"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="trade-block-heading" className="text-lg font-semibold">
          {mode === "myBlock" ? "My block" : "Trade block"}{" "}
          <span className="text-sm font-normal text-slate-500">
            {scopedListings.length}
          </span>
        </h2>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            {mode !== "myBlock" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  onStartTrade ? onStartTrade() : setDialog({ mode: "trade" })
                }
              >
                <ArrowLeftRight size={15} />
                Build trade
              </Button>
            )}
            {mode !== "league" && (
              <Button size="sm" onClick={() => setDialog({ mode: "add" })}>
                <Plus size={16} />
                Add to block
              </Button>
            )}
          </div>
        )}
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border bg-white px-3 text-slate-500">
          <Search size={16} />
          <input
            type="search"
            aria-label="Search trade block"
            placeholder="Search trade block"
            className="min-w-0 flex-1 bg-transparent py-2 text-sm text-slate-900"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="flex min-h-10 items-center gap-1 rounded-lg border bg-white px-2 text-xs font-medium text-slate-700">
          <ArrowDownWideNarrow size={15} aria-hidden="true" />
          <select
            aria-label="Sort trade block by rating, highest first"
            value={seasonSort ? "season" : "overall"}
            onChange={(event) => setSeasonSort(event.target.value === "season")}
            className="h-10 bg-transparent"
          >
            <option value="overall">Overall rating</option>
            <option value="season">Season rating</option>
          </select>
        </label>
        {hasPicks && (
          <button
            type="button"
            aria-pressed={picksOnly}
            onClick={() => setPicksOnly((current) => !current)}
            className="min-h-10 rounded-lg border bg-white px-3 text-xs font-medium text-slate-700 aria-pressed:border-slate-900 aria-pressed:bg-slate-900 aria-pressed:text-white"
          >
            Picks only
          </button>
        )}
      </div>
      {stats.error && (
        <p role="status" className="text-xs">
          Season stats are unavailable.{" "}
          <button className="underline" onClick={stats.retry}>
            Retry
          </button>
        </p>
      )}
      {seasonSort && ratingsLoading && rows.some((row) => "playerId" in row) ? (
        <p role="status" className="text-xs text-slate-500">
          Loading season ratings…
        </p>
      ) : rows.length ? (
        <TradeListingRows
          listings={rows}
          nhlTeams={nhlTeams}
          lookup={lookup}
          seasonRatings={ratingLookup}
          seasonSort={seasonSort}
          viewer={viewer}
          busy={market.remove.isPending}
          onSaveNote={
            canManage ? (row, note) => saveInlineNote(row, note) : undefined
          }
          onEdit={
            canManage
              ? (row) => setDialog({ mode: "edit", listingId: row.listingId })
              : undefined
          }
          onRemove={
            canManage || market.data.isCommissioner
              ? (row) => void remove(row)
              : undefined
          }
          moderate={
            market.data.isCommissioner && currentTeam.ownerId !== viewer
              ? currentTeam.ownerId
              : undefined
          }
          onTrade={
            canManage
              ? (row) =>
                  onStartTrade
                    ? onStartTrade(row)
                    : setDialog({ mode: "trade", listingId: row.listingId })
              : undefined
          }
        />
      ) : (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">
          {scopedListings.length
            ? "No listings match these filters."
            : mode === "myBlock"
              ? perspective.canManageTeam
                ? "No players or picks are on your trade block yet."
                : `${currentTeam.name} has no players or picks listed.`
              : mode === "league"
                ? "No other teams have listed players or picks yet."
                : "No players or picks are on the trade block yet."}
        </p>
      )}
      {dialog && canManage && dialog.mode === "trade" && (
        <TradeBuilderDialog
          partners={partners}
          viewerTeamName={viewerTeamName}
          viewerAssets={candidates}
          initialTarget={target}
          nhlTeams={nhlTeams}
          ratingLookup={ratingLookup}
          capSeasons={capSeasons}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog && canManage && dialog.mode !== "trade" && (
        <TradeAssetDialog
          mode={dialog.mode}
          target={target}
          candidates={candidates}
          nhlTeams={nhlTeams}
          ratingLookup={ratingLookup}
          pending={market.saveBatch.isPending}
          onClose={() => setDialog(null)}
          onSave={async (items) => {
            await market.saveBatch.mutateAsync(items);
            setDialog(null);
            setPicksOnly(false);
            setSearch("");
            toast({
              title:
                dialog.mode === "edit"
                  ? "Listing updated"
                  : "Added to trade block",
              description:
                items.length +
                " " +
                (items.length === 1 ? "listing" : "listings"),
            });
          }}
        />
      )}
    </section>
  );
}

export function TradeListingRows({
  listings,
  nhlTeams,
  lookup,
  seasonRatings,
  seasonSort = false,
  viewer,
  busy,
  moderate,
  onEdit,
  onSaveNote,
  onRemove,
  onTrade,
}: {
  listings: TradeAsset[];
  nhlTeams: NHLTeam[];
  lookup?: ReturnType<typeof indexCategories>;
  seasonRatings?: ReturnType<typeof indexRosterRatings>;
  seasonSort?: boolean;
  viewer?: string | null;
  busy?: boolean;
  moderate?: string | null;
  onEdit?: (row: TradeAsset) => void;
  onSaveNote?: (row: TradeAsset, note: string) => Promise<void>;
  onRemove?: (row: TradeAsset) => void;
  onTrade?: (row: TradeAsset) => void;
}) {
  const rows = listings.map((row) => {
    if ("pickId" in row) return { row, sortRating: null, metric: undefined };
    const metric = seasonRatings?.(row.playerId, row.nhlApiId, row.fullName);
    const seasonValue = metric?.value ?? row.seasonRating;
    return {
      row,
      metric,
      sortRating: seasonSort ? seasonValue : row.overallRating,
    };
  });
  rows.sort((a, b) => {
    if ("pickId" in a.row) return "pickId" in b.row ? 0 : 1;
    if ("pickId" in b.row) return -1;
    return (
      (b.sortRating ?? -Infinity) - (a.sortRating ?? -Infinity) ||
      a.row.fullName.localeCompare(b.row.fullName)
    );
  });
  return (
    <div className={t.wrapper}>
      <table className="w-full min-w-[740px] border-collapse text-left text-xs">
        <caption className="sr-only">
          Trade block listings with player talent, season performance, active
          contracts, and notes
        </caption>
        <thead className={t.thead}>
          <tr>
            <th scope="col" className={`min-w-[185px] ${t.th}`}>
              Player / Pick
            </th>
            <th scope="col" className={`w-[86px] text-center ${t.th}`}>
              Talent
            </th>
            <th scope="col" className={`min-w-[255px] ${t.th}`}>
              Performance{" "}
              <span className="font-normal normal-case text-slate-500">
                · NHL season
              </span>
            </th>
            <th scope="col" className={`min-w-[132px] ${t.th}`}>
              Contract
            </th>
            <th scope="col" className={`min-w-[140px] max-w-[220px] ${t.th}`}>
              Notes
            </th>
            <th scope="col" className={`w-[72px] ${t.stickyTh}`}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {rows.map(({ row, metric }) => {
            const own = row.ownerId === viewer;
            const player = isTradePlayer(row) ? row : null;
            const pick = isTradePick(row) ? row : null;
            const goalie = player?.posGroup === "G";
            const talentTier = player
              ? playerRatingTier(player.overallRank, "overall")
              : undefined;
            const seasonScore = metric?.value ?? player?.seasonRating ?? null;
            const seasonTier = player
              ? metric
                ? playerRatingTier(metric.rank, metric.group)
                : playerRatingTier(player.seasonRank, "overall")
              : undefined;
            const salary = player ? describeTradePlayerSalary(player) : null;
            const values = player
              ? lookup?.(
                  player.nhlApiId,
                  player.fullName,
                  getPlayerNhlAbbreviation(player.nhlTeam),
                  goalie,
                )
              : undefined;
            return (
              <tr
                key={row.listingId}
                className={
                  own ? "group bg-emerald-50/50" : "group hover:bg-slate-50"
                }
              >
                <td className={t.td}>
                  <div className="min-w-0">
                    <div className={`flex items-center gap-1.5 ${t.playerName}`}>
                      {row.team.logoUrl && (
                        <Image
                          alt={row.team.name}
                          title={row.team.name}
                          width={18}
                          height={18}
                          className="size-[18px] shrink-0 object-contain"
                          src={row.team.logoUrl}
                        />
                      )}
                      {player ? (
                        <PlayerProfileTrigger
                          playerId={player.playerId}
                          name={row.fullName}
                        />
                      ) : (
                        <span>{row.fullName}</span>
                      )}
                    </div>
                    <div className={t.playerMeta}>
                      {player ? (
                        <>
                          <NHLLogo
                            team={findNhlTeamByAbbreviation(
                              nhlTeams,
                              player.nhlTeam,
                            )}
                            size={t.nhlLogoSize}
                            className="mx-0"
                          />
                          <span className="font-medium">
                            {player.nhlPos.join("/") || player.posGroup}
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-500">{pick?.draft}</span>
                      )}
                    </div>
                  </div>
                </td>
                <td className={`${t.tdBorder} text-center tabular-nums`}>
                  {player ? (
                    <div className="inline-flex flex-col items-center gap-0.5">
                      <span
                        title={
                          talentTier?.range
                            ? `Overall talent · ${talentTier.range}`
                            : "Overall rating"
                        }
                        className={`${t.ratingBadge} ${talentTier?.class ?? "bg-slate-100 text-slate-800"}`}
                      >
                        {player.overallRating != null
                          ? formatNumber(player.overallRating, 2)
                          : "--"}
                      </span>
                      {player.overallRank != null && (
                        <span className={t.rankLabel}>
                          #{player.overallRank}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span
                      className={`${t.ratingBadge} bg-slate-100 text-slate-700`}
                    >
                      Rd {pick?.round}
                    </span>
                  )}
                </td>
                <td className={t.tdBorder}>
                  {player ? (
                    <div className="flex items-center gap-2 sm:gap-2.5">
                      <span
                        title="Season rating"
                        className={`${t.perfBlock} ${seasonTier ? `${seasonTier.accent} ${seasonTier.subtle}` : "border-slate-300 bg-slate-50"}`}
                      >
                        <span className="text-[8px] font-bold uppercase tracking-wider text-slate-500">
                          SEA
                        </span>
                        <span className="text-[11px] font-bold text-slate-900 sm:text-xs">
                          {seasonScore != null
                            ? formatNumber(seasonScore, 2)
                            : "--"}
                        </span>
                      </span>
                      <dl className="grid flex-1 grid-cols-7 gap-1 border-l border-slate-200 pl-2 text-center tabular-nums leading-tight sm:pl-2.5">
                        {(goalie ? goalieCategories : categories).map(
                          (label, index) => {
                            const n = values?.[index];
                            return (
                              <div key={label}>
                                <dt className={t.statLabel}>{label}</dt>
                                <dd className={t.statValue}>
                                  {n == null
                                    ? "–"
                                    : label === "GAA"
                                      ? n.toFixed(2)
                                      : label === "SV%"
                                        ? n.toFixed(3).replace(/^0/, "")
                                        : label === "TOI"
                                          ? Math.round(n / 60)
                                          : n}
                                </dd>
                              </div>
                            );
                          },
                        )}
                      </dl>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-400 sm:text-xs">
                      Upcoming draft pick
                    </span>
                  )}
                </td>
                <td className={`${t.tdBorder} tabular-nums`}>
                  {salary ? (
                    salary.isContracted ? (
                      <div className="space-y-0.5 leading-tight">
                        <div className="text-[11px] font-semibold text-emerald-800 sm:text-xs">
                          {salary.primary}
                        </div>
                        {salary.termLabel && (
                          <div
                            className={`whitespace-nowrap text-[10px] font-medium sm:text-[11px] ${salary.termClassName ?? "text-slate-500"}`}
                          >
                            {salary.termLabel}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-400 sm:text-xs">
                        —
                      </span>
                    )
                  ) : (
                    <span className="text-[11px] text-slate-400 sm:text-xs">
                      Draft pick
                    </span>
                  )}
                </td>
                <td
                  className={
                    own && onSaveNote
                      ? "border-l border-slate-200 p-1 align-middle sm:p-1.5"
                      : `${t.tdBorder} text-[11px] leading-[15px] text-slate-700 [overflow-wrap:anywhere] sm:text-xs sm:leading-4`
                  }
                >
                  {own && onSaveNote ? (
                    <InlineListingNoteInput
                      assetName={row.fullName}
                      initialNote={row.note ?? ""}
                      onSave={(nextNote) => onSaveNote(row, nextNote)}
                    />
                  ) : row.note ? (
                    <ListingNote note={row.note} />
                  ) : (
                    <span className="text-slate-400">Open to offers</span>
                  )}
                </td>
                <td
                  className={
                    own
                      ? `${t.stickyTd} bg-emerald-50 group-hover:bg-emerald-50`
                      : t.stickyTd
                  }
                >
                  <div className="flex items-center justify-center gap-0.5">
                    {own && onEdit && !onSaveNote && (
                      <button
                        type="button"
                        className="grid size-8 place-items-center rounded text-slate-700 hover:bg-slate-100"
                        title="Edit listing"
                        aria-label={"Edit " + row.fullName}
                        onClick={() => onEdit(row)}
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                    )}
                    {(own || moderate === row.ownerId) && onRemove && (
                      <button
                        type="button"
                        className="grid size-8 place-items-center rounded text-red-700 hover:bg-red-50"
                        title="Remove listing"
                        disabled={busy}
                        aria-label={"Remove " + row.fullName}
                        onClick={() => onRemove(row)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    )}
                    {!own && onTrade && (
                      <button
                        type="button"
                        title={"Start trade for " + row.fullName}
                        aria-label={"Start trade for " + row.fullName}
                        onClick={() => onTrade(row)}
                        className="inline-flex size-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 shadow-xs transition-colors hover:border-slate-900 hover:bg-slate-900 hover:text-white sm:h-8 sm:w-auto sm:px-2.5"
                      >
                        <ArrowLeftRight size={14} aria-hidden="true" />
                        <span className="hidden sm:inline">Trade</span>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function InlineListingNoteInput({
  assetName,
  initialNote,
  onSave,
}: {
  assetName: string;
  initialNote: string;
  onSave: (note: string) => Promise<void>;
}) {
  const [value, setValue] = useState(initialNote);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");

  useEffect(() => {
    setValue(initialNote);
  }, [initialNote]);

  async function commit() {
    const trimmed = value.trim();
    if (trimmed === initialNote.trim()) {
      if (value !== initialNote) setValue(initialNote);
      return;
    }
    setStatus("saving");
    try {
      await onSave(trimmed);
      setStatus("saved");
      setTimeout(() => setStatus("idle"), 1500);
    } catch {
      setValue(initialNote);
      setStatus("idle");
    }
  }

  return (
    <div className="relative flex w-full items-center">
      <textarea
        rows={2}
        aria-label={`Listing note for ${assetName}`}
        placeholder="Open to offers"
        maxLength={TRADE_BLOCK_NOTE_LIMIT}
        value={value}
        disabled={status === "saving"}
        onChange={(event) => {
          setValue(event.target.value.replace(/\r?\n/g, " "));
          if (status === "saved") setStatus("idle");
        }}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            setValue(initialNote);
            event.currentTarget.blur();
          }
        }}
        className="block h-[38px] w-full min-w-[150px] resize-none overflow-hidden rounded border border-transparent bg-transparent px-1.5 py-1 pr-5 text-[11px] leading-[15px] text-slate-700 placeholder:text-slate-400 hover:border-slate-200/80 hover:bg-white/60 focus:border-slate-400 focus:bg-white focus:outline-none sm:h-[40px] sm:text-xs sm:leading-4"
      />
      {status === "saving" && (
        <span className="pointer-events-none absolute right-1.5 top-1 text-[10px] text-slate-400">
          …
        </span>
      )}
      {status === "saved" && (
        <Check
          size={12}
          aria-label="Note saved"
          className="pointer-events-none absolute right-1.5 top-1.5 text-emerald-700"
        />
      )}
    </div>
  );
}

function ListingNote({ note }: { note: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}
      className="block min-h-9 w-full text-left"
    >
      <span className={expanded ? "whitespace-pre-wrap" : "line-clamp-2"}>
        {note}
      </span>
    </button>
  );
}
