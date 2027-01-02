import type { prepareTrade } from "../tradeTransaction";

export type PreparedTrade = Awaited<ReturnType<typeof prepareTrade>>;
