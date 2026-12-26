import type {
  MarketPositionSlot,
  UfaFreeAgentView,
  UfaMarketSort,
  UfaStatView,
} from "@gshl-types";
import { matchesMarketPositions } from "./team-market-snapshot";
import { formatUfaStat } from "./ufa";

export function formatUfaStatLabel(key: keyof UfaStatView): string {
  if (key === "PM") return "+/-";
  if (key === "SVP") return "SV%";
  return key;
}

export function ufaMarketStats(goalies: boolean): (keyof UfaStatView)[] {
  return goalies
    ? ["GP", "W", "GAA", "SVP", "GA", "SV", "SA", "SO", "QS", "RBS"]
    : ["GP", "G", "A", "P", "PPP", "SOG", "HIT", "BLK", "PM", "PIM"];
}

export function selectUfaMarket(
  players: readonly UfaFreeAgentView[],
  positions: readonly MarketPositionSlot[],
  search: string,
  affordable: boolean,
  sort: UfaMarketSort,
) {
  const query = search.trim().toLowerCase();
  const goalies = positions.includes("G");
  const rows = players.filter(
    (player) =>
      (player.positionGroup === "G") === goalies &&
      matchesMarketPositions(
        { nhlPos: player.positions, posGroup: player.positionGroup },
        positions,
      ) &&
      (!affordable || player.affordableTerms.length > 0) &&
      [player.fullName, player.nhlTeam].some((value) =>
        value.toLowerCase().includes(query),
      ),
  );
  const key = sort.key;
  function value(player: UfaFreeAgentView) {
    if (key === "salary") return player.salary;
    if (key === "overall") return player.overallRating || NaN;
    if (key === "player") return 0;
    return Number(formatUfaStat(player.stats, key));
  }
  return rows.sort((a, b) => {
    const left = value(a),
      right = value(b);
    const missing =
      Number(!Number.isFinite(left)) - Number(!Number.isFinite(right));
    const delta =
      key === "player" ? a.fullName.localeCompare(b.fullName) : left - right;
    return (
      missing ||
      (sort.ascending ? delta : -delta) ||
      b.overallRating - a.overallRating ||
      a.fullName.localeCompare(b.fullName)
    );
  });
}

export function projectUfaPreview(player: UfaFreeAgentView): UfaFreeAgentView {
  const fits = player.affordableTerms.length > 0;
  return {
    ...player,
    existingOffer: null,
    canOffer: fits,
    disabledReason: fits
      ? null
      : "Your franchise does not have enough available cap space.",
  };
}
