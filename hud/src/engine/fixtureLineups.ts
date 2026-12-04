/** Convenience lineups for tests and scenario building. */
import { HOME_SNAPSHOT, AWAY_SNAPSHOT } from "./fixture2";
import type { Lineup } from "./roster";
export const HOME_SNAPSHOT_LINEUP = HOME_SNAPSHOT.lineup as Lineup;
export const AWAY_SNAPSHOT_LINEUP = AWAY_SNAPSHOT.lineup as Lineup;
export { AWAY_SNAPSHOT };