"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { playerStatsHref, splitRiotId, isBareRiotId } from "@/lib/platforms";
import { withSearchReturn } from "@/lib/search-scopes";
import { useLookupRegion } from "./use-lookup-region";
import { PlayerNameInput } from "./player-name-input";
import styles from "./lookup-form.module.css";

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
  const errorId = useId();
  const helpId = useId();
  const serverId = useId();

  function openPlayer(id: string, server: string) {
    setError("");
    const path = withSearchReturn(playerStatsHref(server, id) + (homepage && review ? "&review=1" : ""), searchReturn);
    startLookup(() => router.push(playerReturn ? `${path}&fromPlayer=${encodeURIComponent(playerReturn)}` : path));
  }

  return (
    <div className={styles.container}>
      <form
        className={styles.form}
        role={homepage ? "search" : undefined}
        aria-label={homepage ? "Player search" : undefined}
        action="/player"
        method="get"
        onSubmit={(e) => {
          e.preventDefault();
          const value = riotId.trim();
          function invalid(message: string) {
            setError(message);
            const input = e.currentTarget.elements.namedItem("riotId");
            if (input instanceof HTMLInputElement) input.focus();
          }
          if (!value) {
            invalid("Enter a player name or Riot ID.");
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
            invalid("Use both parts of the Riot ID, like Name#TAG.");
            return;
          }
          openPlayer(gameName + "#" + tagLine, platform);
        }}
      >
        {searchReturn && <input type="hidden" name="from" value={searchReturn} />}
        {playerReturn && <input type="hidden" name="fromPlayer" value={playerReturn} />}
        <PlayerNameInput
          name="riotId" label="Riot ID" scope="players" region={platform} value={riotId} visibleLabel
          invalid={Boolean(error)} describedBy={error ? errorId : helpId}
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
        <div className={styles.server}>
          <label htmlFor={serverId}>Server</label>
          <select id={serverId} name="platform" value={platform} onChange={(e) => setPlatform(e.target.value)}>
            {platforms.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
        <button type="submit" className="btn gold" disabled={lookingUp}>
          {lookingUp ? "Looking up…" : homepage ? "Search" : "Look up"}
        </button>
        <small className={styles.hint} id={helpId}>For a first lookup, include the #tag.</small>
        {homepage && <label className={styles.review}><input type="checkbox" name="review" value="1" checked={review} onChange={event => setReview(event.target.checked)} /> Open latest ranked match</label>}
        {error && <span id={errorId} className="notice err" role="alert">{error}</span>}
      </form>
    </div>
  );
}
