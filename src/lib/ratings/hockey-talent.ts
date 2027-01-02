import {
  AVERAGE_HOCKEY_RATING,
  HOCKEY_RATINGS_REFRESH_SECONDS,
  HOCKEY_RATINGS_URL,
  OPEN_ROSTER_SPOT_RATING,
  formatHockeyRating,
  formatTeamHockeyRating,
  hockeyRatingsSchema,
} from "../utils/domain/hockey-ratings";
import type { HockeyRatings } from "../types/hockey-ratings";

export {
  AVERAGE_HOCKEY_RATING,
  HOCKEY_RATINGS_REFRESH_SECONDS,
  HOCKEY_RATINGS_URL,
  OPEN_ROSTER_SPOT_RATING,
  formatHockeyRating,
  formatTeamHockeyRating,
  hockeyRatingsSchema,
};

/**
 * Parses and ranks the Hockey Talent rating payload emitted by the Python NHL
 * hockey rating engine (`scripts/python/nhl_rating/hockey_engine.py`).
 */
export function parseHockeyTalentRatings(feed: unknown): HockeyRatings {
  return hockeyRatingsSchema.parse(feed);
}
