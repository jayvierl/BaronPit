import { hasTagTokens } from "@/lib/game-tags";
import { TaggedText } from "./game-tag";
import styles from "./thread.module.css";

export function TaggedDraftPreview({ body }: { body: string }) {
  if (!hasTagTokens(body)) return null;
  return <details className={styles.draftPreview}>
    <summary>Preview tagged text</summary>
    <div className="post-body"><TaggedText body={body}/></div>
  </details>;
}
