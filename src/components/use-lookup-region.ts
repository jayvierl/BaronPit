"use client";

import { useState, useSyncExternalStore } from "react";
import { isPlatform } from "@/lib/platforms";

const key = "bp-lookup-region";
function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener("bp-region-change", update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener("bp-region-change", update);
  };
}
function storedRegion() {
  try {
    const stored = localStorage.getItem(key);
    return stored && isPlatform(stored) ? stored : "";
  } catch {
    return "";
  }
}

/** An explicit shared link wins until this visitor changes the selector. */
export function useLookupRegion(explicit?: string, fallback = "na1") {
  const stored = useSyncExternalStore(subscribe, storedRegion, () => "");
  const [selected, setSelected] = useState<string>();
  function choose(value: string) {
    if (value && !isPlatform(value)) return;
    setSelected(value);
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
      window.dispatchEvent(new Event("bp-region-change"));
    } catch { /* The selector still works with device storage disabled. */ }
  }
  return [selected ?? explicit ?? (stored || fallback), choose] as const;
}
