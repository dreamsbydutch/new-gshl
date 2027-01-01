import { ConvexError } from "convex/values";

/** Stored fields a browser may neither read, filter by nor sort by. */
const PRIVATE_FIELDS: Record<string, readonly string[]> = {
  owners: ["email", "owing"],
  draftPicks: ["draftMeritSnapshot", "draftWatch"],
  teamWeekStatLines: ["powerObservationId", "powerTalentDetails"],
};

/**
 * Refuse filters and sorts on private fields. Row order or an empty result
 * would otherwise reveal a value that the response itself leaves out.
 */
export function assertPublicFields(
  table: string,
  args: { where?: object; orderBy?: object },
) {
  const hidden = PRIVATE_FIELDS[table];
  if (!hidden) return;
  const asked = [
    ...Object.keys(args.where ?? {}),
    ...Object.keys(args.orderBy ?? {}),
  ];
  if (asked.some((field) => hidden.includes(field)))
    throw new ConvexError("That field cannot be used to filter or sort.");
}
