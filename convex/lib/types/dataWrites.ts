
import type { Row } from "./dataRows";

export type UpsertArgs = {
  table: string;
  keyColumns: string[];
  rows: Row[];
  merge?: boolean;
  deleteMissing?: boolean | { filter?: Record<string, unknown> };
};
