import Image from "next/image";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import type { NHLPlayoffSeries as Series } from "@gshl-lib/types/nhl";
import { NHL_DIVISION_ORDER } from "@gshl-utils/features/nhl";
import type { NHLPlayoffResultsProps } from "@gshl-lib/types/standings-props";

export function NHLPlayoffResults({ data }: NHLPlayoffResultsProps) {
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

  const includesQualifiers = played.some((item) => item.playoffRound === 0);

  function feeders(item: Series) {
    return [item.topSeedTeam, item.bottomSeedTeam].map((team) =>
      played.find(
        (prior) =>
          prior.playoffRound === item.playoffRound - 1 &&
          prior.winningTeamId === team?.id,
      ),
    );
  }

  const conferenceByTeam = new Map(
    data.standings.map((team) => [
      team.teamAbbrev.default,
      team.conferenceName,
    ]),
  );
  function conference(team: Series["topSeedTeam"]) {
    return team && conferenceByTeam.get(team.abbrev);
  }

  function card(item: Series) {
    const isFinal = item.seriesAbbrev === "SCF";
    return (
      <article
        aria-label={item.seriesTitle}
        className={`w-full max-w-36 divide-y rounded-lg border bg-white text-sm shadow-sm [container-type:inline-size] md:w-[var(--series-width)] md:shrink-0 ${isFinal ? "min-w-36 md:min-w-0" : ""}`}
      >
        {(isFinal && westFirst
          ? (["bottom", "top"] as const)
          : (["top", "bottom"] as const)
        ).map((side) => {
          const team = item[`${side}SeedTeam`]!;
          return (
            <div
              key={team.id}
              title={team.name.default}
              className={`items-center justify-items-center py-1 [@container(min-width:6.5rem)]:flex ${isFinal ? "grid grid-cols-[1fr_auto_1fr] px-1 text-xs" : "grid grid-cols-[1fr_auto_1fr] px-0.5 text-[10px]"} [@container(min-width:6.5rem)]:gap-1 [@container(min-width:6.5rem)]:px-1 [@container(min-width:6.5rem)]:py-1 [@container(min-width:6.5rem)]:text-xs ${team.id === item.winningTeamId ? "font-bold text-slate-950" : "text-slate-600"}`}
            >
              <span className="shrink-0 text-center tabular-nums [@container(min-width:6.5rem)]:w-6 [@container(min-width:6.5rem)]:text-xs">
                {item[`${side}SeedRankAbbrev`]?.replace(/^D(?=\d+$)/, "")}
              </span>
              <NHLLogo
                team={{ name: team.abbrev, logoUrl: "" }}
                size={20}
                className="!mx-0"
              />
              <abbr
                title={team.name.default}
                className="col-span-3 row-start-2 no-underline"
              >
                {team.abbrev}
              </abbr>
              <span
                className="col-start-3 row-start-1 tabular-nums [@container(min-width:6.5rem)]:ml-auto"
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

  function branch(item: Series, right: boolean, belowFinal = false) {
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
        className={`flex min-w-0 flex-1 items-center ${belowFinal ? "flex-col-reverse" : "flex-col"} ${right ? "md:flex-row-reverse" : "md:flex-row"}`}
      >
        {previous.length > 0 && (
          <div
            className={`flex w-full gap-1 border-slate-300 md:grid md:w-auto md:grid-cols-1 md:gap-2 ${belowFinal ? "items-start" : "items-end"} ${right ? "md:border-l md:pl-1" : "md:border-r md:pr-1"}`}
          >
            {previous.map((seed) => branch(seed, right, belowFinal))}
          </div>
        )}
        {previous.length > 0 && (
          <span className="h-3 border-l border-slate-300 md:h-auto md:w-1 md:border-l-0 md:border-t" />
        )}
        <div className="relative w-full max-w-36 md:w-auto">
          {division && NHL_DIVISION_ORDER.some((name) => name === division) && (
            <Image
              src={`/nhl-divisions/${division.toLowerCase()}.png`}
              alt={division}
              width={44}
              height={30}
              className="mx-auto mb-1 md:absolute md:bottom-full md:left-1/2 md:-translate-x-1/2"
            />
          )}
          {card(item)}
        </div>
      </div>
    );
  }

  const final = played.find((item) => item.seriesAbbrev === "SCF");
  const [left, right] = final ? feeders(final) : [];
  const topConference = conference(final?.topSeedTeam);
  const bottomConference = conference(final?.bottomSeedTeam);
  const westFirst =
    (topConference === "Western" && bottomConference !== "Western") ||
    (bottomConference === "Eastern" && topConference !== "Eastern");
  const upperBranch = westFirst ? right : left;
  const lowerBranch = westFirst ? left : right;
  const advanced = new Set(played.flatMap(feeders));
  const roots = played.filter((item) => item !== final && !advanced.has(item));
  return (
    <div
      role="region"
      aria-label="Playoff series results"
      className={`min-w-0 [container-type:inline-size] ${includesQualifiers ? "[--series-width:min(9rem,9.5cqw)]" : "[--series-width:min(9rem,12.5cqw)]"}`}
    >
      <div className="mx-auto grid w-full min-w-0 gap-4 py-3 md:w-fit">
        {roots.length > 0 && (
          <div className="flex flex-col gap-4 md:flex-row">
            {([false, true] as const).map((west) => {
              const matches = roots.filter(
                (item) => (conference(item.topSeedTeam) === "Western") === west,
              );
              return (
                matches.length > 0 && (
                  <div key={String(west)} className="grid flex-1 gap-3">
                    {matches.map((item) => branch(item, west, west))}
                  </div>
                )
              );
            })}
          </div>
        )}
        {final && (
          <div className="flex flex-col items-center gap-3 md:flex-row md:gap-1">
            {upperBranch && (
              <div className="w-full md:w-auto">
                {branch(upperBranch, false)}
              </div>
            )}
            <div className="flex items-center justify-center gap-2 md:flex-col">
              <Image
                src="/awards/gshl-cup-transparent.png"
                alt="Stanley Cup"
                width={80}
                height={104}
                className="h-24 w-auto object-contain"
              />
              {card(final)}
            </div>
            {lowerBranch && (
              <div className="w-full md:w-auto">
                {branch(lowerBranch, true, true)}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
