/**
 * Quality bands for the numbers the expanded scoreboard can actually show.
 * The stored roster carries exactly two per-participant quality signals —
 * damage share and the Baron Match Rating — so those are the banded metrics.
 * (Per-participant KDA and CS/min are not stored for the other nine players;
 * banding them would require inventing data.)
 *
 * Bands are defined from each metric's own logic, not from vibes:
 * - Damage share on a five-player team has an even share of 20%. Carrying a
 *   quarter or more of the team's damage is a standout load; under 12% the
 *   player was a passenger on damage.
 * - The Baron Match Rating is built so an even role comparison scores 5.5
 *   (see match-performance.ts). 7.0+ is a standout game; under 4.0 is a
 *   rough one.
 */
export type MetricBand = "good" | "neutral" | "weak";

export function damageShareBand(share: number | null | undefined): MetricBand | null {
  if (share == null || !Number.isFinite(share) || share < 0 || share > 1) return null;
  if (share >= 0.25) return "good";
  if (share < 0.12) return "weak";
  return "neutral";
}

export function ratingBand(score: number | undefined): MetricBand | null {
  if (score === undefined || !Number.isFinite(score)) return null;
  if (score >= 7) return "good";
  if (score < 4) return "weak";
  return "neutral";
}
