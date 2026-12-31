import { lineupBuilder } from "../../runtime/lineup-builder";

export function getLineupBuilder() {
  return Promise.resolve(lineupBuilder);
}
