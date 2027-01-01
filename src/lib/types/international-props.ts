import type { InternationalGame, InternationalRecord } from "./international";
import type {
  PoolStandingRow,
  EditionPool,
  EditionLayout,
} from "../utils/features/international";
import type { Game, Tournament } from "../utils/features/junior-tournament";
import type { Candidate } from "../utils/features/international-rosters";

export interface SideProps {
  side: InternationalGame["teamA"];
  onSelect?: (team: string) => void;
}

export interface GameLogTableProps {
  games: InternationalGame[];
  title: string;
  showPhase?: boolean;
  selectTeam?: (team: string) => void;
}

export interface InternationalStandingsTableProps {
  rows: PoolStandingRow[];
  hasTies: boolean;
  caption: string;
  selectTeam?: (team: string) => void;
}

export interface PoolSectionProps {
  pool: EditionPool;
  selectTeam?: (team: string) => void;
}

export interface BracketBoxProps {
  game: InternationalGame;
  label: string;
  accent?: "slate" | "gold" | "bronze";
  selectTeam?: (team: string) => void;
}

export interface EditionViewProps {
  title: string;
  layout: EditionLayout;
  selectTeam: (team: string) => void;
}

export interface GoalsProps {
  gf: number | null | undefined;
  ga: number | null | undefined;
}

export interface RecordsProps {
  records: InternationalRecord[];
  select: (value: string) => void;
  team: string;
}

export interface ResultsTableProps {
  games: InternationalGame[];
  select: (team: string) => void;
}

export interface InternationalSideProps {
  game: Game;
  index: number;
}

export interface LogProps {
  games: Game[];
  title: string;
}

export interface StandingsProps {
  pool: Tournament["pools"][number];
}

export interface RoundProps {
  game: Game;
  label: string;
  accent?: "slate" | "gold" | "bronze";
}

export interface PlayerProps {
  player?: Candidate & { adjusted?: boolean };
}

export interface TeamFlagProps {
  team: string;
  compact?: boolean;
}
