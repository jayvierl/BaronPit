"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { playerStatsHref, splitRiotId, isBareRiotId } from "@/lib/platforms";
import { withSearchReturn } from "@/lib/search-scopes";
import { useLookupRegion } from "./use-lookup-region";
import { PlayerNameInput } from "./player-name-input";
import { ActionFeedback } from "./post-action";

export function LookupForm({
  platforms,
  defaultPlatform,
  initialRiotId = "",
  homepage = false,
  searchReturn,
  playerReturn,
}: {
  platforms: { id: string; label: string }[];
  defaultPlatform?: string;
  initialRiotId?: string;
  homepage?: boolean;
  searchReturn?: string;
  playerReturn?: string;
}) {
  const [riotId, setRiotId] = useState(initialRiotId);
  const [platform, setPlatform] = useLookupRegion(defaultPlatform);
  const [review, setReview] = useState(false);
  const [error, setError] = useState("");
  const [lookingUp, startLookup] = useTransition();
  const router = useRouter();

  function openPlayer(id: string, server: string) {
    setError("");
    const path = withSearchReturn(playerStatsHref(server, id) + (homepage && review ? "&review=1" : ""), searchReturn);
    startLookup(() => router.push(playerReturn ? `${path}&fromPlayer=${encodeURIComponent(playerReturn)}` : path));
  }

  return (
    <form
      className="lookup-form"
      role={homepage ? "search" : undefined}
      aria-label={homepage ? "Player search" : undefined}
      action="/player"
      method="get"
      onSubmit={(e) => {
        e.preventDefault();
        const value = riotId.trim();
        if (!value) {
          setError("Enter the player’s Riot ID with its #tag.");
          return;
        }
        // A bare name goes to the player page as typed: it resolves a
        // stored player server-side instead of assuming a default tag here.
        if (isBareRiotId(value)) {
          openPlayer(value, platform);
          return;
        }
        const { gameName, tagLine } = splitRiotId(value, platform);
        if (!gameName || !tagLine) {
          setError("Enter the player’s Riot ID with its #tag.");
          return;
        }
        openPlayer(gameName + "#" + tagLine, platform);
      }}
    >
      {searchReturn && <input type="hidden" name="from" value={searchReturn} />}
      {playerReturn && <input type="hidden" name="fromPlayer" value={playerReturn} />}
      <PlayerNameInput
        name="riotId" label="Riot ID" scope="players" region={platform} value={riotId} visibleLabel={!homepage}
        onChange={value => {
          setRiotId(value);
          setError("");
        }}
        onSelect={suggestion => {
          if (suggestion.kind === "player") openPlayer(suggestion.riotId, suggestion.platform);
        }}
        placeholder="Player name or Name#TAG"
        required maxLength={50}
      />
      <select name="platform" value={platform} onChange={(e) => setPlatform(e.target.value)} aria-label="Server">
        {platforms.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      <button type="submit" className="btn gold" disabled={lookingUp}>
        {lookingUp ? "Looking up…" : homepage ? "Search" : "Look up"}
      </button>
      {homepage
        ? <details className="lookup-options"><summary>Lookup options</summary><label><input type="checkbox" name="review" value="1" checked={review} onChange={event => setReview(event.target.checked)} /> Open latest ranked match</label></details>
        : <small className="meta">A name alone finds players already on Baron Pit. A first-time lookup needs the #tag.</small>}
      <ActionFeedback error={error} />
    </form>
  );
}
