import type {
  TradeAsset,
  TradeBlockFilterGroup,
  TradePickAsset,
  TradePlayerAsset,
  TradePlayerSalaryDisplay,
  TradeProposalInput,
  TradeRatingLookup,
  TradeSideSummary,
} from "@gshl-lib/types/trades";
import { ContractStatus } from "../domain/constants";
import { formatMoney } from "../core/format";
import { contractOutlook } from "./contract-outlook";
import { getDisplayedRosterSalary } from "./team-roster";

export const playerSortOptions = {
  overall: "Overall rating",
  season: "Season rating",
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
  options: { query?: string; group?: TradeBlockFilterGroup } = {},
): T[] {
  const query = options.query?.trim().toLowerCase() ?? "";
  const group = options.group ?? "all";
  return assets.filter((row) => {
    const assetGroup = isTradePick(row) ? "pick" : row.posGroup;
    if (group !== "all" && assetGroup !== group) return false;
    if (!query) return true;
    const fields = [
      row.fullName,
      row.team.name,
      row.team.abbr,
      row.note,
      ...(isTradePlayer(row) ? [...row.nhlPos, ...row.nhlTeam] : [row.draft]),
    ];
    return fields.filter(Boolean).join(" ").toLowerCase().includes(query);
  });
}

export function formatContractTermLabel(
  yearsRemaining: number | null,
  expiryStatus?: string | null,
): string {
  if (yearsRemaining == null) return "Term unavailable";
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
    | "isUnderContract"
    | "contractSalary"
    | "capHit"
    | "yearsRemaining"
    | "expiryStatus"
    | "baseSalary"
    | "isSignable"
  >,
): TradePlayerSalaryDisplay {
  const baseSalary =
    player.baseSalary != null && Number.isFinite(player.baseSalary) && player.baseSalary > 0
      ? player.baseSalary
      : null;

  if (player.isUnderContract) {
    const outlook = contractOutlook(player.yearsRemaining, player.expiryStatus);
    const hasSalary =
      player.contractSalary != null &&
      Number.isFinite(player.contractSalary) &&
      player.contractSalary > 0;
    const primary = hasSalary
      ? formatMoney(player.contractSalary)
      : "Salary unavailable";
    const secondaryParts: string[] = [];
    if (
      player.capHit != null &&
      Number.isFinite(player.capHit) &&
      player.capHit > 0 &&
      player.capHit !== player.contractSalary
    ) {
      secondaryParts.push(`Cap ${formatMoney(player.capHit)}`);
    }
    if (player.yearsRemaining === 1 && baseSalary != null) {
      const est = getDisplayedRosterSalary(baseSalary, {
        expiryStatus: player.expiryStatus ?? undefined,
      });
      secondaryParts.push(
        `${player.expiryStatus === ContractStatus.RFA ? "RFA" : "Est."} ${formatMoney(est)}`,
      );
    }
    return {
      primary,
      termLabel: formatContractTermLabel(
        player.yearsRemaining,
        player.expiryStatus,
      ),
      termClassName: outlook?.text ?? "text-slate-500",
      secondary: secondaryParts.length ? secondaryParts.join(" · ") : null,
      isContracted: true,
    };
  }

  if (baseSalary != null) {
    return {
      primary: formatMoney(baseSalary),
      termLabel: player.isSignable ? "Est. signing" : "Base salary",
      termClassName: "text-slate-500",
      secondary: null,
      isContracted: false,
    };
  }

  return {
    primary: "Unsigned",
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
  const score = (player: TradePlayerAsset) =>
    (sort === "season"
      ? ratings?.(player.playerId, player.nhlApiId, player.fullName)?.value
      : player.overallRating) ?? -Infinity;
  const surname = (name: string) => name.trim().replace(/^\S+\s+/, "");
  return [...players].sort((a, b) => {
    if (sort === "position") {
      const group = tradePositionIndex(a) - tradePositionIndex(b);
      if (group) return group;
    }
    if (sort !== "alpha") {
      const difference = score(b) - score(a);
      if (difference) return difference;
    }
    return (
      surname(a.fullName).localeCompare(surname(b.fullName), "en", {
        sensitivity: "base",
      }) || a.fullName.localeCompare(b.fullName)
    );
  });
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
  selectedOwnerId: string,
  viewerOwnerId: string | null | undefined,
  canManage: boolean,
  isCommissioner = false,
) {
  return {
    teamListings: listings.filter(
      (listing) => listing.ownerId === selectedOwnerId,
    ),
    leagueListings: listings.filter(
      (listing) => listing.ownerId !== selectedOwnerId,
    ),
    canManageTeam:
      canManage &&
      Boolean(selectedOwnerId) &&
      selectedOwnerId === viewerOwnerId,
    canRemoveTeamListings:
      canManage &&
      Boolean(selectedOwnerId) &&
      (selectedOwnerId === viewerOwnerId || isCommissioner),
  };
}
