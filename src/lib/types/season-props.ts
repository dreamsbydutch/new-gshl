import type {
  SeasonHubSection,
  SeasonHubHrefs,
  LabeledToggleOption,
} from "./index";

export interface SeasonPrimaryHeaderProps {
  activeSection: SeasonHubSection;
  hrefs: SeasonHubHrefs;
  subTabs: readonly LabeledToggleOption[];
  activeSubTabKey: string | null;
  subTabsLabel: string;
  onSelectSubTab: (key: string) => void;
}

export interface ScheduleSectionShellProps {
  children: React.ReactNode;
  activeSection: SeasonHubSection;
  hrefs: SeasonHubHrefs;
}

export interface StandingsSectionShellProps {
  children: React.ReactNode;
  activeSection: SeasonHubSection;
  hrefs: SeasonHubHrefs;
}

export interface SeasonHubLayoutProps {
  children: React.ReactNode;
}
