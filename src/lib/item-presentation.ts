import { catalogText } from "./catalog-text";

const categories: Record<string, string> = {
  Boots: "Movement", Consumable: "Consumable", GoldPer: "Gold income", Vision: "Vision",
  ArmorPenetration: "Armor penetration", MagicPenetration: "Magic penetration",
  CriticalStrike: "Critical strike", LifeSteal: "Life steal", SpellDamage: "Ability power",
  SpellBlock: "Magic resistance", Armor: "Armor", AttackSpeed: "Attack speed",
  Damage: "Attack damage", Health: "Health", Mana: "Mana", CooldownReduction: "Ability haste",
  NonbootsMovement: "Movement",
};

export function formatGold(value: number) {
  return value.toLocaleString("en-US");
}

export function itemPresentation(raw: {
  description?: unknown; plaintext?: unknown; tags?: unknown; from?: unknown; gold?: unknown;
}) {
  const description = typeof raw.description === "string" ? raw.description : "";
  const stats = catalogText(/<stats>([\s\S]*?)<\/stats>/i.exec(description)?.[1]);
  const original = catalogText(description) || catalogText(raw.plaintext);
  // The Riot feed sometimes contains template tokens or durations in the wrong unit.
  // Keep verified base stats and withhold the affected text; do not infer a value.
  const unresolved = /\{\{[^}]*\}\}|@[\w.:*-]+@|\b\d{4,}\s*(?:seconds?\b|s\b)/i;
  let incomplete = false;
  const paragraphs = original.split(/\n\s*\n/).flatMap(paragraph => {
    // Keep the verified mechanic when only its amount or timing is unresolved.
    const clean = paragraph
      .replace(/\s*\(0s\)/gi, "")
      .replace(/\bfor \d{4,} seconds\b/gi, "")
      .replace(/\ban additional ((?:true|physical|magic) damage)\b/gi, "additional $1")
      .replace(/ +([.,])/g, "$1");
    if (clean !== paragraph || unresolved.test(clean)) incomplete = true;
    return unresolved.test(clean) ? (stats && clean.startsWith(stats) && !unresolved.test(stats) ? [stats] : []) : [clean];
  });
  if (incomplete) paragraphs.push("Some values are unavailable in Riot’s description for this patch.");
  const effect = paragraphs.join("\n\n");
  const tags = Array.isArray(raw.tags) ? raw.tags : [];
  const category = Object.keys(categories).find(tag => tags.includes(tag));
  const from = Array.isArray(raw.from) && raw.from.length > 0 && raw.from.every(id => typeof id === "string" && /^\d{1,9}$/.test(id))
    ? raw.from.map(Number) : undefined;
  const base = raw.gold && typeof raw.gold === "object" && "base" in raw.gold ? raw.gold.base : undefined;
  return {
    effect,
    ...(stats && effect.startsWith(stats) ? { statsLength: stats.length } : {}),
    ...(category ? { category: categories[category] } : {}),
    ...(from && typeof base === "number" && Number.isSafeInteger(base) && base >= 0 ? { components: from, combineGold: base } : {}),
  };
}
