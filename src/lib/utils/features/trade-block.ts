import { displayPositions } from "../domain/player-positions";
import type {
  MarketPositionSlot,
  TradeAsset,
  TradeBlockFilterGroup,
  TradePickAsset,
  TradePlayerAsset,
  TradePlayerSalaryDisplay,
  TradeProposalAssetDetail,
  TradeProposalInput,
  TradeRatingLookup,
  TradeSideSummary,
} from "@gshl-types";
import { extractSurname, formatMoney } from "../core/format";
import { contractOutlook } from "./contract-outlook";
import { RATING_NAMES } from "../domain/rating-names";
import { matchesMarketPositions } from "./team-market-snapshot";

export const playerSortOptions = {
  overall: RATING_NAMES.overall.label,
  season: RATING_NAMES.seasonGrade.label,
  alpha: "Last name A–Z",
  position: "Position groups",
} as const;

export const positionGroups = [
  "Forwards",
  "Defense",
  "Goalies",
  "Other",
] as const;

export const tradeBlockFilterOptions: ReadonlyArray<
  readonly [TradeBlockFilterGroup, string]
> = [
  ["all", "All"],
  ["F", "Forwards"],
  ["D", "Defense"],
  ["G", "Goalies"],
  ["pick", "Picks"],
] as const;

export function isTradePlayer(asset: TradeAsset): asset is TradePlayerAsset {
  return "playerId" in asset;
}

export function isTradePick(asset: TradeAsset): asset is TradePickAsset {
  return "pickId" in asset;
}

export function tradeAssetId(asset: TradeAsset): string {
  return isTradePick(asset) ? asset.pickId : asset.playerId;
}

export function tradeAssetGroup(
  asset: TradeAsset,
): Exclude<TradeBlockFilterGroup, "all"> {
  if (isTradePick(asset)) return "pick";
  if (
    asset.posGroup === "F" ||
    asset.posGroup === "D" ||
    asset.posGroup === "G"
  ) {
    return asset.posGroup;
  }
  return "F";
}

export function filterTradeAssets<T extends TradeAsset>(
  assets: readonly T[],
  options: {
    query?: string;
    group?: TradeBlockFilterGroup;
    positions?: readonly MarketPositionSlot[];
  } = {},
): T[] {
  const query = options.query?.trim().toLowerCase() ?? "";
  const group = options.group ?? "all";
  const positions = options.positions;
  return assets.filter((row) => {
    if (positions?.length) {
      if (isTradePick(row)) return false;
      if (!matchesMarketPositions(row, positions)) return false;
    } else {
      const assetGroup = isTradePick(row) ? "pick" : row.posGroup;
      if (group !== "all" && assetGroup !== group) return false;
    }
    if (!query) return true;
    const fields = [
      row.fullName,
      row.team.name,
      row.team.abbr,
      row.note,
      ...(isTradePlayer(row)
        ? [...displayPositions(row), ...row.nhlTeam]
        : [row.draft]),
    ];
    return fields.filter(Boolean).join(" ").toLowerCase().includes(query);
  });
}

export function formatContractTermLabel(
  yearsRemaining: number | null,
  expiryStatus?: string | null,
): string {
  if (
    yearsRemaining == null ||
    !Number.isFinite(yearsRemaining) ||
    yearsRemaining < 1
  ) {
    return "Term unavailable";
  }
  if (yearsRemaining === 1) {
    return contractOutlook(yearsRemaining, expiryStatus)?.label ?? "Expiring";
  }
  if (yearsRemaining === 2) return "One more year";
  if (yearsRemaining === 3) return "Two more years";
  return `${yearsRemaining - 1} more years`;
}

export function describeTradePlayerSalary(
  player: Pick<
    TradePlayerAsset,
    "isUnderContract" | "contractSalary" | "yearsRemaining" | "expiryStatus"
  >,
): TradePlayerSalaryDisplay {
  if (player.isUnderContract) {
    const outlook = contractOutlook(player.yearsRemaining, player.expiryStatus);
    const hasSalary =
      player.contractSalary != null &&
      Number.isFinite(player.contractSalary) &&
      player.contractSalary > 0;
    const primary = hasSalary
      ? formatMoney(player.contractSalary)
      : "Salary unavailable";
    return {
      primary,
      termLabel: formatContractTermLabel(
        player.yearsRemaining,
        player.expiryStatus,
      ),
      termClassName: outlook?.text ?? "text-slate-500",
      secondary: null,
      isContracted: true,
    };
  }

  return {
    primary: "—",
    termLabel: null,
    termClassName: null,
    secondary: null,
    isContracted: false,
  };
}

export function summarizeTradeSide(
  assets: readonly TradeAsset[],
): TradeSideSummary {
  let playerCount = 0;
  let pickCount = 0;
  let contractedCount = 0;
  let totalSalary = 0;
  let totalCapHit = 0;

  for (const asset of assets) {
    if (isTradePick(asset)) {
      pickCount += 1;
      continue;
    }
    playerCount += 1;
    if (asset.isUnderContract) {
      contractedCount += 1;
      if (asset.contractSalary != null && asset.contractSalary > 0) {
        totalSalary += asset.contractSalary;
      }
      if (asset.capHit != null && asset.capHit > 0) {
        totalCapHit += asset.capHit;
      }
    }
  }

  return {
    totalCount: assets.length,
    playerCount,
    pickCount,
    contractedCount,
    totalSalary,
    totalCapHit,
  };
}

function formatProposalAssetLine(asset: TradeAsset): string {
  if (isTradePick(asset)) return `- ${asset.fullName}`;
  if (!asset.isUnderContract) return `- ${asset.fullName}`;
  const salary =
    asset.contractSalary != null && asset.contractSalary > 0
      ? formatMoney(asset.contractSalary)
      : "Signed";
  const term = formatContractTermLabel(
    asset.yearsRemaining,
    asset.expiryStatus,
  );
  return `- ${asset.fullName} (${salary}, ${term})`;
}

export function buildTradeProposalMessage({
  viewerTeamName,
  partnerTeamName,
  viewerSends,
  partnerSends,
  message,
}: TradeProposalInput): string {
  const viewerName = viewerTeamName.trim() || "My team";
  const partnerName = partnerTeamName.trim() || "Trade partner";
  const lines: string[] = [
    `Trade proposal: ${viewerName} ↔ ${partnerName}`,
    "",
    `${partnerName} sends:`,
    ...(partnerSends.length
      ? partnerSends.map(formatProposalAssetLine)
      : ["- None"]),
    "",
    `${viewerName} sends:`,
    ...(viewerSends.length
      ? viewerSends.map(formatProposalAssetLine)
      : ["- None"]),
  ];
  const note = message?.trim();
  if (note) {
    lines.push("", `Note: ${note}`);
  }
  return lines.join("\n");
}

export function tradePositionIndex(player: TradePlayerAsset) {
  switch (player.posGroup) {
    case "F":
      return 0;
    case "D":
      return 1;
    case "G":
      return 2;
    default:
      return 3;
  }
}

export function sortTradePlayers(
  players: readonly TradePlayerAsset[],
  sort: keyof typeof playerSortOptions,
  ratings?: TradeRatingLookup,
) {
  const collator = new Intl.Collator("en", { sensitivity: "base" });
  return players
    .map((player) => {
      const raw =
        sort === "season"
          ? ratings?.(player.playerId, player.nhlApiId, player.fullName)?.value
          : player.currentRating;
      return {
        player,
        group: sort === "position" ? tradePositionIndex(player) : 0,
        score:
          raw != null && Number.isFinite(raw) ? raw : Number.NEGATIVE_INFINITY,
        surname: extractSurname(player.fullName),
      };
    })
    .sort((a, b) => {
      if (sort === "position" && a.group !== b.group) {
        return a.group - b.group;
      }
      if (sort !== "alpha" && a.score !== b.score) {
        return b.score - a.score;
      }
      return (
        collator.compare(a.surname, b.surname) ||
        a.player.fullName.localeCompare(b.player.fullName)
      );
    })
    .map((entry) => entry.player);
}

export const TRADE_BLOCK_NOTE_LIMIT = 180;

/** Normalizes an owner-facing trade note before it crosses the data boundary. */
export function normalizeTradeBlockNote(value: string | null | undefined) {
  const note = value?.replace(/\s+/g, " ").trim() ?? "";
  if (note.length > TRADE_BLOCK_NOTE_LIMIT) {
    throw new Error(
      `Trade block notes must be ${TRADE_BLOCK_NOTE_LIMIT} characters or fewer.`,
    );
  }
  return note || undefined;
}

/** Separates the selected owner's listings from the league without granting edit access. */
export function getTradeBlockPerspective<T extends { ownerId: string }>(
  listings: readonly T[],
  selectedOwnerId: string | null | undefined,
  viewerOwnerId: string | null | undefined,
  canManage: boolean,
) {
  const ownerId = selectedOwnerId ?? "";
  const teamListings: T[] = [];
  const leagueListings: T[] = [];
  for (const listing of listings) {
    if (listing.ownerId === ownerId) teamListings.push(listing);
    else leagueListings.push(listing);
  }
  return {
    teamListings,
    leagueListings,
    canManageTeam: canManage && Boolean(ownerId) && ownerId === viewerOwnerId,
  };
}

export function formatSideSummary(summary: TradeSideSummary): string {
  if (!summary.totalCount) return "No assets selected";
  const parts: string[] = [];
  if (summary.playerCount) {
    parts.push(
      `${summary.playerCount} ${summary.playerCount === 1 ? "player" : "players"}`,
    );
  }
  if (summary.pickCount) {
    parts.push(
      `${summary.pickCount} ${summary.pickCount === 1 ? "pick" : "picks"}`,
    );
  }
  if (summary.totalSalary > 0) {
    parts.push(formatMoney(summary.totalSalary));
  }
  return parts.join(" · ");
}

export function summarizeTradeScope(
  receiveAssets: readonly TradeProposalAssetDetail[],
  sendAssets: readonly TradeProposalAssetDetail[],
  receiveSalary: number,
  sendSalary: number,
) {
  const inspect = (assets: readonly TradeProposalAssetDetail[]) => {
    let players = 0;
    let picks = 0;
    let ratingSum = 0;
    let ratingCount = 0;
    for (const asset of assets) {
      if (asset.kind === "pick") {
        picks += 1;
      } else {
        players += 1;
        if (
          asset.currentRating != null &&
          Number.isFinite(asset.currentRating)
        ) {
          ratingSum += asset.currentRating;
          ratingCount += 1;
        }
      }
    }
    const parts: string[] = [];
    if (players)
      parts.push(`${players} ${players === 1 ? "player" : "players"}`);
    if (picks) parts.push(`${picks} ${picks === 1 ? "pick" : "picks"}`);
    return {
      label: parts.join(" + ") || "0 assets",
      avg: ratingCount > 0 ? ratingSum / ratingCount : null,
    };
  };

  const received = inspect(receiveAssets);
  const sent = inspect(sendAssets);

  return {
    structureLabel: `${received.label} for ${sent.label}`,
    receiveAvg: received.avg,
    sendAvg: sent.avg,
    netCapDelta: sendSalary - receiveSalary, // positive = viewer frees cap space
  };
}
