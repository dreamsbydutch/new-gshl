import { TrophyWin } from "../team/TrophyCase";
import { AwardsList } from "@gshl-utils/domain/constants";
import type { GSHLTeam, Season } from "@gshl-types";
import type { PlayerHistorySplit } from "@gshl-lib/types/player-history";
import {
  ALL_STAR_AWARD_LABELS,
  ALL_STAR_MEDAL_EMOJIS,
  AWARD_CATALOG_BY_KEY,
  PLAYER_TROPHY_ICON_AWARDS,
  PLAYER_TROPHY_ICON_URLS,
  PLAYER_TROPHY_LABELS,
  getAwardLabel,
} from "@gshl-lib/config/awards";
import { usePlayerAwardHistory } from "@gshl-hooks/main/usePlayerAwardHistory";
import { playerTeamTrophies } from "@gshl-utils/features/player-team-trophies";

export function PlayerAwardHistory({
  playerId,
  seasons,
  splits,
}: {
  playerId: string;
  seasons: readonly Pick<Season, "id" | "name" | "year">[];
  splits: readonly PlayerHistorySplit[];
}) {
  const history = usePlayerAwardHistory(playerId, [
    ...new Set(splits.map((row) => row.seasonId)),
  ]);
  const bySeason = new Map(seasons.map((s) => [s.id, s]));
  const newest = (a: { seasonId: string }, b: { seasonId: string }) =>
    Number(bySeason.get(b.seasonId)?.year ?? 0) -
    Number(bySeason.get(a.seasonId)?.year ?? 0);
  const wins = [
    ...new Map(
      history.personal.map((row) => [`${row.seasonId}:${row.award}`, row]),
    ).values(),
  ].sort(newest);
  const trophies = playerTeamTrophies(
    history.trophies,
    history.teams,
    splits,
  ).sort(newest);
  const sections = [
    {
      title: "Player awards",
      rows: wins
        .filter((r) => PLAYER_TROPHY_LABELS.has(r.award))
        .map(personalCard),
    },
    {
      title: "All-Star teams",
      rows: wins
        .filter((r) => ALL_STAR_AWARD_LABELS.has(r.award))
        .map(personalCard),
    },
    {
      title: "Team trophies",
      rows: trophies.map((r) => card(r.award, r.label, r.seasonId, r.team)),
    },
  ].filter((section) => section.rows.length);
  function personalCard(row: (typeof wins)[number]) {
    const phase =
      row.award === AwardsList.PLAYOFF_AS ||
      row.award === AwardsList.CONN_SMYTHE
        ? "PO"
        : "RS";
    const ids = new Set(
      splits
        .filter(
          (s) =>
            s.seasonId === row.seasonId &&
            s.phase === phase &&
            (Number(s.stats.days) > 0 || Number(s.stats.GP) > 0),
        )
        .map((s) => s.teamId),
    );
    const team =
      ids.size === 1 ? history.teams.find((t) => ids.has(t.id)) : undefined;
    return card(row.award, getAwardLabel(row.award), row.seasonId, team);
  }
  function card(
    award: (typeof wins)[number]["award"],
    fullName: string,
    seasonId: string,
    team?: GSHLTeam,
  ) {
    const imageUrl =
      PLAYER_TROPHY_ICON_URLS.get(award) ??
      AWARD_CATALOG_BY_KEY.get(PLAYER_TROPHY_ICON_AWARDS.get(award) ?? award)
        ?.imageUrl ??
      "";
    return {
      id: [seasonId, award, team?.id].join(":"),
      award,
      catalog: { fullName, imageUrl },
      seasonYear: bySeason.get(seasonId)?.year ?? "",
      franchiseName: team?.name ?? null,
      franchiseLogoUrl: team?.logoUrl ?? null,
      symbol: ALL_STAR_AWARD_LABELS.has(award)
        ? (ALL_STAR_MEDAL_EMOJIS.get(award) ?? String.fromCodePoint(0x2b50))
        : undefined,
    };
  }
  if (!sections.length) return null;
  return (
    <section aria-label="Awards history" className="space-y-3">
      <h3 className="text-lg font-semibold">Awards history</h3>
      {sections.map(({ title, rows }) => (
        <section key={title} className="rounded-xl border bg-slate-50 p-3">
          <h4 className="font-semibold">{title}</h4>
          {[...new Set(rows.map((row) => row.award))].map((award) => {
            const cards = rows.filter((row) => row.award === award);
            return (
              <section key={award} className="mt-3">
                <h5 className="text-sm font-semibold">
                  {cards[0]?.catalog.fullName}
                </h5>
                <div className="mt-1 grid grid-cols-6 sm:grid-cols-8 md:grid-cols-10 lg:grid-cols-12">
                  {cards.map((card) => (
                    <TrophyWin key={card.id} card={card} symbol={card.symbol} />
                  ))}
                </div>
              </section>
            );
          })}
        </section>
      ))}
    </section>
  );
}
