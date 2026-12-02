import profileStyles from "./profile.module.css";
import skeleton from "./skeleton.module.css";
import { ProfileSectionsSkeleton } from "./sections-skeleton";

/**
 * Instant loading state for the /player route: the profile frame (identity
 * header over the summary/history layout) paints immediately on navigation
 * while the page's data streams in behind it.
 */
export default function PlayerLoading() {
  return (
    <div className={`player-page ${profileStyles.profile}`} aria-busy="true">
      <p className="sr-only" role="status">Loading player profile…</p>
      <div className={profileStyles.header} aria-hidden="true">
        <div className={profileStyles.identity}>
          <div>
            <div className={`${skeleton.bar} ${skeleton.name} ${skeleton.pulse}`} />
            <div className={`${skeleton.bar} ${skeleton.meta} ${skeleton.pulse}`} />
          </div>
          <div className={`${skeleton.bar} ${skeleton.avatar} ${skeleton.pulse}`} />
        </div>
        <div className={`${skeleton.bar} ${skeleton.accent}`} />
      </div>
      <ProfileSectionsSkeleton />
    </div>
  );
}
