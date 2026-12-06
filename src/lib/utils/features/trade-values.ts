import type {
  Contract,
  DraftPick,
  Franchise,
  Team,
  Player,
  Season,
} from "@gshl-types";
import { SALARY_CAP } from "../domain/constants";
import {
  isPendingTradeDraft,
  tradeSigningDay,
  transferableContractKind,
} from "../domain/contracts";
import { buildPickValues } from "./draft-pick-values";
import { buildSalaryByPlayerId } from "../../../../scripts/src/runtime/player-market-salary";

export interface TradeAsset {
  draftYear?: string;
  id: string;
  label: string;
  points: number;
  detail: string;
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

/** Interpolate between equally rated draft candidates at their mean pick price. */
export function talentPrice(
  rating: number,
  anchors: readonly { rating: number; points: number }[],
) {
  const top = anchors[0];
  if (!top) return 0;
  if (rating >= top.rating) return top.points + 10 * (rating - top.rating);
  for (let index = 1; index < anchors.length; index++) {
    const upper = anchors[index - 1]!;
    const lower = anchors[index]!;
    if (rating >= lower.rating) {
      const fraction = (rating - lower.rating) / (upper.rating - lower.rating);
      return lower.points + fraction * (upper.points - lower.points);
    }
  }
  return 0;
}

type DraftSeason = Pick<Season, "startDate" | "endDate"> & { name?: string };
type TradePick = Pick<
  DraftPick,
  "id" | "pick" | "round" | "isSigning" | "playerId"
>;
type RatedPlayer = Pick<
  Player,
  "id" | "fullName" | "overallRating" | "ownerId" | "seasonRating" | "age"
>;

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
  const signed = new Set(
    picks.filter((p) => p.isSigning).map((p) => p.playerId),
  );
  const selected = new Set(
    picks.filter((p) => !p.isSigning && p.playerId).map((p) => p.playerId),
  );
  const pool = players.filter(
    (p) => !signed.has(p.id) && (!covered.has(p.id) || selected.has(p.id)),
  );
  const chart = buildPickValues(ordered, pool, players);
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
  return { chart, pool, assets };
}

export function nextProjectedDraft(previous: DraftSeason, today: string) {
  const shift = (date: string, years: number) => {
    const shifted = new Date(date);
    shifted.setUTCFullYear(shifted.getUTCFullYear() + years);
    return shifted.toISOString().slice(0, 10);
  };
  let years = Math.max(
    1,
    Number(today.slice(0, 4)) - Number(previous.startDate.slice(0, 4)),
  );
  if (shift(previous.startDate, years) <= today) years++;
  const startDate = shift(previous.startDate, years),
    endDate = shift(previous.endDate, years);
  return {
    name: startDate.slice(0, 4) + "-" + endDate.slice(2, 4),
    startDate,
    endDate,
  };
}

type CalendarSeason = DraftSeason & {
  id: string;
  nhlOnly?: boolean;
  draftStartAt?: string | null;
};
export function tradeDraftWindow(
  calendar: CalendarSeason[],
  today: string,
  now: number,
) {
  const league = calendar
    .filter((s) => !s.nhlOnly)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const pending = league.filter((s) =>
    isPendingTradeDraft(
      s.startDate,
      s.draftStartAt ? Date.parse(s.draftStartAt) : null,
      today,
      now,
    ),
  );
  const history = league.filter((s) => !pending.includes(s)).reverse();
  function next(
    previous?: DraftSeason,
  ): (DraftSeason & { id?: string }) | undefined {
    if (!previous) return pending[0];
    const projection = nextProjectedDraft(previous, today);
    const issued = pending.find(
      (s) => s.startDate.slice(0, 4) > previous.startDate.slice(0, 4),
    );
    return issued &&
      issued.startDate.slice(0, 4) <= projection.startDate.slice(0, 4)
      ? issued
      : projection;
  }
  const season = next(history[0]);
  return {
    season,
    following: season && next(season),
    history: history
      .filter((s) => s.startDate >= "2021-01-01")
      .map((s) => s.id),
  };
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
  contracts = contracts.filter(transferableContractKind);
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
  const { chart, pool, assets } = priceDraft(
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
      ).assets,
    );
  }
  if (!chart.length || !chart[0]!.adjusted) {
    return assets.concat(
      players.map((p) => ({
        id: "player-" + p.id,
        label: p.fullName,
        points: 0,
        unpriced: true,
        detail: "Insufficient rated draft depth",
      })),
    );
  }
  const ratings = pool
    .flatMap((p) =>
      typeof p.overallRating === "number" && Number.isFinite(p.overallRating)
        ? [p.overallRating]
        : [],
    )
    .sort((a, b) => b - a);
  const replacement = ratings[chart.length]!;
  const groups = new Map<number, number[]>();
  chart.forEach((row, i) => {
    const rating = ratings[i]!;
    if (rating <= replacement) return;
    const group = groups.get(rating) ?? [];
    group.push(row.points);
    groups.set(rating, group);
  });
  const anchors = [...groups].map(([rating, prices]) => ({
    rating,
    points: prices.reduce((sum, p) => sum + p, 0) / prices.length,
  }));
  anchors.push({ rating: replacement, points: 0 });
  const market = buildSalaryByPlayerId(
    players.flatMap((p) =>
      typeof p.overallRating === "number" && Number.isFinite(p.overallRating)
        ? [
            {
              playerId: p.id,
              overallRating: p.overallRating,
              seasonRating: p.seasonRating ?? null,
              age: p.age ?? null,
            },
          ]
        : [],
    ),
  );
  for (const player of players) {
    if (
      typeof player.overallRating !== "number" ||
      !Number.isFinite(player.overallRating)
    )
      continue;
    const talent = talentPrice(player.overallRating, anchors);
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
          talent,
          from,
          to,
          seasonStart,
          seasonEnd,
          year === baseYear && current ? playoffs : undefined,
        );
        const capCost = (cap / SALARY_CAP) * chart[0]!.points * capShare;
        const projectedSalary = market.get(player.id)!;
        const salaryAdjustment =
          (projectedSalary / SALARY_CAP) * chart[0]!.points * share - capCost;
        const pickCost =
          share > 0 && seasonStart >= Date.parse(asOf) && from === seasonStart
            ? chart.at(-1)!.points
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
          net: (playing + salaryAdjustment - pickCost) * weight,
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
        talent,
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
    const points = breakdown.length
      ? breakdown.reduce((sum, s) => sum + s.net, 0)
      : talent * draftWeight;
    const detail = breakdown.length
      ? "Remaining roster rights"
      : "Upcoming one-season playing value · assumes roster rights";
    assets.push({
      id: "player-" + player.id,
      label: player.fullName,
      points: Math.round(points),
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
