import type { ActionCtx } from "../_generated/server";
import type { NhlBioSyncSummary } from "./types/nhlPlayerBioSyncRun";
import {
  parseNhlLandingBio,
  parseNhlRosterPlayers,
  parseStandingsTeamAbbrs,
} from "./nhlPlayerBioSync";
import type {
  NhlApiBioRecord,
  NhlLandingApiResponse,
  NhlRosterApiResponse,
} from "./types/nhlPlayerBioSync";
import { internal } from "../_generated/api";
import { NHL_WEB_API, fetchFeedJson } from "../../src/lib/utils/core/http";

const BATCH_SIZE = 50;

export const MAX_LANDING_FALLBACKS_PER_RUN = 150;

const fetchNhlJson = (path: string) =>
  fetchFeedJson(`${NHL_WEB_API}/${path}`, {
    attempts: 3,
    timeoutMs: 15_000,
    label: "NHL API",
    headers: {
      accept: "application/json",
      "user-agent": "GSHL-NHL-Bio-Sync/1.0",
    },
  });

export async function executeNhlBioSync(
  ctx: ActionCtx,
  options: { apply: boolean; maxFallbackLookups?: number },
): Promise<NhlBioSyncSummary> {
  const nowMs = Date.now();
  const standings = await fetchNhlJson(`standings/now`);
  const teamAbbrs = parseStandingsTeamAbbrs(standings);
  if (teamAbbrs.length < 30) {
    throw new Error(
      `Unexpected NHL standings team count (${teamAbbrs.length}); aborting bio sync`,
    );
  }

  const byNhlApiId = new Map<string, NhlApiBioRecord>();
  // Fetch in modest chunks of 4 to stay polite to api-web.nhle.com.
  for (let i = 0; i < teamAbbrs.length; i += 4) {
    const slice = teamAbbrs.slice(i, i + 4);
    const results = await Promise.all(
      slice.map(async (abbr) => {
        const roster = (await fetchNhlJson(
          `roster/${abbr}/current`,
        )) as NhlRosterApiResponse;
        return parseNhlRosterPlayers(abbr, roster);
      }),
    );
    for (const players of results) {
      for (const player of players) {
        byNhlApiId.set(player.nhlApiId, player);
      }
    }
  }

  const rosterPlayersFetched = byNhlApiId.size;
  const fallbackCandidates = (await ctx.runQuery(
    internal.nhlPlayerBios.listFallbackCandidates,
    {
      rosterNhlApiIds: [...byNhlApiId.keys()],
      limit: options.maxFallbackLookups ?? MAX_LANDING_FALLBACKS_PER_RUN,
    },
  )) as Array<{ nhlApiId: string; latestStatTeam: string | null }>;

  let fallbackBiosFetched = 0;
  for (let i = 0; i < fallbackCandidates.length; i += 4) {
    const slice = fallbackCandidates.slice(i, i + 4);
    const results = await Promise.all(
      slice.map(async (candidate) => {
        try {
          const landing = (await fetchNhlJson(
            `player/${candidate.nhlApiId}/landing`,
          )) as NhlLandingApiResponse;
          return parseNhlLandingBio(landing, candidate.latestStatTeam);
        } catch {
          return null;
        }
      }),
    );
    for (const bio of results) {
      if (bio) {
        byNhlApiId.set(bio.nhlApiId, bio);
        fallbackBiosFetched += 1;
      }
    }
  }

  const records = [...byNhlApiId.values()];
  const totals: NhlBioSyncSummary = {
    apply: options.apply,
    teamsFetched: teamAbbrs.length,
    rosterPlayersFetched,
    fallbackCandidatesChecked: fallbackCandidates.length,
    fallbackBiosFetched,
    matched: 0,
    updated: 0,
    unchanged: 0,
    unmatched: 0,
    ambiguous: 0,
    sampleUpdates: [],
  };

  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    const batchResult = (await ctx.runMutation(
      internal.nhlPlayerBios.applyBioBatch,
      {
        records: records.slice(i, i + BATCH_SIZE),
        nowMs,
        apply: options.apply,
      },
    )) as Omit<
      NhlBioSyncSummary,
      | "apply"
      | "teamsFetched"
      | "rosterPlayersFetched"
      | "fallbackCandidatesChecked"
      | "fallbackBiosFetched"
    >;
    totals.matched += batchResult.matched;
    totals.updated += batchResult.updated;
    totals.unchanged += batchResult.unchanged;
    totals.unmatched += batchResult.unmatched;
    totals.ambiguous += batchResult.ambiguous;
    if (totals.sampleUpdates.length < 25) {
      totals.sampleUpdates.push(
        ...batchResult.sampleUpdates.slice(0, 25 - totals.sampleUpdates.length),
      );
    }
  }

  return totals;
}
