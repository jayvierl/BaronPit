export const LEAGUE_TIERS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"] as const;
export type LeagueTier = typeof LEAGUE_TIERS[number];
export function leagueTier(value: unknown): LeagueTier | null {
  return LEAGUE_TIERS.find(tier => tier === value) ?? null;
}

/** All public rank labels are formatted from the cached Riot fields. */
export function rankLabel(tier: string | null, division?: string | null, lp?: number | null): string {
  if (!tier) return "Unranked";
  const name = tier.charAt(0).toUpperCase() + tier.slice(1).toLowerCase();
  const rank = division ? `${name} ${division}` : name;
  return lp == null ? rank : `${rank} · ${lp} LP`;
}

const DIVISION_DIGITS: Record<string, string> = { I: "1", II: "2", III: "3", IV: "4" };
const APEX_SHORT: Partial<Record<LeagueTier, string>> = { MASTER: "M", GRANDMASTER: "GM", CHALLENGER: "Chal" };

/**
 * Compact scoreboard form of a stored rank: "S1", "G4", "D2" for divisional
 * tiers (tier initial + arabic division), "M" / "GM" / "Chal" for apex tiers
 * where a division digit would mislead. Returns null when the stored fields
 * do not describe a rank — callers render nothing in that case.
 */
export function rankShortLabel(tier: LeagueTier | null, division?: string | null): string | null {
  if (!tier) return null;
  const apex = APEX_SHORT[tier];
  if (apex) return apex;
  const digit = division ? DIVISION_DIGITS[division] : undefined;
  return digit ? `${tier.charAt(0)}${digit}` : null;
}
