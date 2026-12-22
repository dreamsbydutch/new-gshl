import type { FunctionReturnType } from "convex/server";
import type { api } from "@gshl-convex/_generated/api";

type WaiverPoolResult = FunctionReturnType<typeof api.waivers.pool>;
export type WaiverPlayer = WaiverPoolResult["players"][number];
export type WaiverPositionFilter = "all" | "F" | "D" | "G";
export type WaiverSortKey = "overall" | "season" | "alpha";
