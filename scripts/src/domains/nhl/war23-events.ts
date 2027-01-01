import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import {
  nonlinearShotFeatures,
  type NhlNonlinearShotModel,
} from "../../runtime/nhl-shot-nonlinear";
import type { ShotTrainingRow } from "../../runtime/nhl-shot-quality";

/** The shot model behind the hockey ratings, frozen on 2017-18. */
export function frozenPredictor() {
  const raw = readFileSync(
    new URL("./war23-frozen.json", import.meta.url),
    "utf8",
  ).replaceAll("\r\n", "\n");
  if (
    createHash("sha256").update(raw).digest("hex") !==
    "1864402377737f3885f67dd076eade56d818b631ad3ca70f789cc1c92d0cb4f5"
  )
    throw Error("Frozen shot model drift");
  const {
    trees,
    initialLogOdds,
  }: Pick<NhlNonlinearShotModel, "trees" | "initialLogOdds"> = JSON.parse(raw);
  return (row: ShotTrainingRow) => {
    const x = nonlinearShotFeatures(row);
    let sum = initialLogOdds;
    for (const tree of trees) {
      let node = tree[0];
      while (!node.leaf) {
        const v = x[node.featureIndex];
        node =
          tree[
            (Number.isNaN(v) ? node.missingLeft : v <= node.threshold)
              ? node.left
              : node.right
          ];
      }
      sum += node.value;
    }
    return 1 / (1 + Math.exp(-sum));
  };
}
