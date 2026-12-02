import profileStyles from "./profile.module.css";
import skeleton from "./skeleton.module.css";

/**
 * Placeholder for everything below the profile header (summary, match
 * history, champion summary) while a lookup streams in. Purely visual:
 * aria-hidden, with the accessible loading status carried by the shell
 * that renders it.
 */
export function ProfileSectionsSkeleton() {
  return (
    <div aria-hidden="true">
      <div className={`${skeleton.bar} ${skeleton.summary} ${skeleton.pulse}`} />
      <div className={profileStyles.layout}>
        <div className={profileStyles.railCell}>
          <div className={`${skeleton.bar} ${skeleton.railBar} ${skeleton.pulse}`} />
          <div className={`${skeleton.bar} ${skeleton.railBar} ${skeleton.pulse}`} />
          <div className={`${skeleton.bar} ${skeleton.railBar} ${skeleton.railBarShort} ${skeleton.pulse}`} />
        </div>
        <div className={`${profileStyles.historyCell} ${skeleton.rows}`}>
          {[0, 1, 2, 3, 4].map(row => (
            <div key={row} className={skeleton.row}>
              <div className={`${skeleton.bar} ${skeleton.rowIcon} ${skeleton.pulse}`} />
              <div className={`${skeleton.bar} ${skeleton.rowMain} ${skeleton.pulse}`} />
              <div className={`${skeleton.bar} ${skeleton.rowSide} ${skeleton.pulse}`} />
            </div>
          ))}
        </div>
        <div className={profileStyles.summaryCell}>
          <div className={`${skeleton.bar} ${skeleton.card} ${skeleton.pulse}`} />
        </div>
      </div>
    </div>
  );
}
