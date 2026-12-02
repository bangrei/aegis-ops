export type TenantRole = "owner" | "admin" | "contributor" | "auditor";

const ROLE_PRIORITY: TenantRole[] = [
  "owner",
  "admin",
  "contributor",
  "auditor",
];

/** Map Keycloak realm roles → local membership role (highest privilege wins). */
export function mapRealmRolesToTenantRole(roles: string[]): TenantRole {
  for (const role of ROLE_PRIORITY) {
    if (roles.includes(role)) {
      return role;
    }
  }
  return "contributor";
}

export function displayNameFromUser(user: {
  name?: string;
  givenName?: string;
  familyName?: string;
  username?: string;
  email?: string;
}): string | null {
  if (user.name?.trim()) return user.name.trim();
  const parts = [user.givenName, user.familyName]
    .filter(Boolean)
    .join(" ")
    .trim();
  if (parts) return parts;
  if (user.username?.trim()) return user.username.trim();
  if (user.email?.trim()) return user.email.trim();
  return null;
}
