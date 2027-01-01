/** Preserve Error identity while giving callers one rejection type. */
export function normalizeError(caught: unknown): Error {
  return caught instanceof Error ? caught : new Error(String(caught));
}

/** The message of anything that was thrown. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** A tab left open across a release asks for files that no longer exist. */
export function isOutdatedAppError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "ChunkLoadError" ||
      /Loading (?:CSS )?chunk \S+ failed|Failed to (?:load chunk|fetch dynamically imported module)/i.test(
        error.message,
      ))
  );
}
