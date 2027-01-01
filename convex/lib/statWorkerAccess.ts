"use node";

import type { ActionCtx } from "../_generated/server";
import { createHash } from "node:crypto";
import { internal } from "../_generated/api";

export const caller = (ctx: ActionCtx) => ({
  query: ctx.runQuery.bind(ctx),
  mutation: ctx.runMutation.bind(ctx),
});

/** Stores rows outside the tables and proves the copy before any deletion. */
export async function backup(ctx: ActionCtx, name: string, text: string) {
  const digest = (value: string) =>
    createHash("sha256").update(value).digest("hex");
  const sha256 = digest(text);
  const storageId = await ctx.storage.store(
    new Blob([text], { type: "application/json" }),
  );
  const stored = await ctx.storage.get(storageId);
  if (!stored || digest(await stored.text()) !== sha256)
    throw new Error("The recovery backup could not be read back.");
  await ctx.runMutation(internal.statWorkerState.recordBackup, {
    name,
    at: Date.now(),
    sha256,
    storageId,
  });
}
