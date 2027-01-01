import type { Doc } from "../../_generated/dataModel";

export type Game = Omit<Doc<"intlGames">, "_id" | "_creationTime">;
