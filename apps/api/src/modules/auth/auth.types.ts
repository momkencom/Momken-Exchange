export interface AuthenticatedPrincipal {
  userId: string;
  organizationId: string;
  sessionId: string;
  email: string;
  username: string;
  roles: string[];
  permissions: string[];
  mfaSetupRequired?: boolean;
}
