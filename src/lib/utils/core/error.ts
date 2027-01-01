/** Preserve Error identity while giving callers one rejection type. */
export function normalizeError(caught: unknown): Error {
  return caught instanceof Error ? caught : new Error(String(caught));
}

/** The message of anything that was thrown. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
