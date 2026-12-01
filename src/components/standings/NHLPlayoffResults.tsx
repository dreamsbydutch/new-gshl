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
        className={`flex min-w-0 flex-col items-center ${right ? "md:flex-row-reverse" : "md:flex-row"}`}
      >
        {previous.length > 0 && (
          <div
            className={`grid w-full justify-items-center gap-3 border-slate-300 md:w-auto md:grid-cols-1 ${previous.every((seed) => feeders(seed).every((parent) => !parent)) ? "grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))]" : ""} ${right ? "md:border-l md:pl-3" : "md:border-r md:pr-3"}`}
          >
            {previous.map((seed) => branch(seed, right))}
          </div>
        )}
        {previous.length > 0 && (
          <span className="h-3 border-l border-slate-300 md:h-auto md:w-3 md:border-l-0 md:border-t" />
        )}
        <div className="relative">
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
  const topConference = data.standings.find(
    (team) => team.teamAbbrev.default === final?.topSeedTeam?.abbrev,
  )?.conferenceName;
  const bottomConference = data.standings.find(
    (team) => team.teamAbbrev.default === final?.bottomSeedTeam?.abbrev,
  )?.conferenceName;
  const westFirst =
    topConference === "Western" && bottomConference === "Eastern";
  const upperBranch = westFirst ? right : left;
  const lowerBranch = westFirst ? left : right;
  const advanced = new Set(played.flatMap(feeders));
  const roots = played.filter((item) => item !== final && !advanced.has(item));
  return (
    <div
      role="region"
      aria-label="Playoff series results"
      tabIndex={0}
      className="overflow-x-auto"
    >
      <div className="mx-auto grid w-full min-w-0 gap-4 py-3 md:w-max">
        {roots.map((item) => branch(item, false))}
        {final && (
          <div className="flex flex-col items-center gap-3 md:flex-row">
            {upperBranch && (
              <div
                className={`w-full md:w-auto ${westFirst ? "md:order-3" : "md:order-1"}`}
              >
                {branch(upperBranch, westFirst)}
              </div>
            )}
            <div className="flex items-center justify-center gap-2 md:order-2 md:flex-col">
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
              <div
                className={`w-full md:w-auto ${westFirst ? "md:order-1" : "md:order-3"}`}
              >
                {branch(lowerBranch, !westFirst)}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
