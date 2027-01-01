import type { MutationCtx, QueryCtx } from "../../_generated/server";

export type AuthCtx = QueryCtx | MutationCtx;

export type CurrentUser = NonNullable<
  Awaited<ReturnType<AuthCtx["db"]["get"]>>
>;
