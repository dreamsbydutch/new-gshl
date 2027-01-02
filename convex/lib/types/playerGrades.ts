import type { RatingSeason } from "../../../src/lib/utils/domain/gshl-performance-rating";
import type { Row } from "./rows";

export type SeasonFor = (
  row: Row,
) => Promise<RatingSeason | undefined> | RatingSeason | undefined;
