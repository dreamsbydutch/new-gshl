import type { AppRole } from "../../types/auth";

export function isCommissioner(role: AppRole | undefined): boolean {
  return role === "commissioner";
}

export function canManageOwnTeam(role: AppRole | undefined): boolean {
  return role === "owner" || role === "commissioner";
}

export function isActiveTeamManager(
  user:
    | {
        status?: string | null;
        role?: AppRole;
        ownerId?: string | null;
      }
    | null
    | undefined,
): boolean {
  return Boolean(
    user?.status === "active" &&
      canManageOwnTeam(user.role) &&
      user.ownerId,
  );
}
