import { DUO_ROLES, SCHEDULE_BLOCKS } from "./pure";

import { timeZoneName } from "./duo-schedule";

export const partnerRoles = ["Any", "Top", "Jungle", "Mid", "ADC", "Support"] as const;
export const communications = { any: "Either", text: "Text only", voice: "Open to voice" } as const;
export const playstyles = { both: "Flexible", chill: "Chill", tryhard: "Competitive" } as const;
// The one canonical language list for duo preferences. Stored on the private fit row and
// shown on the player's own listings so partners can coordinate voice or text chat.
export const duoLanguages = ["English", "Spanish", "French", "German", "Portuguese", "Korean", "Japanese", "Chinese", "Vietnamese", "Tagalog", "Other"] as const;
export const MAX_DUO_LANGUAGES = 4;

export type DuoFit = {
  role: (typeof DUO_ROLES)[number];
  partnerRole: (typeof partnerRoles)[number];
  blocks: string[];
  timeZone?: string;
  languages: string[];
  vibe: keyof typeof playstyles;
  communication: keyof typeof communications;
};

function isChoice<T extends string>(choices: readonly T[], value: unknown): value is T {
  return typeof value === "string" && choices.some(choice => choice === value);
}

export function parseDuoFit(data: Record<string, unknown>): DuoFit | null {
  const { role, partnerRole, blocks, vibe, communication } = data;
  if (!isChoice(DUO_ROLES, role) || !isChoice(partnerRoles, partnerRole) ||
      !Array.isArray(blocks) || blocks.length > SCHEDULE_BLOCKS.length ||
      !blocks.every(b => isChoice(SCHEDULE_BLOCKS, b)) || new Set(blocks).size !== blocks.length ||
      !isChoice(["both", "chill", "tryhard"] as const, vibe) ||
      !isChoice(["any", "text", "voice"] as const, communication)) return null;
  // Languages are optional: rows saved before the column existed read back as null.
  const languages = data.languages;
  if (languages != null && (!Array.isArray(languages) || languages.length > MAX_DUO_LANGUAGES ||
      !languages.every(l => isChoice(duoLanguages, l)) || new Set(languages).size !== languages.length)) return null;
  const timeZone = timeZoneName(data.timeZone);
  if (data.timeZone != null && !timeZone) return null;
  return { role, partnerRole, ...(timeZone ? {timeZone} : {}), blocks: SCHEDULE_BLOCKS.filter(b => blocks.includes(b)),
    languages: languages ? duoLanguages.filter(l => languages.includes(l)) : [], vibe, communication };
}

export function duoFitReasons(fit: DuoFit, listing: { roles: string[]; partnerRole: string | null; vibe: string; voice: boolean; languages?: string[] }, sharedTime: boolean) {
  const reasons: string[] = [];
  if (fit.partnerRole !== "Any") {
    if (listing.roles.includes(fit.partnerRole)) reasons.push("Plays " + fit.partnerRole);
    else if (listing.roles.includes("Fill")) reasons.push("Can fill " + fit.partnerRole);
  }
  if (listing.partnerRole && listing.partnerRole !== "Any" && (fit.role === listing.partnerRole || fit.role === "Fill"))
    reasons.push("Looking for " + listing.partnerRole);
  if (sharedTime) reasons.push("Overlapping play times");
  // A shared language is a soft signal only; it never filters the board.
  if (fit.languages?.length && listing.languages?.length && fit.languages.some(l => listing.languages!.includes(l)))
    reasons.push("Shares a language");
  if (fit.vibe !== "both" && (listing.vibe === fit.vibe || listing.vibe === "both"))
    reasons.push(listing.vibe === "both" ? "Flexible playstyle" : playstyles[fit.vibe]);
  if (fit.communication === "voice" && listing.voice) reasons.push("Open to voice");
  if (fit.communication === "text" && !listing.voice) reasons.push("Text only");
  return reasons;
}
