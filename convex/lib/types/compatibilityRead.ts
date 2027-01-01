import type { Row } from "./rows";

export type CompatibilityRow = Row & { _id: string; _creationTime: number };

export interface ReadOptions {
  where?: Record<string, unknown>;
  orderBy?: Record<string, "asc" | "desc">;
  skip?: number;
  take?: number;
  /** Fail instead of reading more candidate rows than this. */
  maxRows?: number;
}

export interface CompatibilityIndexPlan {
  indexName: string;
  constrainedFields: string[];
}
