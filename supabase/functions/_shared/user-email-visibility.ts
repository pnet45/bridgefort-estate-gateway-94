export type AuthUserEmail = { id: string; email?: string | null };
export type VisibleProfile = { id: string };

export function filterUserEmailsToVisibleProfiles(
  users: AuthUserEmail[],
  profiles: VisibleProfile[],
): Array<{ id: string; email: string | null }> {
  const visibleIds = new Set(profiles.map((profile) => profile.id));
  return users
    .filter((user) => visibleIds.has(user.id))
    .map((user) => ({ id: user.id, email: user.email ?? null }));
}
