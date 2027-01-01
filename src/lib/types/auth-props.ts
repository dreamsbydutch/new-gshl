import type { Session } from "next-auth";
import type { AuthUser, AuthOwnerOption } from "./index";

export interface AuthProviderProps {
  children: React.ReactNode;
  session?: Session | null;
}

export interface ConvexClientProviderProps {
  children: React.ReactNode;
}

export interface SignInContentProps {
  /** The page the visitor was trying to open, when there was one. */
  destinationTitle: string | null;
  isDisabledUser: boolean;
  error?: string;
  isOAuthConfigured: boolean;
  signInAction: () => Promise<void>;
}

export interface UserAccessRowProps {
  user: AuthUser;
  owners: AuthOwnerOption[];
}
