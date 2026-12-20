import type {
  Contract,
  DraftPick,
  Franchise,
  Team,
  Player,
  Season,
} from "@gshl-types";

import { tradeSigningDay, transferableContractKind } from "../domain/contracts";
import {
  buildPickValues,
  draftAvailability,
  eliteDraftReturns,
  draftedStarValue,
  forecastSigningSlots,
  playingPoints,
  signingTerms,
  capPointsPerMillion,
} from "./draft-pick-values";

export {
  nextProjectedDraft,
  tradeDraftWindow,
} from "../domain/trade-draft-window";

export interface TradeAsset {
  draftYear?: string;
  eliteSelectionProbability?: number;
  favorite?: { id: string; name?: string; probability: number };
  id: string;
  label: string;
  points: number;
  detail: string;
  renewal?: {
    points: number;
    salary: number;
    terms: number[];
    netByTerm: number[];
  };
  draftDay?: { year: number; playing: number; option: number; total: number };
  unpriced?: boolean;
  seasons?: {
    name: string;
    cap: number;
    share: number;
    weight: number;
    playing: number;
    playoff: number;
    capCost: number;
    projectedSalary?: number;
    salaryAdjustment?: number;
    pickCost: number;
    net: number;
  }[];
}

type DraftSeason = Pick<Season, "startDate" | "endDate"> & { name?: string };
type TradePick = Pick<
  DraftPick,
  "id" | "pick" | "round" | "isSigning" | "playerId"
>;
type RatedPlayer = Pick<
  Player,
  | "id"
  | "fullName"
  | "overallRating"
  | "ownerId"
  | "seasonRating"
  | "age"
  | "salary"
> &
  Partial<Pick<Player, "isSignable" | "isResignable">>;

function playingValue(
  talent: number,
  from: number,
  to: number,
  start: number,
  end: number,
  playoffs?: { startDate: string; endDate: string },
) {
  const day = 86400000;
  const first = playoffs
    ? Date.parse(playoffs.startDate)
    : Math.max(start, end - 20 * day);
  const last = playoffs ? Date.parse(playoffs.endDate) : end;
  const fraction = (a: number, b: number) =>
    a > b
      ? 0
      : Math.max(0, Math.min(to, b) - Math.max(from, a) + day) / (b - a + day);
  const playoff = 0.3 * talent * fraction(first, last);
  return {
    playing: 0.7 * talent * fraction(start, first - day) + playoff,
    playoff,
  };
}

function priceDraft(
  season: DraftSeason,
  picks: TradePick[],
  players: RatedPlayer[],
  contracts: Contract[],
  draftWeight: number,
  nearerDraft?: string,
) {
  const covered = new Map(
    contracts
      .filter(
        (c) =>
          c.startDate <= season.startDate && c.expiryDate >= season.startDate,
      )
      .map((c) => [c.playerId, c]),
  );
  const reserved = new Set(
    picks.map((p) => Number(p.pick)).filter((n) => n > 0),
  );
  let next = 1;
  const ordered = [...picks]
    .sort((a, b) => Number(a.round) - Number(b.round))
    .map((p) => {
      if (p.isSigning || Number(p.pick) > 0) return p;
      while (reserved.has(next)) next++;
      return { ...p, pick: String(next++) };
    });
  const forecast = forecastSigningSlots(ordered, season.startDate, contracts);
  const signed = new Set(
    forecast.filter((p) => p.isSigning).map((p) => p.playerId),
  );
  const selected = new Set(
    picks.filter((p) => !p.isSigning && p.playerId).map((p) => p.playerId),
  );
  const pool = players.filter(
    (p) => !signed.has(p.id) && (!covered.has(p.id) || selected.has(p.id)),
  );
  const eliteRights = eliteDraftReturns(season.startDate, players, contracts);
  const chart = buildPickValues(
    forecast,
    pool,
    players,
    draftAvailability(season.startDate, players, contracts, nearerDraft),
    nearerDraft ? 2 : 1,
    eliteRights,
  );
  const slotByNumber = new Map(
    ordered.filter((p) => !p.isSigning).map((p) => [Number(p.pick), p]),
  );
  const picksById = new Map(picks.map((p) => [p.id, p]));
  const assets: TradeAsset[] = chart.flatMap((row) => {
    const slot = slotByNumber.get(Number(row.pick))!;
    if (slot.playerId) return [];
    const projected = !Number(picksById.get(slot.id)?.pick);
    return [
      {
        id: "pick-" + slot.id,
        favorite: row.favorite,
        eliteSelectionProbability: row.eliteSelectionProbability,
        draftYear: season.startDate.slice(0, 4),
        label:
          (season.name ? season.name + " / " : "") +
          (projected ? "Round " + row.round + " / Estimated pick " : "Pick ") +
          row.pick,
        points: Math.round(row.points * draftWeight),
        detail:
          "Round " +
          row.round +
          " / " +
          row.points +
          " draft-day pts x " +
          draftWeight.toFixed(2),
      },
    ];
  });
  return { chart, eliteRights, assets };
}

function projectedInventory(
  season: DraftSeason,
  template: TradePick[],
  contracts: Contract[],
): TradePick[] {
  const keepers = new Set(
    contracts
      .filter(
        (c) =>
          c.startDate <= season.startDate && c.expiryDate >= season.startDate,
      )
      .map((c) => c.playerId),
  );
  return [...template]
    .sort((a, b) => Number(a.round) - Number(b.round))
    .slice(0, Math.max(0, template.length - keepers.size))
    .map((p, i) => ({
      id: season.startDate + "-projection-" + i,
      round: p.round,
      pick: "",
      isSigning: false,
      playerId: null,
    }));
}

export function buildTradeAssets(
  season: DraftSeason,
  picks: Pick<DraftPick, "id" | "pick" | "round" | "isSigning" | "playerId">[],
  players: RatedPlayer[],
  contracts: Contract[],
  calendar: Pick<Season, "startDate" | "endDate">[] = [season],
  asOf = season.startDate,
  following?: { season: DraftSeason; picks: TradePick[] },
  playoffs?: { startDate: string; endDate: string },
  template: TradePick[] = picks,
): TradeAsset[] {
  contracts = contracts.filter(
    (c) => transferableContractKind(c) && c.signingStatus !== "Buyout",
  );
  const start = new Date(season.startDate);
  const draftYear = start.getUTCFullYear();
  const current = calendar.find(
    (s) => s.startDate <= asOf && asOf <= s.endDate,
  );
  const baseYear = current
    ? new Date(current.startDate).getUTCFullYear()
    : draftYear;
  const draftWeight = 0.8 ** (draftYear - baseYear);
  const day = 86400000;
  const windows = new Map(
    calendar.map((s) => [new Date(s.startDate).getUTCFullYear(), s]),
  );
  const terms = new Map<string, Contract[]>();
  for (const contract of contracts) {
    if (contract.expiryDate < asOf) continue;
    const list = terms.get(contract.playerId) ?? [];
    list.push(contract);
    terms.set(contract.playerId, list);
  }
  const { chart, eliteRights, assets } = priceDraft(
    season,
    picks.length ? picks : projectedInventory(season, template, contracts),
    players,
    contracts,
    draftWeight,
  );
  if (following) {
    const inventory = following.picks.length
      ? following.picks
      : projectedInventory(following.season, template, contracts);
    assets.push(
      ...priceDraft(
        following.season,
        inventory,
        players,
        contracts,
        draftWeight * 0.8,
        season.startDate,
      ).assets,
    );
  }
  for (const player of players) {
    if (
      typeof player.overallRating !== "number" ||
      !Number.isFinite(player.overallRating)
    ) {
      assets.push({
        id: "player-" + player.id,
        label: player.fullName,
        points: 0,
        unpriced: true,
        detail: "Keeper rating unavailable",
      });
      continue;
    }
    const grade = player.overallRating;
    const talent = playingPoints(grade, player.age);
    const keeperCost = chart.at(-1)?.points ?? 0;
    const quote =
      typeof player.salary === "number" && player.salary > 0
        ? player.salary
        : undefined;
    // Blend the current campaign into the forecast as the season progresses.
    const elapsed = current
      ? Math.max(
          0,
          Math.min(
            1,
            (Date.parse(asOf) - Date.parse(current.startDate)) /
              (Date.parse(current.endDate) - Date.parse(current.startDate)),
          ),
        )
      : 0;
    const liveWeight =
      typeof player.seasonRating === "number" &&
      Number.isFinite(player.seasonRating)
        ? elapsed / 2
        : 0;
    const currentTalent =
      talent * (1 - liveWeight) +
      Math.max(0, (player.seasonRating ?? 0) - 53) * 25 * liveWeight;
    const breakdown: NonNullable<TradeAsset["seasons"]> = [];
    const deals = terms.get(player.id) ?? [];
    const lastYear = Math.max(
      0,
      ...deals.map((c) =>
        new Date(
          c.capHitEndDate && c.capHitEndDate > c.expiryDate
            ? c.capHitEndDate
            : c.expiryDate,
        ).getUTCFullYear(),
      ),
    );
    for (let year = baseYear; year <= lastYear; year++) {
      // Extend the upcoming season's month/day pattern beyond the published schedule.
      const window = windows.get(year) ?? {
        startDate: year + season.startDate.slice(4),
        endDate: year + 1 + season.endDate.slice(4),
      };
      const seasonStart = Date.parse(window.startDate);
      const seasonEnd = Date.parse(window.endDate);
      let accountedThrough = seasonStart - day;
      for (const deal of [...deals].sort((a, b) =>
        a.startDate.localeCompare(b.startDate),
      )) {
        const from = Math.max(
          seasonStart,
          Date.parse(asOf),
          Date.parse(deal.startDate),
          accountedThrough + day,
        );
        const to = Math.min(seasonEnd, Date.parse(deal.expiryDate));
        const capEnd = Math.min(
          seasonEnd,
          Date.parse(deal.capHitEndDate ?? deal.expiryDate),
        );
        const capFrom = Math.max(
          seasonStart,
          Date.parse(asOf),
          Date.parse(deal.startDate),
        );
        const capShare =
          Math.max(0, capEnd - capFrom + day) / (seasonEnd - seasonStart + day);
        if (!(from <= to) && !capShare) continue;
        const cap = Number(deal.capHit ?? deal.contractSalary);
        if (!Number.isFinite(cap) || cap < 0) continue;
        const share =
          Math.max(0, to - from + day) / (seasonEnd - seasonStart + day);
        const weight = 0.8 ** (year - baseYear);
        const { playing, playoff } = playingValue(
          year === baseYear
            ? currentTalent
            : playingPoints(grade, player.age, year - baseYear + 1),
          from,
          to,
          seasonStart,
          seasonEnd,
          year === baseYear && current ? playoffs : undefined,
        );
        const capCost = (cap / 1e6) * capPointsPerMillion * capShare;
        const projectedSalary = quote;
        const salaryAdjustment =
          projectedSalary === undefined
            ? undefined
            : (projectedSalary / 1e6) * capPointsPerMillion * share - capCost;
        const pickCost =
          share > 0 && seasonStart >= Date.parse(asOf) && from === seasonStart
            ? keeperCost
            : 0;
        breakdown.push({
          name: year + "–" + String(year + 1).slice(-2),
          cap,
          share,
          weight,
          playing,
          playoff,
          capCost,
          projectedSalary,
          salaryAdjustment,
          pickCost,
          net: (playing - capCost - pickCost) * weight,
        });
        accountedThrough = Math.max(accountedThrough, to);
      }
    }
    // A drafted roster player can carry the current season's rights without a cap hit.
    if (
      current &&
      player.ownerId &&
      !deals.some((c) => c.startDate <= asOf && c.expiryDate >= asOf)
    ) {
      const start = Date.parse(current.startDate),
        end = Date.parse(current.endDate);
      const upcomingTerm = deals
        .filter((c) => c.startDate > asOf)
        .map((c) => Date.parse(c.startDate) - day);
      const to = Math.min(end, ...upcomingTerm);
      const { playing, playoff } = playingValue(
        currentTalent,
        Date.parse(asOf),
        to,
        start,
        end,
        playoffs,
      );
      breakdown.unshift({
        name: baseYear + "–" + String(baseYear + 1).slice(-2),
        cap: 0,
        share: (to - Date.parse(asOf) + day) / (end - start + day),
        weight: 1,
        playing,
        playoff,
        capCost: 0,
        pickCost: 0,
        net: playing,
      });
    }
    const lastDeal = [...deals].sort((a, b) =>
      b.expiryDate.localeCompare(a.expiryDate),
    )[0];
    const status = lastDeal?.expiryStatus ?? player.isResignable;
    const canRenew = lastDeal
      ? status === "RFA"
      : player.ownerId &&
        player.isSignable &&
        (status === "RFA" || status === "DRAFT");
    let renewal: TradeAsset["renewal"];
    if (canRenew && quote && chart.length) {
      const terms = signingTerms(grade, player.age, status === "RFA");
      const salary = quote * (status === "RFA" ? 1.15 : 1);
      const firstYear = lastDeal
        ? Math.max(
            current ? baseYear + 1 : baseYear,
            Number(lastDeal.expiryDate.slice(0, 4)) +
              Number(lastDeal.expiryDate.slice(4) >= season.startDate.slice(4)),
          )
        : current
          ? baseYear + 1
          : baseYear;
      const netByTerm = [0];
      let net = 0,
        expected = 0;
      for (let term = 1; term <= 3; term++) {
        const wait = firstYear - baseYear + term - 1;
        net +=
          0.8 ** wait *
          (playingPoints(grade, player.age, wait + 1) -
            (salary / 1e6) * capPointsPerMillion -
            keeperCost);
        netByTerm.push(net);
        expected += terms[term]! * Math.max(0, net);
      }
      renewal = { points: expected, salary, terms, netByTerm };
    }
    const points = breakdown.length
      ? breakdown.reduce((sum, s) => sum + s.net, 0)
      : !current && renewal
        ? 0
        : talent * draftWeight;
    const detail = breakdown.length
      ? "Remaining roster rights"
      : renewal
        ? "Offseason signing rights"
        : "Upcoming one-season playing value · assumes roster rights";
    assets.push({
      id: "player-" + player.id,
      label: player.fullName,
      points: Math.round(points + (renewal?.points ?? 0)),
      renewal,
      draftDay:
        eliteRights.has(player.id) && quote && chart.length
          ? {
              year: draftYear,
              ...draftedStarValue(grade, player.age, quote, keeperCost),
            }
          : undefined,
      detail,
      seasons: breakdown,
    });
  }
  return assets;
}

export function tradeAssetOwnership(
  franchises: Pick<Franchise, "id" | "ownerId">[],
  teams: Pick<Team, "id" | "franchiseId">[],
  players: Pick<Player, "id" | "ownerId" | "gshlTeamId">[],
  contracts: Pick<
    Contract,
    | "playerId"
    | "ownerId"
    | "contractType"
    | "expiryStatus"
    | "startDate"
    | "tradeSigningDate"
    | "signingDate"
    | "expiryDate"
  >[],
  picks: (Pick<DraftPick, "id" | "gshlTeamId"> & {
    projectedFranchiseId?: string;
  })[],
  today: string,
) {
  const byOwner = new Map(franchises.map((f) => [f.ownerId, f.id]));
  const byTeam = new Map(teams.map((t) => [t.id, t.franchiseId]));
  const rights = new Map(
    contracts
      .filter((c) => {
        const signed =
          c.tradeSigningDate === undefined
            ? tradeSigningDay(Date.parse(c.signingDate ?? c.startDate))
            : c.tradeSigningDate;
        return (
          transferableContractKind(c) &&
          signed !== null &&
          signed <= today &&
          c.expiryDate >= today
        );
      })
      .map((c) => [c.playerId, c.ownerId]),
  );
  const result = new Map<string, string>();
  for (const p of players) {
    const owner = rights.get(p.id) ?? p.ownerId;
    const franchise = owner
      ? byOwner.get(owner)
      : p.gshlTeamId
        ? byTeam.get(p.gshlTeamId)
        : undefined;
    if (franchise) result.set("player-" + p.id, franchise);
  }
  for (const pick of picks) {
    const franchise = pick.projectedFranchiseId ?? byTeam.get(pick.gshlTeamId);
    if (franchise) result.set("pick-" + pick.id, franchise);
  }
  return {
    franchiseByAsset: result,
    contractedAssetIds: new Set(
      Array.from(rights.keys(), (id) => "player-" + id),
    ),
  };
}
