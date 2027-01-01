import { readFile } from "node:fs/promises";

let embedded: Readonly<Record<string, string>> = {};

/** Hosted code has no checkout to read from, so it supplies the sources. */
export function embedRuntimeSources(sources: Readonly<Record<string, string>>) {
  embedded = sources;
}

/** Source text of a script under `runtime/RankingEngine`. */
export async function readRuntimeSource(file: string): Promise<string> {
  return (
    embedded[file] ??
    (await readFile(
      new URL(`../../runtime/RankingEngine/${file}`, import.meta.url),
      "utf8",
    ))
  );
}
