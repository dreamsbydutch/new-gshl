import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { nhlContractObservation } from "./lib/nhlContractFields";
import { authorize, plan, writeNhlContracts } from "./lib/nhlContractWrites";

const args = {
  serverSecret: v.string(),
  rows: v.array(nhlContractObservation),
};

export const preview = query({
  args,
  handler: async (ctx, input) => {
    authorize(input.serverSecret);
    return (await plan(ctx, input.rows)).summary;
  },
});

export const upsert = mutation({
  args,
  handler: async (ctx, input) => {
    authorize(input.serverSecret);
    return writeNhlContracts(ctx, input.rows);
  },
});
