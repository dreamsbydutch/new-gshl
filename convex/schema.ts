import { defineSchema, defineTable, type TableDefinition } from "convex/server";
import { v, type GenericValidator } from "convex/values";
import { nightlyTeamFields } from "./lib/nightlyNhlStatFields";
import {
  nhlSeasonValueMetadata,
  nhlSeasonValueResult,
  nhlStatLineHockeyRating,
} from "./lib/nhlSeasonValueFields";
import {
  nhlContractFields,
  nhlContractSeasonFields,
  nhlContractSource,
} from "./lib/nhlContractFields";
import {
  PLAYER_DAY_SCORES,
  type PlayerDayScore,
} from "./lib/playerDayPerformanceIndex";
import {
  notificationCategory,
  notificationSubject,
} from "./lib/notificationValidators";

type TableShape = Record<string, GenericValidator>;
type IndexSpec = string | readonly string[];
type IndexIdentifier<Name extends string> =
  Name extends `${infer Left}.${infer Right}`
    ? `${Left}_${IndexIdentifier<Right>}`
    : Name;
type JoinIndexFields<Fields extends readonly string[]> =
  Fields extends readonly []
    ? ""
    : Fields extends readonly [infer Field extends string]
      ? Field
      : Fields extends readonly [
            infer Field extends string,
            ...infer Rest extends readonly string[],
          ]
        ? `${Field}_${JoinIndexFields<Rest>}`
        : string;
type IndexName<Spec extends IndexSpec> = Spec extends string
  ? `by_${Spec}`
  : Spec extends readonly string[]
    ? `by_${IndexIdentifier<JoinIndexFields<Spec>>}`
    : never;
type IndexFields<Spec extends IndexSpec> = Spec extends string
  ? [Spec, "_creationTime"]
  : Spec extends readonly string[]
    ? [...Spec, "_creationTime"]
    : never;
type IndexNames<Indexes extends readonly IndexSpec[]> =
  Indexes[number] extends infer Spec extends IndexSpec
    ? IndexName<Spec>
    : never;
type MatchingIndexSpec<
  Spec extends IndexSpec,
  Name extends string,
> = Spec extends IndexSpec
  ? Name extends IndexName<Spec>
    ? Spec
    : never
  : never;
type IndexSpecForName<
  Indexes extends readonly IndexSpec[],
  Name extends string,
> = MatchingIndexSpec<Indexes[number], Name>;
type TableIndexes<Indexes extends readonly IndexSpec[]> = {
  by_legacyId: ["legacyId", "_creationTime"];
} & {
  [Name in IndexNames<Indexes>]: IndexFields<IndexSpecForName<Indexes, Name>>;
};

const id = <TableName extends string>(tableName: TableName) => v.id(tableName);
const nullable = <T extends GenericValidator>(validator: T) =>
  v.union(validator, v.null());
const optional = <T extends GenericValidator>(validator: T) =>
  v.optional(validator);
const optionalNullable = <T extends GenericValidator>(validator: T) =>
  v.optional(nullable(validator));

const legacyId = optional(v.string());
type TableValidator<Fields extends TableShape> = ReturnType<
  typeof v.object<{ legacyId: typeof legacyId } & Fields>
>;
const stringValue = v.string();
const optionalNullableString = optionalNullable(v.string());
const numberValue = v.number();
const optionalNullableNumber = optionalNullable(v.number());
const boolValue = v.boolean();
const optionalNullableBool = optionalNullable(v.boolean());
const stringArray = v.array(v.string());
const optionalNullableStringArray = optionalNullable(stringArray);
const statValue = optional(v.union(v.number(), v.string(), v.null()));
const ratingValue = optional(v.union(v.number(), v.string(), v.null()));
// Timestamp fields accept legacy strings only during the online backfill.
// New writes are normalized to epoch milliseconds at every storage boundary.
const requiredTimestampValue = v.union(v.number(), v.string());
const timestampValue = optionalNullable(requiredTimestampValue);
const dateOnlyValue = timestampValue;
const dateKeyValue = optionalNullableString;

const impactFields = {
  Rating: ratingValue,
  averageRating: optionalNullableNumber,
  ratingVersion: optionalNullableString,
  ratingAppearances: optionalNullableNumber,
} satisfies TableShape;

const playerRatingFields = {
  ...impactFields,
  performanceRating: optionalNullableNumber,
  performanceRatingVersion: optionalNullableString,
} satisfies TableShape;

const statFields = {
  days: statValue,
  GP: statValue,
  MG: statValue,
  IR: statValue,
  IRplus: statValue,
  GS: statValue,
  G: statValue,
  A: statValue,
  P: statValue,
  PM: statValue,
  PIM: statValue,
  PPP: statValue,
  SOG: statValue,
  HIT: statValue,
  BLK: statValue,
  W: statValue,
  GA: statValue,
  GAA: statValue,
  SV: statValue,
  SA: statValue,
  SVP: statValue,
  SO: statValue,
  TOI: statValue,
  ADD: statValue,
  MS: statValue,
  BS: statValue,
  createdAt: timestampValue,
  updatedAt: timestampValue,
} satisfies TableShape;

const skaterGoalieStatFields = {
  GP: statValue,
  G: statValue,
  A: statValue,
  P: statValue,
  PM: statValue,
  PIM: statValue,
  PPP: statValue,
  SOG: statValue,
  HIT: statValue,
  BLK: statValue,
  W: statValue,
  GA: statValue,
  GAA: statValue,
  SV: statValue,
  SA: statValue,
  SVP: statValue,
  SO: statValue,
  QS: statValue,
  RBS: statValue,
  TOI: statValue,
} satisfies TableShape;

function table<
  Fields extends TableShape,
  const Indexes extends readonly IndexSpec[] = readonly [],
>(
  fields: Fields,
  indexes: Indexes = [] as unknown as Indexes,
): TableDefinition<TableValidator<Fields>, TableIndexes<Indexes>> {
  const documentFields: { legacyId: typeof legacyId } & Fields = {
    legacyId,
    ...fields,
  };
  let definition = defineTable(documentFields).index("by_legacyId", [
    "legacyId",
  ]);

  for (const index of indexes) {
    const fields = typeof index === "string" ? [index] : [...index];
    definition = definition.index(
      `by_${fields.join("_").replaceAll(".", "_")}` as never,
      fields as never,
    );
  }

  return definition as unknown as TableDefinition<
    TableValidator<Fields>,
    TableIndexes<Indexes>
  >;
}

const optionalPerformanceScore = v.optional(v.number());
const performanceScoreFields = Object.fromEntries(
  PLAYER_DAY_SCORES.map((stat) => [stat, optionalPerformanceScore]),
) as Record<PlayerDayScore, typeof optionalPerformanceScore>;

const internationalSide = v.object({
  team: v.string(),
  score: v.number(),
  result: v.union(v.literal("W"), v.literal("L"), v.literal("T")),
  points: v.number(),
});

export default defineSchema({
  intlPlayerAppearances: defineTable({
    gshlPlayerId: v.optional(v.id("players")),
    intlPlayerId: v.string(),
    nhlApiId: v.optional(v.string()),
    competition: v.union(
      v.literal("best-on-best"),
      v.literal("world-juniors"),
      v.literal("world-championship"),
      v.literal("u18"),
    ),
    year: v.number(),
    team: v.string(),
    position: v.union(v.string(), v.null()),
    sourceName: v.string(),
    rosterSource: v.string(),
    status: v.union(
      v.literal("played"),
      v.literal("rostered"),
      v.literal("didNotPlay"),
    ),
    gamesPlayed: v.optional(v.number()),
    minimumGamesPlayed: v.optional(v.number()),
    conflictingGamesPlayed: v.optional(v.boolean()),
    gpDisputed: v.optional(v.boolean()),
    statsSource: v.optional(v.string()),
    nhlStats: v.optional(v.record(v.string(), v.number())),
    nhlSource: v.optional(v.string()),
    birthDate: v.optional(v.string()),
    birthSource: v.optional(v.string()),
    matchMethod: v.optional(v.string()),
  }).index("by_gshlPlayerId", ["gshlPlayerId"]),
  intlPlayerNationalities: defineTable({
    playerId: v.id("players"),
    nhlApiId: v.optional(v.string()),
    hockeyNationality: v.string(),
    alternateNationality: v.optional(v.string()),
    event: v.string(),
    year: v.number(),
    source: v.string(),
  }).index("by_playerId", ["playerId"]),
  intlEditions: defineTable({
    competition: v.union(
      v.literal("u18"),
      v.literal("world-championship"),
      v.literal("olympics"),
    ),
    year: v.number(),
    sourceUrl: v.string(),
    podium: v.array(v.string()),
    games: v.array(
      v.object({
        phase: v.string(),
        teamA: internationalSide,
        teamB: internationalSide,
        ot: v.union(
          v.null(),
          v.literal("OT"),
          v.literal("2OT"),
          v.literal("SO"),
        ),
      }),
    ),
  }).index("by_competition_year", ["competition", "year"]),
  intlGames: defineTable({
    competition: v.union(v.literal("best-on-best"), v.literal("world-juniors")),
    year: v.number(),
    sourceRow: v.number(),
    phase: v.string(),
    teamA: internationalSide,
    teamB: internationalSide,
    ot: v.union(v.null(), v.literal("OT"), v.literal("2OT"), v.literal("SO")),
    note: v.optional(v.string()),
    carryovers: v.optional(
      v.array(v.object({ sourceRow: v.number(), phase: v.string() })),
    ),
    seriesDeciders: v.optional(
      v.array(v.object({ sourceRow: v.number(), reason: v.string() })),
    ),
  }).index("by_competition_year", ["competition", "year", "sourceRow"]),
  transactionLookups: defineTable({
    seasonId: v.id("seasons"),
    bucket: v.number(),
    latest: v.id("yahooTransactions"),
    players: v.array(
      v.object({
        playerId: v.id("players"),
        ids: v.array(v.id("yahooTransactions")),
      }),
    ),
  }).index("by_season_bucket", ["seasonId", "bucket"]),
  activityDays: defineTable({
    seasonId: v.id("seasons"),
    date: v.string(),
    rows: v.array(
      v.object({
        id: v.id("playerDayStatLines"),
        playerId: v.id("players"),
        gshlTeamId: v.id("teams"),
        add: v.boolean(),
      }),
    ),
  }).index("by_season_date", ["seasonId", "date"]),
  // Finished roster days per team as inclusive [first, last] date runs.
  rosterTenures: defineTable({
    seasonId: v.id("seasons"),
    teamId: v.id("teams"),
    players: v.array(
      v.object({
        playerId: v.id("players"),
        runs: v.array(v.array(v.string())),
      }),
    ),
  }).index("by_seasonId_teamId", ["seasonId", "teamId"]),
  // Runs are valid through this date. A corrected roster day moves it back.
  rosterTenureProgress: defineTable({
    seasonId: v.id("seasons"),
    through: v.string(),
  }).index("by_seasonId", ["seasonId"]),
  // Overall and season grades without the full NHL stat lines.
  nhlSeasonRatings: defineTable({
    seasonId: v.id("seasons"),
    rows: v.array(
      v.object({
        playerId: v.string(),
        posGroup: v.string(),
        nhlTeam: optionalNullableStringArray,
        GP: v.union(v.number(), v.null()),
        seasonRating: v.union(v.number(), v.null()),
        overallRating: v.union(v.number(), v.null()),
      }),
    ),
  }).index("by_seasonId", ["seasonId"]),
  lineupTotals: defineTable({
    seasonId: v.id("seasons"),
    through: v.string(),
    teams: v.array(
      v.object({
        gshlTeamId: v.id("teams"),
        GP: v.number(),
        GS: v.number(),
        MS: v.number(),
        BS: v.number(),
      }),
    ),
  }).index("by_season", ["seasonId"]),
  nhlPeerRanks: defineTable({
    seasonId: v.id("seasons"),
    position: v.string(),
    fields: v.array(
      v.object({ field: v.string(), values: v.array(v.number()) }),
    ),
  }).index("by_season_position", ["seasonId", "position"]),
  // RotoWire's feed holds only its latest five items, so keep them as they land.
  playerNews: defineTable({
    sourceId: v.string(),
    nameKey: v.string(),
    headline: v.string(),
    url: v.string(),
    publishedAt: v.number(),
  })
    .index("by_sourceId", ["sourceId"])
    .index("by_nameKey_publishedAt", ["nameKey", "publishedAt"])
    .index("by_publishedAt", ["publishedAt"]),
  // Preserve the existing production owner ladder checkpoints and history.
  ownerLadderCheckpoints: defineTable(
    v.object({
      seasonId: v.id("seasons"),
      state: v.array(
        v.object({
          achievementBonus: v.number(),
          brophyAwards: v.number(),
          coachAwards: v.number(),
          conference: v.object({
            losses: v.number(),
            ties: v.number(),
            wins: v.number(),
          }),
          cups: v.number(),
          elo: v.number(),
          finalsAppearances: v.number(),
          gmAwards: v.number(),
          lastDelta: v.number(),
          otherAwards: v.number(),
          overall: v.object({
            losses: v.number(),
            ties: v.number(),
            wins: v.number(),
          }),
          ownerId: v.string(),
          playoffAppearances: v.number(),
          playoffs: v.object({
            losses: v.number(),
            ties: v.number(),
            wins: v.number(),
          }),
          powerWeeksRanked: v.number(),
          primaryTeam: v.union(
            v.object({
              logoUrl: v.union(v.string(), v.null()),
              name: v.union(v.string(), v.null()),
            }),
            v.null(),
          ),
          seasonsPlayed: v.number(),
          seedRating: v.number(),
          totalAwards: v.number(),
          weeksAtNumberOne: v.number(),
          weeksInBottomThree: v.number(),
          weeksInLastPlace: v.number(),
          weeksInTopThree: v.number(),
        }),
      ),
      version: v.number(),
    }),
  ).index("by_seasonId", ["seasonId"]),
  ownerLadderControl: defineTable(
    v.object({
      dirtyYear: v.optional(v.number()),
      lastWeeklyInput: v.optional(v.string()),
      revision: v.number(),
      through: v.string(),
      version: v.number(),
    }),
  ),
  ownerLadderHistory: defineTable(
    v.object({
      asOf: v.string(),
      facts: v.array(
        v.object({
          cups: v.number(),
          gamesPlayed: v.number(),
          gmName: v.string(),
          overallLosses: v.number(),
          overallWins: v.number(),
          ownerId: v.string(),
          playoffAppearances: v.number(),
          rank: v.number(),
          rankChange: v.number(),
          rating: v.number(),
          teamName: v.optional(v.string()),
        }),
      ),
      nextDate: v.optional(v.string()),
      seasonId: v.id("seasons"),
      version: v.number(),
    }),
  ).index("by_seasonId_asOf", ["seasonId", "asOf"]),

  // RotoWire's feed holds only its latest five items, so keep them as they land.
  playerNews: defineTable({
    sourceId: v.string(),
    nameKey: v.string(),
    headline: v.string(),
    url: v.string(),
    publishedAt: v.number(),
  })
    .index("by_sourceId", ["sourceId"])
    .index("by_nameKey_publishedAt", ["nameKey", "publishedAt"])
    .index("by_publishedAt", ["publishedAt"]),
  powerSnapshots: defineTable({
    seasonId: v.id("seasons"),
    rankings: v.array(
      v.object({
        weekId: v.id("weeks"),
        gshlTeamId: v.id("teams"),
        formRating: optionalNullableNumber,
        talentRating: optionalNullableNumber,
        powerTalentModel: optionalNullableString,
        powerTalentDetails: optionalNullable(
          v.object({
            rosterSize: v.number(),
            unprovenPlayers: v.number(),
            unavailablePlayers: v.number(),
            snapshotDate: v.string(),
            reference: v.string(),
          }),
        ),
        powerRating: v.union(v.number(), v.null()),
        powerRk: v.number(),
      }),
    ),
  }).index("by_seasonId", ["seasonId"]),
  preseasonSnapshots: defineTable({
    seasonId: v.id("seasons"),
    day: v.string(),
    rankings: v.array(
      v.object({
        teamId: v.string(),
        rank: v.number(),
        rating: v.number(),
        projectedWeeklyStats: v.record(v.string(), v.number()),
        rosterSize: v.number(),
        goalieQualification: v.number(),
      }),
    ),
  }).index("by_seasonId", ["seasonId"]),
  powerObservations: defineTable({
    seasonId: v.id("seasons"),
    weekId: v.id("weeks"),
    gshlTeamId: v.id("teams"),
    grades: v.record(
      v.string(),
      v.array(v.object({ date: v.string(), grade: v.number() })),
    ),
  }).index("by_seasonId_weekId_gshlTeamId", [
    "seasonId",
    "weekId",
    "gshlTeamId",
  ]),
  rankingSnapshots: defineTable({
    key: v.string(),
    publishedAt: v.number(),
    payload: v.union(
      v.array(
        v.object({
          playerId: v.string(),
          overallRating: v.number(),
          overallRk: v.number(),
        }),
      ),
      v.object({ rankings: v.array(v.any()) }),
    ),
  }).index("by_key", ["key"]),
  yahooTransactions: defineTable({
    transactionId: v.string(),
    seasonId: v.id("seasons"),
    season: v.string(),
    kind: v.union(v.literal("add"), v.literal("drop"), v.literal("trade")),
    date: v.string(),
    timeShown: v.string(),
    description: v.string(),
    yahooLeagueId: v.string(),
    sourcePage: v.string(),
    sourceRow: v.number(),
    assets: v.array(
      v.object({
        label: v.string(),
        teamName: v.string(),
        yahooTeamId: v.string(),
        teamId: v.id("teams"),
        yahooPlayerId: v.optional(v.string()),
        playerId: v.optional(v.id("players")),
        details: v.optional(v.string()),
      }),
    ),
    waiver: v.optional(
      v.object({
        winningPriority: v.string(),
        sourcePage: v.string(),
        sourceRow: v.number(),
        claims: v.array(
          v.object({
            teamName: v.string(),
            yahooTeamId: v.string(),
            teamId: v.id("teams"),
            detail: v.string(),
          }),
        ),
      }),
    ),
  })
    .index("by_seasonId", ["seasonId"])
    .index("by_transactionId", ["transactionId"])
    .index("by_seasonId_date", ["seasonId", "date"])
    .index("by_seasonId_kind_date", ["seasonId", "kind", "date"])
    .searchIndex("search_description", {
      searchField: "description",
      filterFields: ["seasonId", "kind"],
    }),
  playerDayPerformanceIndex: table(
    {
      sourceId: v.string(),
      source: v.union(
        v.literal("playerDayStatLines"),
        v.literal("playerDayHighlights"),
      ),
      seasonId: v.id("seasons"),
      position: v.union(v.literal("skater"), v.literal("goalie")),
      date: v.union(v.string(), v.null()),
      scores: v.object(performanceScoreFields),
    },
    [
      "sourceId",
      ["source", "seasonId", "date"],
      ...PLAYER_DAY_SCORES.map(
        (stat) =>
          [
            "source",
            "seasonId",
            "position",
            `scores.${stat}`,
            "sourceId",
          ] as const,
      ),
    ],
  ),
  playerDayPerformanceCoverage: defineTable({
    source: v.union(
      v.literal("playerDayStatLines"),
      v.literal("playerDayHighlights"),
    ),
    seasonId: v.id("seasons"),
    cursor: v.union(v.string(), v.null()),
    ready: v.boolean(),
    indexedRows: v.number(),
    // A rebuild rescans the source, then removes orphaned index rows.
    prune: v.optional(v.union(v.literal("pending"), v.literal("active"))),
  }).index("by_source_season", ["source", "seasonId"]),
  // Compact copy of one season's stat table, one JSON column per field.
  // Built on demand by leaderboards and retired when a source row changes.
  performanceSnapshots: defineTable({
    sourceRevision: v.optional(v.number()),
    seasonId: v.id("seasons"),
    table: v.string(),
    status: v.union(
      v.literal("idle"),
      v.literal("building"),
      v.literal("ready"),
    ),
    build: v.number(),
    version: v.string(),
    rows: v.number(),
  }).index("by_seasonId_table", ["seasonId", "table"]),
  performanceSnapshotColumns: defineTable({
    snapshotId: v.id("performanceSnapshots"),
    name: v.string(),
    values: v.string(),
  }).index("by_snapshotId_name", ["snapshotId", "name"]),
  ownerLedgerEntries: defineTable({
    ownerId: v.id("owners"),
    kind: v.union(
      v.literal("opening"),
      v.literal("charge"),
      v.literal("payment"),
      v.literal("credit"),
      v.literal("refund"),
    ),
    amountCents: v.number(),
    effectiveAt: v.number(),
    description: v.string(),
    reference: v.optional(v.string()),
    requestId: v.optional(v.string()),
    seasonId: v.optional(v.id("seasons")),
    teamId: v.optional(v.id("teams")),
    createdAt: v.number(),
    createdBy: v.id("authUsers"),
    voidedAt: v.optional(v.number()),
    voidReason: v.optional(v.string()),
    voidedBy: v.optional(v.id("authUsers")),
  })
    .index("by_ownerId", ["ownerId"])
    .index("by_requestId", ["requestId"])
    .index("by_seasonId_teamId", ["seasonId", "teamId"]),
  notificationPreferences: defineTable({
    userId: v.id("authUsers"),
    category: notificationCategory,
    inbox: v.boolean(),
    push: v.boolean(),
    updatedAt: v.number(),
  }).index("by_user_category", ["userId", "category"]),
  pushSubscriptions: defineTable({
    userId: v.id("authUsers"),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    label: v.string(),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_endpoint", ["endpoint"]),
  notificationEvents: defineTable({
    subject: v.optional(notificationSubject),
    key: v.string(),
    category: notificationCategory,
    title: v.string(),
    body: v.string(),
    href: v.string(),
    createdAt: v.number(),
    expiresAt: v.number(),
    ownerId: v.optional(v.id("owners")),
    excludeOwnerId: v.optional(v.id("owners")),
    pickId: v.optional(v.id("draftPicks")),
    clockStartedAt: v.optional(v.number()),
    seasonId: v.optional(v.id("seasons")),
    editionId: v.optional(v.id("weeklyEditions")),
  }).index("by_key", ["key"]),
  notifications: defineTable({
    userId: v.id("authUsers"),
    eventId: v.id("notificationEvents"),
    category: notificationCategory,
    title: v.string(),
    body: v.string(),
    href: v.string(),
    inbox: v.boolean(),
    read: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_user_inbox", ["userId", "inbox"])
    .index("by_user_inbox_read", ["userId", "inbox", "read"])
    .index("by_user_event", ["userId", "eventId"]),
  // OAuth material is encrypted before storage and has no browser API.
  yahooConnections: defineTable({
    key: v.literal("league"),
    encryptedTokens: v.optional(v.string()),
    connectedAt: v.optional(v.number()),
    updatedAt: v.number(),
    ticketHash: v.optional(v.string()),
    stateHash: v.optional(v.string()),
    browserHash: v.optional(v.string()),
    pendingUntil: v.optional(v.number()),
    generation: v.number(),
    lease: v.optional(v.string()),
    leaseUntil: v.optional(v.number()),
  }).index("by_key", ["key"]),

  authUsers: defineTable({
    googleSubject: v.string(),
    email: v.string(),
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    role: v.union(
      v.literal("viewer"),
      v.literal("owner"),
      v.literal("commissioner"),
    ),
    ownerId: v.optional(id("owners")),
    status: v.union(v.literal("active"), v.literal("disabled")),
    createdAt: requiredTimestampValue,
    updatedAt: requiredTimestampValue,
    lastLoginAt: requiredTimestampValue,
  })
    .index("by_googleSubject", ["googleSubject"])
    .index("by_email", ["email"])
    .index("by_status", ["status"])
    .index("by_ownerId", ["ownerId"]),

  seasons: table({
    nhlOnly: v.optional(v.boolean()),
    year: stringValue,
    name: stringValue,
    categories: stringArray,
    rosterSpots: stringArray,
    startDate: dateOnlyValue,
    endDate: dateOnlyValue,
    isActive: boolValue,
    usesLegacyTies: boolValue,
    // NHL games through the GSHL regular-season cutoff, in the full season,
    // and the club count. Scales regular-season grades.
    nhlSchedule: v.optional(
      v.object({
        cutoffGames: v.number(),
        totalGames: v.number(),
        clubs: v.number(),
      }),
    ),
    signingEndDate: dateOnlyValue,
    draftStartAt: timestampValue,
    draftWatch: v.optional(
      v.object({
        start: v.number(),
        status: v.union(
          v.literal("waiting"),
          v.literal("armed"),
          v.literal("complete"),
        ),
      }),
    ),
    createdAt: timestampValue,
    updatedAt: timestampValue,
  }).index("by_draftStartAt", ["draftStartAt"]),

  conferences: table({
    name: stringValue,
    logoUrl: optionalNullableString,
    abbr: stringValue,
    leadReporter: optionalNullableString,
    createdAt: timestampValue,
    updatedAt: timestampValue,
  }),

  owners: table({
    firstName: stringValue,
    lastName: stringValue,
    nickName: optionalNullableString,
    email: optionalNullableString,
    owing: numberValue,
    gmLadderRating: optionalNullableNumber,
    isActive: boolValue,
    createdAt: timestampValue,
    updatedAt: timestampValue,
  }),

  franchises: table(
    {
      arenaName: optionalNullableString,
      ownerId: id("owners"),
      name: stringValue,
      abbr: stringValue,
      logoUrl: optionalNullableString,
      confId: id("conferences"),
      beatWriter: optionalNullableString,
      isActive: boolValue,
      createdAt: timestampValue,
      updatedAt: timestampValue,
    },
    ["ownerId", "confId"],
  ),

  teams: table(
    {
      seasonId: id("seasons"),
      franchiseId: id("franchises"),
      yahooId: optionalNullableString,
      draftAuto: v.optional(v.boolean()),
      draftTimeoutStreak: v.optional(v.number()),
      confId: id("conferences"),
      createdAt: timestampValue,
      updatedAt: timestampValue,
    },
    ["seasonId", "franchiseId", "confId", ["seasonId", "franchiseId"]],
  ),

  players: table(
    {
      yahooId: optionalNullableString,
      firstName: stringValue,
      lastName: stringValue,
      fullName: stringValue,
      nhlPos: optionalNullableStringArray,
      posGroup: stringValue,
      nhlTeam: optionalNullableStringArray,
      isActive: boolValue,
      isSignable: boolValue,
      isResignable: v.union(v.boolean(), v.string(), v.null()),
      preDraftRk: statValue,
      yahooDraftRk: statValue,
      otherDraftRk: statValue,
      dailyFaceoffRk: statValue,
      nhlRk: statValue,
      seasonRk: statValue,
      seasonRating: statValue,
      overallRk: statValue,
      overallRating: statValue,
      salary: statValue,
      age: statValue,
      birthday: dateOnlyValue,
      country: optionalNullableString,
      handedness: optionalNullableString,
      jerseyNum: optional(v.union(v.number(), v.string(), v.null())),
      weight: optional(v.union(v.number(), v.string(), v.null())),
      height: optionalNullableString,
      lineupPos: optionalNullableString,
      ownerId: optionalNullable(id("owners")),
      // Current season team assignment. ownerId remains the stable owner link
      // used by roster views that span season-specific team rows.
      gshlTeamId: optionalNullable(id("teams")),
      nhlContractStatus: optionalNullableString,
      nhlContractLength: optionalNullableString,
      nhlSalary: statValue,
      nhlCapHit: statValue,
      nhlClauses: optionalNullableString,
      nhlStartYear: optionalNullableString,
      nhlSigningDate: dateOnlyValue,
      nhlSigningAgent: optionalNullableString,
      nhlSigningGm: optionalNullableString,
      nhlSigningStatus: optionalNullableString,
      nhlExpiryYear: optionalNullableString,
      nhlExpiryStatus: optionalNullableString,
      createdAt: timestampValue,
      updatedAt: timestampValue,
      nhlApiId: optionalNullableString,
    },
    [
      "ownerId",
      "gshlTeamId",
      "isActive",
      "nhlApiId",
      "birthday",
      "fullName",
      ["isActive", "ownerId"],
      ["isActive", "overallRk"],
      ["isActive", "overallRating"],
      ["isActive", "isSignable", "isResignable"],
    ],
  ),

  playerNhlSalaries: table(
    {
      playerId: id("players"),
      nhlApiId: optionalNullableString,
      season: stringValue,
      seasonStartYear: numberValue,
      salary: numberValue,
      capHit: optionalNullableNumber,
      salaryCap: optionalNullableNumber,
      normalizedSalary: optionalNullableNumber,
      source: stringValue,
      sourceRef: optionalNullableString,
      createdAt: timestampValue,
      updatedAt: timestampValue,
    },
    [
      "playerId",
      "nhlApiId",
      "seasonStartYear",
      ["playerId", "seasonStartYear"],
      ["seasonStartYear", "normalizedSalary"],
    ],
  ),

  nhlContracts: table(
    {
      ...nhlContractFields,
      source: nhlContractSource,
      sourceRef: v.string(),
      historicalContractId: v.optional(v.string()),
      observationSeasonStartYear: v.number(),
      firstObservedAt: v.number(),
      lastObservedAt: v.number(),
      updatedAt: v.number(),
    },
    ["playerId", ["playerId", "startSeasonStartYear", "signingDate"]],
  ),

  nhlSalaryCaps: defineTable({
    seasonStartYear: v.number(),
    salaryCap: v.number(),
    updatedAt: v.number(),
  }).index("by_seasonStartYear", ["seasonStartYear"]),

  nhlContractSeasons: table(
    {
      contractId: id("nhlContracts"),
      playerId: id("players"),
      ...nhlContractSeasonFields,
      source: nhlContractSource,
      sourceRef: v.string(),
      historicalValues: v.optional(v.record(v.string(), v.string())),
      firstObservedAt: v.number(),
      lastObservedAt: v.number(),
      updatedAt: v.number(),
    },
    ["playerId", "seasonStartYear", ["contractId", "seasonStartYear"]],
  ),

  contracts: table(
    {
      playerId: id("players"),
      ownerId: id("owners"),
      seasonId: id("seasons"),
      contractType: stringValue,
      contractLength: statValue,
      contractSalary: statValue,
      signingDate: dateOnlyValue,
      startDate: dateOnlyValue,
      signingStatus: optionalNullableString,
      expiryStatus: optionalNullableString,
      expiryDate: dateOnlyValue,
      capHit: optional(v.union(v.number(), v.string(), v.null())),
      capHitEndDate: dateOnlyValue,
      createdAt: timestampValue,
      updatedAt: timestampValue,
    },
    [
      "playerId",
      "ownerId",
      "seasonId",
      "signingDate",
      "expiryDate",
      "capHitEndDate",
      ["seasonId", "signingDate"],
    ],
  ),

  trades: defineTable({
    seasonId: v.id("seasons"),
    effectiveDate: v.string(),
    requestId: v.string(),
    fingerprint: v.string(),
    teamAId: v.id("teams"),
    teamBId: v.id("teams"),
    teamAName: v.string(),
    teamBName: v.string(),
    teamALogoUrl: v.union(v.string(), v.null()),
    teamBLogoUrl: v.union(v.string(), v.null()),
    players: v.array(
      v.object({
        playerId: v.id("players"),
        playerName: v.string(),
        fromTeamId: v.id("teams"),
        toTeamId: v.id("teams"),
        contractIds: v.array(v.id("contracts")),
      }),
    ),
    picks: v.array(
      v.object({
        pickId: v.id("draftPicks"),
        label: v.string(),
        fromTeamId: v.id("teams"),
        toTeamId: v.id("teams"),
      }),
    ),
    contractTransfers: v.array(
      v.object({
        contractId: v.id("contracts"),
        fromOwnerId: v.id("owners"),
        toOwnerId: v.id("owners"),
        before: v.string(),
      }),
    ),
    pickChanges: v.array(
      v.object({
        pickId: v.id("draftPicks"),
        before: v.string(),
        after: v.string(),
      }),
    ),
    notes: v.string(),
    createdBy: v.id("authUsers"),
    createdAt: v.number(),
  })
    .index("by_seasonId_effectiveDate", ["seasonId", "effectiveDate"])
    .index("by_requestId", ["requestId"]),

  tradeBlockEntries: defineTable({
    ownerId: v.id("owners"),
    playerId: v.optional(v.id("players")),
    pickId: v.optional(v.id("draftPicks")),
    note: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_ownerId", ["ownerId"])
    .index("by_playerId", ["playerId"])
    .index("by_pickId", ["pickId"])
    .index("by_ownerId_playerId", ["ownerId", "playerId"]),

  tradeProposals: defineTable({
    seasonId: v.id("seasons"),
    proposerOwnerId: v.id("owners"),
    recipientOwnerId: v.id("owners"),
    proposerTeamId: v.id("teams"),
    recipientTeamId: v.id("teams"),
    proposerTeamName: v.string(),
    recipientTeamName: v.string(),
    proposerTeamLogoUrl: v.union(v.string(), v.null()),
    recipientTeamLogoUrl: v.union(v.string(), v.null()),
    proposerPlayerIds: v.array(v.id("players")),
    recipientPlayerIds: v.array(v.id("players")),
    proposerPickIds: v.array(v.id("draftPicks")),
    recipientPickIds: v.array(v.id("draftPicks")),
    proposerAssetsSummary: v.array(v.string()),
    recipientAssetsSummary: v.array(v.string()),
    note: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("accepted"),
      v.literal("declined"),
      v.literal("cancelled"),
      v.literal("expired"),
    ),
    tradeId: v.optional(v.id("trades")),
    responseNote: v.optional(v.string()),
    createdBy: v.id("authUsers"),
    respondedBy: v.optional(v.id("authUsers")),
    createdAt: v.number(),
    updatedAt: v.number(),
    expiresAt: v.number(),
  })
    .index("by_proposerOwnerId_status_updatedAt", [
      "proposerOwnerId",
      "status",
      "updatedAt",
    ])
    .index("by_recipientOwnerId_status_updatedAt", [
      "recipientOwnerId",
      "status",
      "updatedAt",
    ])
    .index("by_seasonId_status_expiresAt", ["seasonId", "status", "expiresAt"]),

  ufaOfferGroups: defineTable({
    playerId: v.id("players"),
    seasonId: v.id("seasons"),
    deadlineAt: v.number(),
    status: v.union(
      v.literal("open"),
      v.literal("resolving"),
      v.literal("resolved"),
      v.literal("failed"),
    ),
    winningOfferId: v.optional(v.id("ufaOffers")),
    finalOdds: v.optional(v.string()),
    randomRoll: v.optional(v.number()),
    failureReason: v.optional(v.string()),
    createdAt: v.number(),
    resolvedAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_player_season", ["playerId", "seasonId"])
    .index("by_status_deadline", ["status", "deadlineAt"]),

  ufaOffers: defineTable({
    groupId: v.id("ufaOfferGroups"),
    playerId: v.id("players"),
    seasonId: v.id("seasons"),
    ownerId: v.id("owners"),
    franchiseId: v.id("franchises"),
    teamId: v.id("teams"),
    contractLength: v.number(),
    salary: v.number(),
    status: v.union(v.literal("pending"), v.literal("won"), v.literal("lost")),
    factorSnapshot: v.optional(v.string()),
    submittedAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_group", ["groupId"])
    .index("by_group_franchise", ["groupId", "franchiseId"])
    .index("by_owner_status", ["ownerId", "status"]),

  weeks: table(
    {
      seasonId: id("seasons"),
      weekNum: v.union(v.number(), v.string()),
      weekType: stringValue,
      gameDays: v.union(v.number(), v.string()),
      startDate: dateOnlyValue,
      endDate: dateOnlyValue,
      isActive: boolValue,
      isPlayoffs: boolValue,
      weeklyRefreshCompletedAt: v.optional(v.number()),
      weeklyProvisionalCompletedAt: v.optional(v.number()),
      createdAt: timestampValue,
      updatedAt: timestampValue,
    },
    [
      "seasonId",
      "startDate",
      ["seasonId", "weekNum"],
      ["seasonId", "startDate"],
    ],
  ),

  matchups: table(
    {
      seasonId: id("seasons"),
      weekId: id("weeks"),
      homeTeamId: id("teams"),
      awayTeamId: id("teams"),
      gameType: stringValue,
      homeRank: optionalNullableNumber,
      awayRank: optionalNullableNumber,
      homeScore: optionalNullableNumber,
      awayScore: optionalNullableNumber,
      homeWin: optionalNullableBool,
      awayWin: optionalNullableBool,
      tie: optionalNullableBool,
      isComplete: optionalNullableBool,
      previewRating: optionalNullableNumber,
      performanceRating: optionalNullableNumber,
      createdAt: timestampValue,
      updatedAt: timestampValue,
    },
    [
      "seasonId",
      "weekId",
      "homeTeamId",
      "awayTeamId",
      ["seasonId", "weekId"],
      ["seasonId", "homeTeamId"],
      ["seasonId", "awayTeamId"],
    ],
  ),

  matchupPreviews: defineTable({
    format: v.optional(v.literal("conversation")),
    matchupId: v.id("matchups"),
    teamId: v.id("teams"),
    startsAt: v.number(),
    expiresAt: v.optional(v.number()),
    status: v.union(
      v.literal("generating"),
      v.literal("published"),
      v.literal("failed"),
    ),
    attemptAt: v.number(),
    writer: v.optional(v.string()),
    headline: v.optional(v.string()),
    paragraphs: v.optional(v.array(v.string())),
    evidence: v.optional(
      v.array(v.object({ id: v.string(), text: v.string() })),
    ),
    publishedAt: v.optional(v.number()),
    failure: v.optional(v.string()),
  })
    .index("by_matchupId_teamId", ["matchupId", "teamId"])
    .index("by_startsAt", ["startsAt"])
    .index("by_expiresAt", ["expiresAt"]),

  events: table(
    {
      seasonId: id("seasons"),
      name: stringValue,
      description: optionalNullableString,
      date: dateOnlyValue,
      type: stringValue,
      createdAt: timestampValue,
      updatedAt: timestampValue,
    },
    ["seasonId", "date"],
  ),

  awards: table(
    {
      seasonId: id("seasons"),
      winnerId: id("players"),
      nomineeIds: optionalNullable(v.array(id("players"))),
      award: stringValue,
      createdAt: timestampValue,
      updatedAt: timestampValue,
    },
    ["seasonId", "winnerId"],
  ),

  playerAwards: table(
    {
      seasonId: id("seasons"),
      playerId: id("players"),
      nomineeIds: optionalNullable(v.array(id("players"))),
      award: stringValue,
      createdAt: timestampValue,
      updatedAt: timestampValue,
    },
    ["seasonId", "playerId"],
  ),

  teamAwards: table(
    {
      seasonId: id("seasons"),
      // ownerId is canonical. teamId remains temporarily optional so existing
      // rows can be migrated without blocking the schema deployment.
      ownerId: optional(id("owners")),
      teamId: optional(id("teams")),
      nomineeIds: optionalNullable(v.array(v.union(id("owners"), id("teams")))),
      award: stringValue,
      createdAt: timestampValue,
      updatedAt: timestampValue,
    },
    [
      "seasonId",
      "ownerId",
      "teamId",
      ["seasonId", "ownerId"],
      ["seasonId", "award"],
    ],
  ),

  draftPicks: table(
    {
      seasonId: id("seasons"),
      gshlTeamId: optionalNullable(id("teams")),
      originalTeamId: optionalNullable(id("teams")),
      round: v.union(v.number(), v.string()),
      pick: statValue,
      playerId: optionalNullable(id("players")),
      onClockStartedAt: timestampValue,
      onClockExpiresAt: timestampValue,
      onClockEndedAt: timestampValue,
      isTraded: boolValue,
      isSigning: boolValue,
      createdAt: timestampValue,
      updatedAt: timestampValue,
    },
    ["seasonId", "gshlTeamId", "playerId", ["seasonId", "round", "pick"]],
  ),

  draftPickCorrections: defineTable({
    seasonId: v.id("seasons"),
    pickId: v.id("draftPicks"),
    userId: v.id("authUsers"),
    reason: v.string(),
    before: v.string(),
    after: v.string(),
    createdAt: v.number(),
  }).index("by_pickId", ["pickId"]),

  nhlTeams: table(
    {
      name: stringValue,
      abbr: stringValue,
      logoUrl: stringValue,
      createdAt: timestampValue,
      updatedAt: timestampValue,
    },
    ["abbr"],
  ),

  nhlTeamSeasonStatLines: table(
    {
      seasonId: id("seasons"),
      nhlTeamId: id("nhlTeams"),
      ...nightlyTeamFields,
      sourceFetchedAt: v.number(),
      sourceSha256: v.string(),
    },
    ["seasonId", ["seasonId", "nhlTeamId"]],
  ),

  playerDayStatLines: table(
    {
      seasonId: id("seasons"),
      gshlTeamId: id("teams"),
      playerId: id("players"),
      weekId: id("weeks"),
      date: dateKeyValue,
      nhlPos: optionalNullableStringArray,
      posGroup: stringValue,
      nhlTeam: optionalNullableStringArray,
      dailyPos: optionalNullableString,
      bestPos: optionalNullableString,
      fullPos: optionalNullableString,
      lineupAccountingFinalized: v.optional(v.boolean()),
      opp: optionalNullableString,
      score: optionalNullableString,
      ...statFields,
      ...playerRatingFields,
    },
    [
      "seasonId",
      "gshlTeamId",
      "playerId",
      "weekId",
      "date",
      ["seasonId", "date"],
      ["seasonId", "gshlTeamId", "date"],
      ["seasonId", "weekId", "gshlTeamId"],
      ["seasonId", "playerId", "date"],
      ["seasonId", "gshlTeamId", "playerId", "weekId", "date"],
    ],
  ),

  playerDayHighlights: table(
    {
      seasonId: id("seasons"),
      gshlTeamId: id("teams"),
      playerId: id("players"),
      weekId: id("weeks"),
      date: dateKeyValue,
      nhlPos: optionalNullableStringArray,
      posGroup: stringValue,
      nhlTeam: optionalNullableStringArray,
      dailyPos: optionalNullableString,
      bestPos: optionalNullableString,
      fullPos: optionalNullableString,
      opp: optionalNullableString,
      score: optionalNullableString,
      ...statFields,
      ...playerRatingFields,
      sourcePlayerDayId: stringValue,
      sourceKey: stringValue,
      ratingRank: optionalNullableNumber,
      categoryRanks: v.array(
        v.object({
          category: stringValue,
          rank: numberValue,
          value: numberValue,
        }),
      ),
      selectionReasons: stringArray,
      archiveChecksum: stringValue,
    },
    [
      "seasonId",
      ["seasonId", "date"],
      ["seasonId", "ratingRank"],
      ["seasonId", "sourcePlayerDayId"],
      ["seasonId", "playerId"],
    ],
  ),

  seasonDataArchives: table(
    {
      seasonId: id("seasons"),
      status: v.union(
        v.literal("exporting"),
        v.literal("verified"),
        v.literal("deleting"),
        v.literal("archived"),
        v.literal("restored"),
        v.literal("failed"),
      ),
      archiveVersion: numberValue,
      archiveKey: stringValue,
      sourceRowCount: numberValue,
      sourceChecksum: stringValue,
      firstDate: optionalNullableString,
      lastDate: optionalNullableString,
      highlightCount: numberValue,
      aggregateChecksums: v.record(v.string(), v.string()),
      activitySnapshot: v.array(v.any()),
      preDeleteBackupName: optionalNullableString,
      preDeleteBackupChecksum: optionalNullableString,
      exportedAt: timestampValue,
      verifiedAt: timestampValue,
      deletedAt: timestampValue,
      restoredAt: timestampValue,
      createdAt: timestampValue,
      updatedAt: timestampValue,
    },
    ["seasonId", "status"],
  ),

  playerWeekStatLines: table(
    {
      seasonId: id("seasons"),
      gshlTeamId: id("teams"),
      playerId: id("players"),
      weekId: id("weeks"),
      nhlPos: optionalNullableStringArray,
      posGroup: stringValue,
      nhlTeam: optionalNullableStringArray,
      ...statFields,
      ...playerRatingFields,
    },
    [
      "seasonId",
      "gshlTeamId",
      "playerId",
      "weekId",
      ["seasonId", "weekId", "gshlTeamId"],
      ["seasonId", "playerId"],
      ["seasonId", "gshlTeamId", "playerId", "weekId"],
    ],
  ),

  playerSplitStatLines: table(
    {
      lastRosterDate: dateKeyValue,
      seasonId: id("seasons"),
      gshlTeamId: id("teams"),
      playerId: id("players"),
      nhlPos: optionalNullableStringArray,
      posGroup: stringValue,
      nhlTeam: optionalNullableStringArray,
      seasonType: stringValue,
      ...statFields,
      ...playerRatingFields,
    },
    [
      "seasonId",
      "gshlTeamId",
      "playerId",
      "seasonType",
      ["seasonId", "seasonType", "gshlTeamId", "playerId"],
    ],
  ),

  playerTotalStatLines: table(
    {
      seasonId: id("seasons"),
      gshlTeamIds: optionalNullable(v.array(id("teams"))),
      playerId: id("players"),
      nhlPos: optionalNullableStringArray,
      posGroup: stringValue,
      nhlTeam: optionalNullableStringArray,
      seasonType: stringValue,
      ...statFields,
      ...playerRatingFields,
    },
    [
      "seasonId",
      "playerId",
      "seasonType",
      ["seasonId", "seasonType", "playerId"],
    ],
  ),

  playerCareerSplitStatLines: table(
    {
      gshlTeamId: id("teams"),
      playerId: id("players"),
      nhlPos: optionalNullableStringArray,
      posGroup: stringValue,
      nhlTeam: optionalNullableStringArray,
      seasonType: stringValue,
      ...statFields,
      ...playerRatingFields,
    },
    [
      "gshlTeamId",
      "playerId",
      "seasonType",
      ["gshlTeamId", "playerId", "seasonType"],
    ],
  ),

  playerCareerTotalStatLines: table(
    {
      gshlTeamIds: optionalNullable(v.array(id("teams"))),
      playerId: id("players"),
      nhlPos: optionalNullableStringArray,
      posGroup: stringValue,
      nhlTeam: optionalNullableStringArray,
      seasonType: stringValue,
      ...statFields,
      ...playerRatingFields,
    },
    ["playerId", "seasonType", ["playerId", "seasonType"]],
  ),

  nhlSeasonValues: defineTable({
    seasonId: id("seasons"),
    playerId: v.optional(id("players")),
    ...nhlSeasonValueMetadata,
    ...nhlSeasonValueResult.fields,
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_seasonId", ["seasonId"])
    .index("by_playerId", ["playerId"])
    .index("by_identity", [
      "seasonId",
      "gameType",
      "profile",
      "modelVersion",
      "nhlPlayerId",
    ]),

  playerNhlStatLines: table(
    {
      seasonId: id("seasons"),
      playerId: stringValue,
      nhlPos: optionalNullableStringArray,
      posGroup: stringValue,
      nhlTeam: optionalNullableStringArray,
      age: optional(v.union(v.number(), v.string(), v.null())),
      ...skaterGoalieStatFields,
      GS: statValue,
      seasonRating: optionalNullableNumber,
      seasonTalent: optionalNullableNumber,
      seasonTalentLeagueRank: optionalNullableNumber,
      seasonTalentMatchedGames: v.optional(v.number()),
      seasonTalentRank: optionalNullableNumber,
      seasonTalentStatus: v.optional(
        v.union(
          v.literal("historical-matched"),
          v.literal("historical-partial"),
          v.literal("historical-native"),
          v.literal("reviewed"),
          v.literal("provisional"),
          v.literal("no-shots"),
          v.literal("live"),
          v.literal("live-native"),
        ),
      ),
      hockeyRating: v.optional(nhlStatLineHockeyRating),
      nhlStatsSourceFetchedAt: optionalNullableNumber,
      nhlStatsSourceSha256: optionalNullableString,
      overallRating: optionalNullableNumber,
      salary: optionalNullableNumber,
      createdAt: timestampValue,
      updatedAt: timestampValue,
    },
    ["seasonId", "playerId", ["seasonId", "playerId"]],
  ),

  teamDayStatLines: table(
    {
      seasonId: id("seasons"),
      gshlTeamId: id("teams"),
      weekId: id("weeks"),
      date: dateKeyValue,
      ...statFields,
      ...impactFields,
    },
    [
      "seasonId",
      "gshlTeamId",
      "weekId",
      "date",
      ["seasonId", "date"],
      ["seasonId", "weekId", "gshlTeamId"],
      ["seasonId", "gshlTeamId", "weekId", "date"],
    ],
  ),

  teamWeekStatLines: table(
    {
      performanceRating: optionalNullableNumber,
      performanceImpact: optionalNullableNumber,
      seasonId: id("seasons"),
      gshlTeamId: id("teams"),
      weekId: id("weeks"),
      ...statFields,
      powerRating: optionalNullableNumber,
      formRating: optionalNullableNumber,
      talentRating: optionalNullableNumber,
      powerTalentModel: v.optional(v.string()),
      powerObservationId: v.optional(v.id("powerObservations")),
      powerTalentDetails: v.optional(
        v.object({
          overallGrades: v.optional(
            v.record(
              v.string(),
              v.array(v.object({ date: v.string(), grade: v.number() })),
            ),
          ),
          rosterSize: v.number(),
          unprovenPlayers: v.number(),
          unavailablePlayers: v.number(),
          snapshotDate: v.string(),
          reference: v.string(),
          referenceWeeks: v.number(),
          expectedCategoryPoints: v.number(),
          categoryPoints: v.record(v.string(), v.number()),
          projectedWeeklyStats: v.record(v.string(), v.number()),
          projectedAppearances: v.number(),
          projectedGoalieAppearances: v.number(),
          goalieQualification: v.number(),
        }),
      ),
      powerRk: optionalNullableNumber,
    },
    ["seasonId", "gshlTeamId", "weekId", ["seasonId", "weekId", "gshlTeamId"]],
  ),

  teamSeasonStatLines: table(
    {
      performanceRating: optionalNullableNumber,
      seasonId: id("seasons"),
      seasonType: stringValue,
      gshlTeamId: id("teams"),
      ...statFields,
      streak: optionalNullableString,
      powerRk: optionalNullableNumber,
      teamW: optionalNullableNumber,
      teamHW: optionalNullableNumber,
      teamHL: optionalNullableNumber,
      teamL: optionalNullableNumber,
      teamT: optionalNullableNumber,
      teamCCW: optionalNullableNumber,
      teamCCHW: optionalNullableNumber,
      teamCCHL: optionalNullableNumber,
      teamCCL: optionalNullableNumber,
      teamCCT: optionalNullableNumber,
      overallRk: optionalNullableNumber,
      conferenceRk: optionalNullableNumber,
      wildcardRk: optionalNullableNumber,
      playersUsed: statValue,
      hartRating: ratingValue,
      hartRk: optionalNullableNumber,
      norrisRating: ratingValue,
      norrisRk: optionalNullableNumber,
      vezinaRating: ratingValue,
      vezinaRk: optionalNullableNumber,
      calderRating: ratingValue,
      calderRk: optionalNullableNumber,
      awardOpeningRoster: optionalNullableNumber,
      draftMeritSnapshot: optionalNullableString,
      jackAdamsRating: ratingValue,
      jackAdamsRk: optionalNullableNumber,
      GMOYRating: ratingValue,
      GMOYRk: optionalNullableNumber,
    },
    [
      "seasonId",
      "seasonType",
      "gshlTeamId",
      ["seasonId", "seasonType", "gshlTeamId"],
    ],
  ),

  weeklyEditionGenerationJobs: defineTable({
    seasonId: v.id("seasons"),
    weekId: v.id("weeks"),
    editionKey: v.string(),
    issueType: v.union(
      v.literal("weekly"),
      v.literal("final_recap"),
      v.literal("resigning_outlook"),
      v.literal("offseason_market"),
      v.literal("pre_draft"),
      v.literal("preseason"),
    ),
    status: v.union(
      v.literal("queued"),
      v.literal("running"),
      v.literal("succeeded"),
      v.literal("failed"),
    ),
    attempts: v.number(),
    leaseUntil: v.number(),
    updatedAt: v.number(),
    error: v.optional(v.string()),
  }).index("by_seasonId_editionKey", ["seasonId", "editionKey"]),

  weeklyEditions: defineTable({
    seasonId: v.id("seasons"),
    weekId: v.id("weeks"),
    editionKey: v.string(),
    issueType: v.union(
      v.literal("weekly"),
      v.literal("final_recap"),
      v.literal("resigning_outlook"),
      v.literal("offseason_market"),
      v.literal("pre_draft"),
      v.literal("preseason"),
    ),
    issueLabel: v.string(),
    seasonName: v.string(),
    weekNum: v.number(),
    startDate: requiredTimestampValue,
    endDate: requiredTimestampValue,
    status: v.union(v.literal("published"), v.literal("hidden")),
    generationMode: v.union(
      v.literal("template"),
      v.literal("openai"),
      v.literal("chatgpt_import"),
      v.literal("manual"),
    ),
    content: v.any(),
    facts: v.any(),
    sourceHash: v.string(),
    publishedAt: requiredTimestampValue,
    scheduledFor: requiredTimestampValue,
    createdAt: requiredTimestampValue,
    updatedAt: requiredTimestampValue,
    editedBy: v.optional(v.id("authUsers")),
    isHomeActive: v.optional(v.boolean()),
    inactiveSectionIds: v.optional(v.array(v.string())),
  })
    .index("by_seasonId_weekId", ["seasonId", "weekId"])
    .index("by_seasonId_editionKey", ["seasonId", "editionKey"])
    .index("by_status_publishedAt", ["status", "publishedAt"])
    .index("by_status", ["status"])
    .index("by_homeActive_publishedAt", ["isHomeActive", "publishedAt"])
    .index("by_seasonId_status_publishedAt", [
      "seasonId",
      "status",
      "publishedAt",
    ]),

  weeklyEditionRevisions: defineTable({
    editionId: v.id("weeklyEditions"),
    generationMode: v.union(
      v.literal("template"),
      v.literal("openai"),
      v.literal("chatgpt_import"),
      v.literal("manual"),
    ),
    content: v.any(),
    sourceHash: v.string(),
    createdAt: requiredTimestampValue,
    editedBy: v.optional(v.id("authUsers")),
  }).index("by_editionId_createdAt", ["editionId", "createdAt"]),

  jobRuns: defineTable({
    jobName: v.string(),
    args: v.any(),
    apply: v.boolean(),
    mode: v.union(
      v.literal("manual"),
      v.literal("scheduled"),
      v.literal("pipeline"),
      v.literal("retry"),
    ),
    status: v.union(
      v.literal("queued"),
      v.literal("running"),
      v.literal("waiting_external"),
      v.literal("succeeded"),
      v.literal("failed"),
      v.literal("cancelling"),
      v.literal("cancelled"),
    ),
    lockKey: v.string(),
    progress: v.optional(v.any()),
    cursor: v.optional(v.string()),
    result: v.optional(v.any()),
    error: v.optional(v.string()),
    parentRunId: v.optional(id("jobRuns")),
    pipelineStage: v.optional(v.number()),
    attempt: v.number(),
    requestedBy: v.optional(v.string()),
    createdAt: v.number(),
    startedAt: v.optional(v.number()),
    heartbeatAt: v.optional(v.number()),
    finishedAt: v.optional(v.number()),
  })
    .index("by_status", ["status"])
    .index("by_jobName_createdAt", ["jobName", "createdAt"])
    .index("by_lockKey_status", ["lockKey", "status"])
    .index("by_parentRunId", ["parentRunId"]),

  jobEvents: defineTable({
    runId: id("jobRuns"),
    level: v.union(
      v.literal("debug"),
      v.literal("info"),
      v.literal("warning"),
      v.literal("error"),
    ),
    message: v.string(),
    data: v.optional(v.any()),
    createdAt: v.number(),
  }).index("by_runId_createdAt", ["runId", "createdAt"]),

  jobSchedules: defineTable({
    name: v.string(),
    jobName: v.string(),
    args: v.any(),
    apply: v.boolean(),
    enabled: v.boolean(),
    intervalMinutes: v.number(),
    nextRunAt: v.number(),
    lastRunAt: v.optional(v.number()),
    lastRunId: v.optional(id("jobRuns")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_enabled_nextRunAt", ["enabled", "nextRunAt"])
    .index("by_name", ["name"]),

  externalTasks: defineTable({
    runId: id("jobRuns"),
    kind: v.string(),
    payload: v.any(),
    status: v.union(
      v.literal("pending"),
      v.literal("leased"),
      v.literal("completed"),
      v.literal("failed"),
    ),
    leaseOwner: v.optional(v.string()),
    leaseExpiresAt: v.optional(v.number()),
    heartbeatAt: v.optional(v.number()),
    resultChunks: v.optional(v.array(v.any())),
    error: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_status_createdAt", ["status", "createdAt"])
    .index("by_runId", ["runId"]),

  jobArtifacts: defineTable({
    runId: id("jobRuns"),
    storageId: id("_storage"),
    kind: v.string(),
    name: v.string(),
    contentType: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_runId", ["runId"]),
});
