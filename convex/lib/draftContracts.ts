import { toUtcTimestamp } from "./timestamps";
import type { DatabaseReader } from "../_generated/server";

// Bound both index walks, including non-extended rows in the second range.
// Never silently omit rights when the data outgrows this window.
const maxRows = 4096;
export async function draftContractRows(db: DatabaseReader, from: number) {
  // Include extended cap terms even when the original expiry predates the window.
  const [rights, extensions] = await Promise.all([
    db
      .query("contracts")
      .withIndex("by_expiryDate", (q) => q.gte("expiryDate", from))
      .take(maxRows + 1),
    db
      .query("contracts")
      .withIndex("by_capHitEndDate", (q) => q.gte("capHitEndDate", from))
      .take(maxRows + 1),
  ]);
  if (rights.length > maxRows || extensions.length > maxRows)
    throw Error("Draft contract window exceeds capacity");
  return [
    ...rights.filter((row) => (toUtcTimestamp(row.expiryDate) ?? -Infinity) >= from),
    ...extensions.filter(
      (row) =>
        (toUtcTimestamp(row.capHitEndDate) ?? -Infinity) >= from &&
        (toUtcTimestamp(row.expiryDate) ?? -Infinity) < from,
    ),
  ];
}
