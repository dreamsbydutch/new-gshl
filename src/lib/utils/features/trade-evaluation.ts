import type { LeagueTradeSummary } from "@gshl-lib/types/trades";
import type { TradeAsset } from "./trade-values";

/** Point gaps within this threshold reflect model noise across draft-depth bands. */
export const EVEN_TRADE_MARGIN = 50;

export interface TradeEvaluationSideInput {
  teamId: string;
  teamName: string;
  logoUrl?: string | null;
  received: readonly TradeAsset[];
}

export interface EvaluatedTradeSide {
  teamId: string;
  teamName: string;
  logoUrl: string | null;
  received: TradeAsset[];
  totalPoints: number;
  hasUnpriced: boolean;
}

export interface TradeVerdict {
  status: "winner" | "even" | "incomplete" | "unpriced";
  winnerTeamId?: string;
  winnerName?: string;
  loserTeamId?: string;
  loserName?: string;
  margin: number;
  shareA: number;
  shareB: number;
  summary: string;
}

export interface EvaluatedTrade {
  id: string;
  date: string;
  notes: string;
  sideA: EvaluatedTradeSide;
  sideB: EvaluatedTradeSide;
  verdict: TradeVerdict;
}

export function resolveTradeAsset(
  assetById: ReadonlyMap<string, TradeAsset>,
  kind: "player" | "pick",
  id: string,
  fallbackLabel: string,
): TradeAsset {
  const assetId = `${kind}-${id}`;
  const found = assetById.get(assetId);
  if (found) return found;
  return {
    id: assetId,
    label: fallbackLabel,
    points: 0,
    unpriced: true,
    detail:
      kind === "player"
        ? "Player is inactive or lacks a current keeper rating"
        : "Pick is outside the current two-draft valuation window",
  };
}

function buildSide(input: TradeEvaluationSideInput): EvaluatedTradeSide {
  const received = [...input.received];
  const hasUnpriced = received.some((asset) => asset.unpriced);
  const totalPoints = received.reduce((sum, asset) => sum + asset.points, 0);
  return {
    teamId: input.teamId,
    teamName: input.teamName,
    logoUrl: input.logoUrl ?? null,
    received,
    totalPoints,
    hasUnpriced,
  };
}

export function evaluateTradeSides(
  inputA: TradeEvaluationSideInput,
  inputB: TradeEvaluationSideInput,
): {
  sideA: EvaluatedTradeSide;
  sideB: EvaluatedTradeSide;
  verdict: TradeVerdict;
} {
  const sideA = buildSide(inputA);
  const sideB = buildSide(inputB);

  if (!sideA.received.length || !sideB.received.length) {
    return {
      sideA,
      sideB,
      verdict: {
        status: "incomplete",
        margin: 0,
        shareA: 50,
        shareB: 50,
        summary: "Add at least one received asset to each side to evaluate.",
      },
    };
  }

  if (sideA.hasUnpriced || sideB.hasUnpriced) {
    return {
      sideA,
      sideB,
      verdict: {
        status: "unpriced",
        margin: 0,
        shareA: 50,
        shareB: 50,
        summary:
          "One or more traded assets cannot be priced on the current scale.",
      },
    };
  }

  const diff = sideA.totalPoints - sideB.totalPoints;
  const margin = Math.abs(diff);
  const winner = diff > 0 ? sideA : diff < 0 ? sideB : undefined;
  const loser = diff > 0 ? sideB : diff < 0 ? sideA : undefined;

  let shareA = 50;
  let shareB = 50;
  if (sideA.totalPoints >= 0 && sideB.totalPoints >= 0) {
    const combined = sideA.totalPoints + sideB.totalPoints;
    if (combined > 0) {
      shareA = Math.round((sideA.totalPoints / combined) * 100);
      shareB = 100 - shareA;
    }
  } else if (diff !== 0) {
    shareA = diff > 0 ? 100 : 0;
    shareB = 100 - shareA;
  }

  if (!winner || !loser || margin <= EVEN_TRADE_MARGIN) {
    return {
      sideA,
      sideB,
      verdict: {
        status: "even",
        winnerTeamId: winner?.teamId,
        winnerName: winner?.teamName,
        loserTeamId: loser?.teamId,
        loserName: loser?.teamName,
        margin,
        shareA,
        shareB,
        summary:
          margin === 0 || !winner
            ? "Even trade — both sides received equal estimated value."
            : `Essentially even — ${winner.teamName} holds a slight +${margin} pt edge (within ${EVEN_TRADE_MARGIN} pts).`,
      },
    };
  }

  return {
    sideA,
    sideB,
    verdict: {
      status: "winner",
      winnerTeamId: winner.teamId,
      winnerName: winner.teamName,
      loserTeamId: loser.teamId,
      loserName: loser.teamName,
      margin,
      shareA,
      shareB,
      summary: `${winner.teamName} won the trade by ${margin} pts over ${loser.teamName}.`,
    },
  };
}

export function evaluateRecordedTrade(
  trade: LeagueTradeSummary,
  assetById: ReadonlyMap<string, TradeAsset>,
): EvaluatedTrade {
  const receivedBy = (teamId: string): TradeAsset[] => [
    ...trade.players
      .filter((player) => player.toTeamId === teamId)
      .map((player) =>
        resolveTradeAsset(assetById, "player", player.playerId, player.playerName),
      ),
    ...trade.picks
      .filter((pick) => pick.toTeamId === teamId)
      .map((pick) => resolveTradeAsset(assetById, "pick", pick.pickId, pick.label)),
  ];

  const { sideA, sideB, verdict } = evaluateTradeSides(
    {
      teamId: trade.teamA.id,
      teamName: trade.teamA.name,
      logoUrl: trade.teamA.logoUrl,
      received: receivedBy(trade.teamA.id),
    },
    {
      teamId: trade.teamB.id,
      teamName: trade.teamB.name,
      logoUrl: trade.teamB.logoUrl,
      received: receivedBy(trade.teamB.id),
    },
  );

  return {
    id: trade.id,
    date: trade.date,
    notes: trade.notes,
    sideA,
    sideB,
    verdict,
  };
}
