/**
 * @fileoverview Navigation Types
 *
 * Shared type definitions for all navigation components.
 * Provides consistent interfaces across the navigation system.
 *
 * @author GSHL Development Team
 */

import type { ComponentType, ReactNode, SVGProps } from "react";
import type { SeasonSummary } from "./season";

export type ScheduleNavigationView = "week" | "team" | "nhl";

export type SeasonHubSection = "matchups" | "standings" | "leaders" | "nhl";

export interface SeasonHubHrefOptions {
  currentSection: SeasonHubSection;
  seasonId?: string | null;
  persistedScheduleView?: string | null;
  persistedStandingsView?: string | null;
}

export interface SeasonHubHrefs {
  matchups: string;
  standings: string;
  leaders: string;
  nhl: string;
  nhlSchedule: string;
  nhlStandings: string;
  nhlLeaders: string;
}

export type StandingsNavigationView =
  | "overall"
  | "conference"
  | "wildcard"
  | "power"
  | "playoff"
  | "awards"
  | "leaders"
  | "teamLeaders"
  | "nhl"
  | "nhlLeaders";

export type TeamDraftView = "draft" | "draftSeasons" | "draftOwners";

export type LockerRoomNavigationView =
  | "overview"
  | "roster"
  | "salary"
  | "capHistory"
  | "seasons"
  | "history"
  | "trophy"
  | "recordbook"
  | "tradeBlock"
  | "waivers"
  | "myBlock"
  | "makeTrade"
  | "freeAgency"
  | TeamDraftView;

export type LeagueOfficeNavigationView =
  | "draft"
  | "freeAgents"
  | "confBattle"
  | "ownerRankings"
  | "performances";

export type AdminNavigationView =
  | "health"
  | "accounts"
  | "draftPicks"
  | "contracts"
  | "trades"
  | "users"
  | "jobs"
  | "newsroom"
  | "images"
  | "tv"
  | "scheduleBuilder";

export type MatchupNavigationSource = "schedule" | "lockerroom" | "headlines";

export type MatchupNavigationSide = "away" | "home";

export interface ContextualNavigationQuery {
  view: string | null;
  season: string | null;
  week: string | null;
  owner: string | null;
  from: string | null;
  side: string | null;
}

export interface ContextualSelectionOptions<T extends string> {
  explicitValue: string | null;
  persistedValue: string | null | undefined;
  validValues: readonly T[];
  fallbackValue: T;
}

export interface ContextualSelection<T extends string> {
  value: T;
  source: "url" | "persisted" | "default";
  urlWasInvalid: boolean;
}

export interface ScheduleNavigationContext {
  view: ScheduleNavigationView;
  season?: string | null;
  week?: string | null;
  owner?: string | null;
}

export interface StandingsNavigationContext {
  view: StandingsNavigationView;
  season?: string | null;
}

export interface LockerRoomNavigationContext {
  view: LockerRoomNavigationView;
  season?: string | null;
  owner?: string | null;
}

export interface LeagueOfficeNavigationContext {
  view: LeagueOfficeNavigationView;
  season?: string | null;
}

export interface AdminNavigationContext {
  view: AdminNavigationView;
}

export interface MatchupNavigationContext {
  from: MatchupNavigationSource;
  view?: ScheduleNavigationView | LockerRoomNavigationView;
  season?: string | null;
  week?: string | null;
  owner?: string | null;
  side?: MatchupNavigationSide | null;
}

export interface MatchupNavigationFallback {
  season?: string | null;
  week?: string | null;
}

export interface NavigationStoreState {
  selectedScheduleType: string;
  selectedSeasonId: string;
  selectedWeekId: string;
  selectedOwnerId: string;
  selectedLockerRoomType: string;
  selectedLeagueOfficeType: string;
  selectedStandingsType: string;
  statsSearch: string;
  setScheduleType: (type: string) => void;
  setSeasonId: (id: string) => void;
  setWeekId: (id: string) => void;
  setOwnerId: (id: string) => void;
  setLockerRoomType: (type: string) => void;
  setLeagueOfficeType: (type: string) => void;
  setStandingsType: (type: string) => void;
  setStatsSearch: (search: string) => void;
  resetNavigation: () => void;
  setDefaults: (defaults: Partial<NavigationStoreState>) => void;
}

export interface NavigationSelectionOptions {
  fallback?: string;
  selector: (state: NavigationStoreState) => string;
  setter: (
    state: NavigationStoreState,
  ) => NavigationStoreState["setScheduleType"];
}

// ============================================================================
// CORE NAVIGATION TYPES
// ============================================================================

/**
 * Base navigation item configuration
 */
export interface BaseNavItem {
  /** Unique identifier for the nav item */
  id: string;
  /** Display label or content */
  label: string;
  /** Optional icon URL or component */
  icon?: string | ReactNode;
  /** Keep image icons in their original colors when the item is active. */
  preserveIconColors?: boolean;
  /** Whether the item is currently active */
  isActive?: boolean;
  /** Whether the item is disabled */
  isDisabled?: boolean;
  /** Custom CSS classes */
  className?: string;
}

/**
 * Navigation item with click handler
 */
export interface ClickableNavItem extends BaseNavItem {
  /** Click handler function */
  onClick: () => void;
}

/**
 * Navigation item with link
 */
export interface LinkNavItem extends BaseNavItem {
  /** Navigation href */
  href: string;
}

/**
 * Toggle item for dropdown/selection components
 */
export interface ToggleItem<T = string> {
  /** Unique key for the item */
  key: string;
  /** Display value */
  value: string;
  /** Data payload */
  data?: T;
  /** Setter function */
  setter: (value: T) => void;
}

// ============================================================================
// COMPONENT-SPECIFIC TYPES
// ============================================================================

/**
 * Main navigation bar configuration
 */
export interface NavbarConfig {
  /** Navigation items */
  items: LinkNavItem[];
  /** Custom container classes */
  containerClassName?: string;
  /** Custom item classes */
  itemClassName?: string;
}

/**
 * Secondary toolbar configuration
 */
export interface SecondaryToolbarConfig {
  /** Toolbar toggle items */
  toolbarKeys: ToggleItem[];
  /** Currently active key */
  activeKey: string | null;
  /** Custom CSS classes [container, content, item] */
  className?: [string?, string?, string?];
}

/**
 * Dropdown selector configuration
 */
export interface DropdownSelectorConfig<T = unknown> {
  /** Available options */
  options: T[];
  /** Selected option value */
  selectedValue: unknown;
  /** Selection change handler */
  onSelect: (value: T) => void;
  /** Option display formatter */
  displayFormatter: (option: T) => string;
  /** Option value getter */
  valueGetter: (option: T) => unknown;
  /** Custom CSS classes [trigger, content, item] */
  className?: [string?, string?, string?];
  /** Loading state */
  isLoading?: boolean;
  /** Error state */
  error?: Error | null;
}

/**
 * Horizontal toggle bar configuration
 */
export interface HorizontalToggleConfig<T = unknown> {
  /** Available items */
  items: T[];
  /** Selected item value */
  selectedValue: unknown;
  /** Selection change handler */
  onSelect: (value: T) => void;
  /** Item display formatter */
  displayFormatter: (item: T) => ReactNode;
  /** Item value getter */
  valueGetter: (item: T) => unknown;
  /** Item key getter */
  keyGetter: (item: T) => string;
  /** Custom CSS classes [container, content, item, activeItem] */
  className?: [string?, string?, string?, string?];
  /** Loading state */
  isLoading?: boolean;
  /** Error state */
  error?: Error | null;
}

// ============================================================================
// LAYOUT TYPES
// ============================================================================

/**
 * Navigation layout positions
 */
export type NavPosition = "top" | "bottom" | "left" | "right" | "secondary";

/**
 * Navigation container variant
 */
export type NavVariant = "primary" | "secondary" | "sidebar" | "floating";

/**
 * Navigation size variants
 */
export type NavSize = "sm" | "md" | "lg";

export interface NavContainerProps {
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}

export interface ClickableNavItemProps {
  id: string;
  label: string;
  icon?: ReactNode | string;
  isActive?: boolean;
  isDisabled?: boolean;
  onClick: () => void;
  className?: string;
}

export interface NavbarProps {
  className?: string;
  search?: string;
}

export interface GlobalSeasonSelectProps {
  currentSeason: SeasonSummary | null | undefined;
  isHistoricalSeason: boolean;
  options: SeasonSummary[];
  placement: "mobile" | "desktop";
  selectedSeason: SeasonSummary;
  onSelectSeason: (seasonId: string) => void;
}

export interface GlobalSeasonSelectFallbackProps {
  placement: "mobile" | "desktop";
}

export interface AuthNavControlProps {
  compact?: boolean;
}

export interface ToolbarProps {
  children: ReactNode;
  className?: string;
}

export interface PageContextNavigationProps {
  children: ReactNode;
  ariaLabel: string;
  className?: string;
  mobileRows?: 1 | 2;
}

export interface PageContextSubRowProps {
  children: ReactNode;
  ariaLabel: string;
  className?: string;
  /** Resets collapsed state whenever the active parent section changes. */
  resetKey?: string;
}

export interface HorizontalScrollAffordanceState {
  canScrollLeft: boolean;
  canScrollRight: boolean;
  scrollByDirection: (direction: "left" | "right") => void;
}

export interface HorizontalScrollAffordanceProps {
  canScrollLeft: boolean;
  canScrollRight: boolean;
  onScrollLeft: () => void;
  onScrollRight: () => void;
  /** Accessible subject for button labels, e.g. "matchups" or "weeks". */
  label: string;
  /** Fade background color matching the surface behind the scroller. */
  fadeFromClassName?: string;
  /** Compact mode for thin toolbars such as week/team toggles. */
  compact?: boolean;
}

export interface QuickSearchDestination {
  id: string;
  label: string;
  href: string;
  group: "Navigate";
  keywords: readonly string[];
}

export interface QuickSearchTeamResult {
  id: string;
  name: string;
  abbr?: string | null;
  logoUrl?: string | null;
  ownerName?: string | null;
  href: string;
}

export interface QuickSearchPlayerResult {
  id: string;
  fullName: string;
  nhlTeam?: string | null;
  nhlPos?: string[];
  gshlTeamName?: string | null;
  currentRk?: number | null;
}

export interface QuickSearchResults {
  players: QuickSearchPlayerResult[];
  teams: QuickSearchTeamResult[];
  destinations: QuickSearchDestination[];
}

export type QuickSearchActionItem =
  | { kind: "player"; id: string; name: string }
  | { kind: "link"; id: string; href: string };

export interface TeamsToggleProps {
  className?: string;
  seasonId?: string | null;
  selectedOwnerId?: string | null;
  onSelectOwner?: (ownerId: string) => void;
}

export interface WeeksToggleProps {
  className?: string;
  seasonId?: string | null;
  selectedWeekId?: string | null;
  onSelectWeek?: (weekId: string) => void;
}

export interface LabeledToggleOption {
  key: string;
  label: string;
}

export interface BaseToggleProps<T> {
  items: T[];
  selectedItem?: T | null;
  onSelect: (item: T) => void;
  getItemKey?: (item: T) => string;
  getItemLabel?: (item: T) => string;
  getItemDescription?: (item: T) => string | undefined;
  renderCustomItem?: (item: T, isSelected: boolean) => ReactNode;
  loading?: boolean;
  error?: string | null;
  className?: string;
}

export interface HorizontalToggleProps<T> extends BaseToggleProps<T> {
  itemClassName?: string;
}

export interface DropdownToggleProps<T> extends BaseToggleProps<T> {
  ariaLabel?: string;
  renderSelectedItem?: (item: T) => ReactNode;
  buttonClassName?: string;
  dropdownClassName?: string;
  placeholder?: string;
  maxHeight?: string;
  dropdownPosition?: "above" | "below" | "auto";
}

export type AppShellNavId = "home" | "season" | "league" | "lockerroom";

export interface AppShellRouteContext {
  title: string;
  activeNavId: AppShellNavId | null;
  backHref?: string;
  backLabel?: string;
}

export type LeagueHubSection =
  | "overview"
  | "news"
  | "freeAgency"
  | "draft"
  | "history"
  | "rulebook";

export interface LeagueHubTab {
  key: string;
  label: string;
  href: string;
}

/** A hub tab is a link when it has an address and a button when it selects a view. */
export interface HubTab {
  key: string;
  label: string;
  href?: string;
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  /** Shown as a count beside the label when above zero. */
  badge?: number;
  badgeLabel?: string;
}

export interface HubTabItemProps {
  tab: HubTab;
  active: boolean;
  level: "primary" | "secondary";
  onSelect?: (key: string) => void;
}

export interface HubNavigationProps {
  ariaLabel: string;
  sections: readonly HubTab[];
  activeSection: string;
  onSelectSection?: (key: string) => void;
  subTabs?: readonly HubTab[] | null;
  activeSubTab?: string | null;
  subTabsLabel?: string;
  onSelectSubTab?: (key: string) => void;
  /** Page-wide control such as the season picker. */
  control?: ReactNode;
}
