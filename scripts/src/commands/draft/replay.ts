import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  buildDraftDataset,
  validateDraftDataset,
  type ReplaySource,
} from "../../domains/ranking/draft-replay";

import { validateDraftPlayers } from "../../domains/ranking/draft-projection";

import { validateDraftOutcomes } from "../../domains/ranking/draft-outcomes";
async function main() {
  const { values } = parseArgs({
    options: {
      "write-outcomes": { type: "boolean" },
      "write-fit": { type: "boolean" },
      help: { type: "boolean" },
      source: { type: "string" },
      output: { type: "string" },
    },
  });
  if (values.help) {
    console.log(`Local historical draft research. Run from scripts/.
 --write-outcomes   Refresh the shared pick outcomes and elite grade threshold
 --write-fit        Refresh the shared player calibration from this snapshot
 --source <file>    Cached draft research source (default ../.local-data/draft-research/source.json)
 --output <folder>  Dataset and validation JSON (default ../.local-data/draft-research)
No Convex access, credential loading, publication or award changes.`);
    return;
  }
  const source = resolve(
    values.source ?? "../.local-data/draft-research/source.json",
  );
  const output = resolve(values.output ?? "../.local-data/draft-research");
  const paths = [
    "dataset.json",
    "validation.json",
    "player-validation.json",
    "pick-validation.json",
  ].map((name) => resolve(output, name));
  if (paths.some((file) => file.toLowerCase() === source.toLowerCase()))
    throw Error("Output would replace the source");
  const bytes = await readFile(source);
  const sourceSha256 = createHash("sha256").update(bytes).digest("hex");
  const data = buildDraftDataset(
    JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, "")) as ReplaySource,
  );
  const graded = data.seasons.flatMap((s) =>
    s.selections.filter((p) => p.grade),
  );
  const individual = {
    graded: graded.length,
    steals80: graded.filter((p) => (p.steal ?? 0) >= 80).length,
    busts80: graded.filter((p) => (p.bust ?? 0) >= 80).length,
    redrafts: graded.filter((p) => p.grade?.insight).length,
    withDraftDay: graded.filter((p) => p.grade?.day != null).length,
    meanAbsoluteChange: graded.length
      ? graded.reduce((n, p) => n + Math.abs(p.grade!.score - p.merit), 0) /
        graded.length
      : null,
  };
  const report = { ...validateDraftDataset(data), individual };
  const players = validateDraftPlayers(data, report);
  const picks = validateDraftOutcomes(data);
  if (values["write-outcomes"]) {
    if (picks.fit.graded < 100 || picks.fit.bands.some((b) => b.n < 30))
      throw Error("Insufficient draft history");
    const path = resolve("src/runtime/draft-outcome-fit.json");
    if (path.toLowerCase() === source.toLowerCase())
      throw Error("Fit would replace the source");
    await writeFile(path, JSON.stringify(picks.fit, null, 2) + "\n");
  }
  if (values["write-fit"]) {
    if (
      !players.fit ||
      [players.fit.F, players.fit.D, players.fit.G].some(
        (g) => !g.knots.some((k) => k.support >= 10),
      )
    )
      throw Error("Insufficient player data to publish fit");
    const path = resolve("src/runtime/draft-player-fit.json");
    if (path.toLowerCase() === source.toLowerCase())
      throw Error("Fit would replace the source");
    await writeFile(path, JSON.stringify(players.fit, null, 2) + "\n");
  }
  await mkdir(output, { recursive: true });
  for (const [i, artifact] of [data, report, players, picks].entries()) {
    await writeFile(
      paths[i]!,
      JSON.stringify({ sourceSha256, ...artifact }, null, 2) + "\n",
    );
  }
  const { drafts, selections, slotBaseline, changedRanks, frozenForecasts } =
    report.summary;
  console.log(
    JSON.stringify(
      {
        sourceSha256,
        drafts,
        individual,
        calder: report.summary.calder,
        selections,
        slotBaseline,
        changedRanks,
        frozenForecasts,
        players: players.validation.overall,
        picks: picks.overall,
        skipped: report.skipped,
      },
      null,
      2,
    ),
  );
}
main().catch((e: unknown) => {
  console.error(
    e instanceof SyntaxError
      ? "Invalid local draft research JSON"
      : e instanceof Error
        ? e.message
        : "Draft replay failed",
  );
  process.exitCode = 1;
});
