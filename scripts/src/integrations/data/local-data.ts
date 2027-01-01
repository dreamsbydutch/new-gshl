import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

let root: string | undefined;

/** Hosted code can write only to the temporary folder. */
export function useTemporaryLocalData() {
  root = join(tmpdir(), "gshl-local-data");
}

/** A disposable cache path under `.local-data`. */
export function localDataPath(...parts: string[]) {
  return join(
    root ?? fileURLToPath(new URL("../../../../.local-data/", import.meta.url)),
    ...parts,
  );
}
