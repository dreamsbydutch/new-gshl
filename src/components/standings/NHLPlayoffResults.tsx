import Image from "next/image";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import type {
  NHLStandings,
  NHLPlayoffSeries as Series,
} from "@gshl-lib/types/nhl";
import { NHL_DIVISION_ORDER } from "@gshl-utils/features/nhl";

export function NHLPlayoffResults({ data }: { data: NHLStandings }) {
  const series = data.playoffBracket?.series ?? [];
  const played = series.filter(
    (item) => item.topSeedTeam && item.bottomSeedTeam,
  );
  if (!played.length) {
    return (
      <p className="py-4 text-center text-sm text-slate-500">
        Playoff results are unavailable for this season.
      </p>
    );
  }

  function feeders(item: Series) {
    return [item.topSeedTeam, item.bottomSeedTeam].map((team) =>
      played.find(
        (prior) =>
          prior.playoffRound === item.playoffRound - 1 &&
          prior.winningTeamId === team?.id,
      ),
    );
  }

  function card(item: Series) {
    return (
      <article
        aria-label={item.seriesTitle}
        className="w-36 shrink-0 divide-y rounded-lg border bg-white text-sm shadow-sm"
      >
        {(["top", "bottom"] as const).map((side) => {
          const team = item[`${side}SeedTeam`]!;
          return (
            <div
              key={team.id}
              title={team.name.default}
              className={`flex items-center gap-1.5 px-2 py-2 ${team.id === item.winningTeamId ? "font-bold text-slate-950" : "text-slate-600"}`}
            >
              <span className="w-7 shrink-0 text-center text-xs tabular-nums">
                {item[`${side}SeedRankAbbrev`]?.replace(/^D(?=\d+$)/, "")}
              </span>
              <NHLLogo
                team={{ name: team.abbrev, logoUrl: "" }}
                size={20}
                className="!mx-0"
              />
              <abbr title={team.name.default} className="no-underline">
                {team.abbrev}
              </abbr>
              <span
                className="ml-auto tabular-nums"
                aria-label={`${item[`${side}SeedWins`] ?? 0} series wins`}
              >
                {item[`${side}SeedWins`] ?? 0}
              </span>
            </div>
          );
        })}
      </article>
    );
  }

  function branch(item: Series, right: boolean) {
    const previous = feeders(item).filter((seed): seed is Series =>
      Boolean(seed),
    );
    const divisionWinner =
      item.playoffRound === 2
        ? previous.find(
            (seed) =>
              seed.topSeedRankAbbrev === "D1" &&
              seed.bottomSeedRankAbbrev?.startsWith("WC"),
          )?.topSeedTeam
        : undefined;
    const division =
      divisionWinner &&
      data.standings.find(
        (row) => row.teamAbbrev.default === divisionWinner.abbrev,
      )?.divisionName;
    return (
      <div
        key={item.seriesLetter}
        className={`flex items-center ${right ? "flex-row-reverse" : ""}`}
      >
        {previous.length > 0 && (
          <div
            className={`grid gap-3 border-slate-300 ${right ? "border-l pl-3" : "border-r pr-3"}`}
          >
            {previous.map((seed) => branch(seed, right))}
          </div>
        )}
        {previous.length > 0 && (
          <span className="w-3 border-t border-slate-300" />
        )}
        <div className="relative">
          {division && NHL_DIVISION_ORDER.some((name) => name === division) && (
            <Image
              src={`/nhl-divisions/${division.toLowerCase()}.png`}
              alt={division}
              width={44}
              height={30}
              className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2"
            />
          )}
          {card(item)}
        </div>
      </div>
    );
  }

  const final = played.find((item) => item.seriesAbbrev === "SCF");
  const [left, right] = final ? feeders(final) : [];
  const advanced = new Set(played.flatMap(feeders));
  const roots = played.filter((item) => item !== final && !advanced.has(item));
  return (
    <div
      role="region"
      aria-label="Playoff series results"
      tabIndex={0}
      className="overflow-x-auto"
    >
      <div className="mx-auto grid w-max gap-4 py-3">
        {roots.map((item) => branch(item, false))}
        {final && (
          <div className="flex items-center gap-3">
            {left && branch(left, false)}
            <div className="grid justify-items-center gap-2">
              <Image
                src="/awards/gshl-cup-transparent.png"
                alt="Stanley Cup"
                width={80}
                height={104}
                className="h-24 w-auto object-contain"
              />
              {card(final)}
            </div>
            {right && branch(right, true)}
          </div>
        )}
      </div>
    </div>
  );
}
