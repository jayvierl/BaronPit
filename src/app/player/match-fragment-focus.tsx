"use client";

import { useEffect } from "react";
import { matchSectionId } from "@/lib/match-history";

export function MatchFragmentFocus() {
  useEffect(() => {
    function reveal() {
      const prefix = "#match-";
      const hash = window.location.hash;
      if (!hash.startsWith(prefix)) return;

      const isRating = hash.endsWith("-rating");
      const id = matchSectionId(hash.slice(prefix.length, isRating ? -"-rating".length : undefined));
      const row = id ? document.getElementById(isRating ? `${id}-rating` : id) : null;
      if (!row || row.tabIndex !== -1 || document.activeElement === row) return;

      for (let parent = row.parentElement; parent; parent = parent.parentElement) {
        if (parent instanceof HTMLDetailsElement) parent.open = true;
      }
      const rowTop = row.getBoundingClientRect().top;
      const inset = Number.parseFloat(getComputedStyle(row).scrollMarginBlockStart) || 0;
      if (rowTop < inset - 1 || rowTop >= window.innerHeight) row.scrollIntoView({ block: "start" });
      row.focus({ preventScroll: true });
    }

    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);

  return null;
}
