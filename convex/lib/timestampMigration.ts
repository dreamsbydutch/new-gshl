import { timestampFieldsForTable } from "./timestamps";

export function requireTimestampTable(table: string): readonly string[] {
  const fields = timestampFieldsForTable(table);
  if (fields.length === 0) {
    throw new Error(`Unsupported timestamp migration table: ${table}`);
  }
  return fields;
}
