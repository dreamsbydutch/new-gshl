import type { AdminNavigationView } from "@gshl-types";
import { ADMIN_NAVIGATION_VIEWS } from "./contextual-navigation";

export const DEFAULT_ADMIN_VIEW: AdminNavigationView = "contracts";

export function resolveAdminView(
  selectedView: string | null | undefined,
): AdminNavigationView {
  // Web traffic is now part of the dashboard. Keep old links working.
  if (selectedView === "traffic") return "health";
  return selectedView &&
    ADMIN_NAVIGATION_VIEWS.includes(selectedView as AdminNavigationView)
    ? (selectedView as AdminNavigationView)
    : DEFAULT_ADMIN_VIEW;
}
