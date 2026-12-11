export const roleLabels = {
  TOP: "Top", JUNGLE: "Jungle", MIDDLE: "Mid", BOTTOM: "Bot", UTILITY: "Support",
} as const;

export type MatchRole = keyof typeof roleLabels;
export const MATCH_ROLE_ORDER = Object.keys(roleLabels) as readonly MatchRole[];

export function isMatchRole(value: unknown): value is MatchRole {
  return typeof value === "string" && Object.hasOwn(roleLabels, value);
}

export function matchRoleLabel(role: string): string {
  return isMatchRole(role) ? roleLabels[role] : role;
}
