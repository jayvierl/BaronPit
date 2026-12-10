import { validId } from "./ids";

export type SwapItem = { id: number; name: string };
export type BuildSwapGuide = { slug: string; title: string; items: readonly SwapItem[] };
export type BuildSwap = { guideSlug: string; guideTitle: string; original: SwapItem; replacement: SwapItem };

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function buildGuideSlug(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 80;
}

export function swapCoreItems(items: readonly number[], originalId: unknown, replacementId: unknown) {
  if (!validId(originalId) || !validId(replacementId) || !items.includes(originalId) || items.includes(replacementId) ||
      new Set(items).size !== items.length) return null;
  return items.map(id => id === originalId ? replacementId : id);
}

function name(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= limit && value === value.trim() && !/[<>\p{Cc}]/u.test(value);
}

function readItem(value: unknown): SwapItem | null {
  const { id, name: title } = object(value);
  return validId(id) && name(title, 100) ? { id, name: title } : null;
}

export function readBuildSwap(value: unknown, items: unknown): BuildSwap | null {
  const { guideSlug, guideTitle, original: before, replacement: after } = object(value);
  const original = readItem(before);
  const replacement = readItem(after);
  return buildGuideSlug(guideSlug) && name(guideTitle, 140) && original && replacement && Array.isArray(items) &&
    items.includes(replacement.id) && !items.includes(original.id)
    ? { guideSlug, guideTitle, original, replacement } : null;
}
