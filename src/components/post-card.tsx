"use client";

import { previouslyExpanded } from "./feed-reading-position";

import { tagExcerpt } from "@/lib/tag-excerpt";
import { signInHref } from "@/lib/signin-return";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PostView, CommentView } from "@/lib/social";
import type { AvatarIdentity } from "@/lib/author-identity";
import { REACTION_EMOJIS } from "@/lib/pure";
import { buildThreadReturn } from "@/lib/build-sharing";
import { clipLink } from "@/lib/clip-link";
import { projectMatchContext } from "@/lib/match-context";
import { PATCH_NOTES_INDEX, publicPatch } from "@/lib/patch-notes";
import { readSearchReturn, withSearchReturn } from "@/lib/search-scopes";
import { playerDisplayTime } from "@/lib/player-display-time";
import { AvatarProfileLink, PermalinkTime, RichBody, timeAgo } from "./ui";
import { BuildAttachment } from "./build-attachment";
import { MatchCard } from "./match-card";
import { MatchDiscussionPreview } from "./match-discussion-preview";
import { PostLibraryActions } from "./discussion-library-actions";
import { RepostControl } from "./repost-control";
import { QuoteControl } from "./quote-control";
import { QuotePreview } from "./quote-preview";
import { WithdrawSubmission } from "./withdraw-submission";
import { CommentSection } from "./comment-section";
import { ActionFeedback, usePostAction } from "./post-action";
import { SafetyReport } from "./safety-report";
import { dailyCallBreakdownState, dailyCallVoteNote } from "@/lib/daily-call-breakdown";
import { LocalTime } from "./local-time";
import { RankBadge } from "./rank-badge";
import { WinStreak } from "./win-streak";
import { ThreadIcon } from "./thread-icon";
import styles from "./thread.module.css";

const reactionNames: Record<string, string> = { "🔥": "Fire", "❤️": "Like", "👏": "Applause", "🎯": "On target", "💜": "Purple heart", GG: "Good game" };

function closeDisclosure(event: KeyboardEvent<HTMLDetailsElement>) {
  if (event.key !== "Escape" || !event.currentTarget.open) return;
  event.stopPropagation();
  event.currentTarget.open = false;
  event.currentTarget.querySelector("summary")?.focus();
}

export function PostCard({
  post,
  patch,
  signedIn,
  viewerId,
  threadPage = false,
  initialComments,
  viewerIdentity,
  fromMatch,
  fromBuild,
  fromSearch,
}: {
  post: PostView;
  patch: string;
  signedIn: boolean;
  viewerId?: number | null;
  threadPage?: boolean;
  initialComments?: CommentView[] | null;
  viewerIdentity?: AvatarIdentity | null;
  fromMatch?: string;
  fromBuild?: string;
  fromSearch?: string;
}) {
  const router = useRouter();
  const d = post.data;
  const buildSource = post.kind === "build" ? buildThreadReturn(fromBuild, d.champion, d.items, post.roomSlug) : null;
  const threadPath = `/post/${post.id}${buildSource ? `?${new URLSearchParams({ fromBuild: buildSource.href })}` : ""}`;
  const threadHref = withSearchReturn(threadPath, readSearchReturn(fromSearch));
  const visible = post.status === "visible";
  const [withdrawn,setWithdrawn] = useState(false);
  const [reactions, setReactions] = useState(post.reactions);
  const [mine, setMine] = useState<string[]>(post.myReactions);
  const [inlineReplies, setInlineReplies] = useState(false);
  const showComments = visible && (threadPage || inlineReplies);
  const [replyVisit, setReplyVisit] = useState(threadPage ? 1 : 0);
  useEffect(() => {
    if (threadPage || !previouslyExpanded(viewerId ?? null, post.id)) return;
    const frame = requestAnimationFrame(() => { setInlineReplies(true); setReplyVisit(v => Math.max(1, v)); });
    return () => cancelAnimationFrame(frame);
  }, [threadPage, viewerId, post.id]);
  const reactionPicker = useRef<HTMLDetailsElement>(null);
  const [replySnapshot, setReplySnapshot] = useState<{ postId: number; viewerId?: number | null; baseline: number; count: number } | null>(null);
  const recordReplyCount = useCallback((count: number) => {
    setReplySnapshot({ postId: post.id, viewerId, baseline: post.commentCount, count });
  }, [post.id, viewerId, post.commentCount]);
  const action = usePostAction();
  const [myVote, setMyVote] = useState(post.myVote);
  const [pollResults, setPollResults] = useState(post.pollResults);
  const [elapsedCutoff, setElapsedCutoff] = useState<string | null>(null);
  const callCutoff = post.dailyCall?.closesAt;
  const callClosed = !!post.dailyCall && (post.dailyCall.closed || elapsedCutoff === callCutoff);
  useEffect(() => {
    if (!callCutoff || post.dailyCall?.closed) return;
    const timer = window.setTimeout(() => {
      setElapsedCutoff(callCutoff);
      router.refresh();
    }, Math.max(0, Date.parse(callCutoff) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [callCutoff, post.dailyCall?.closed, router]);

  const react = async (emoji: string) => {
    if (!signedIn) {
      router.push(signInHref(threadHref));
      return;
    }
    const active = !mine.includes(emoji);
    const result = await action.send("/api/social/react", { kind: "post", targetId: post.id, emoji, active });
    if (!result) return;
    const next = typeof result.active === "boolean" ? result.active : active;
    if (mine.includes(emoji) === next) return;
    setMine((current) => (next ? [...current, emoji] : current.filter((e) => e !== emoji)));
    setReactions((current) => ({ ...current, [emoji]: Math.max(0, (current[emoji] ?? 0) + (next ? 1 : -1)) }));
  };
  const vote = async (idx: number) => {
    // Guests vote directly: the server records the vote against the signed
    // guest cookie and returns the same recorded/closed/unavailable result
    // as an account vote, so the optimistic update below is shared.
    if (callClosed || myVote === idx) return;
    if (!(await action.send("/api/social/vote", { postId: post.id, optionIdx: idx }))) {
      if (callCutoff) router.refresh();
      return;
    }
    setPollResults(
      (counts) => counts?.map((n, i) => Math.max(0, n + Number(i === idx) - Number(i === myVote))) ?? null,
    );
    setMyVote(idx);
  };

  const [rankLabel, main] = post.authorFlair?.split(" · ", 2) ?? [];
  const flair = rankLabel && <><RankBadge tier={post.authorTier}>{rankLabel}</RankBadge>{main && ` · ${main}`}</>;
  const matchContext = post.kind === "card" ? projectMatchContext(d.matchContext) : null;
  const destination = post.kind === "clip" && post.status === "visible" ? clipLink(d.url) : null;
  const likeCount = reactions["❤️"] ?? 0;
  const replyCount = replySnapshot?.postId === post.id && replySnapshot.viewerId === viewerId && replySnapshot.baseline === post.commentCount
    ? replySnapshot.count : post.commentCount;
  const otherReactionCount = REACTION_EMOJIS.reduce((n, emoji) => emoji === "❤️" ? n : n + (reactions[emoji] ?? 0), 0);
  const shownResults = post.dailyCall?.closed ? post.pollResults : pollResults;
  const pollTotal = shownResults?.reduce((a, b) => a + b, 0) ?? 0;
  const showPercentages = pollTotal > 0 && (myVote !== null || callClosed);
  const callBreakdown = post.dailyCall?.breakdown ?? null;
  const breakdownState = dailyCallBreakdownState({ closed: callClosed, totalVotes: pollTotal, breakdown: callBreakdown });
  // Daily Call posts store their title as the body's first line
  // ("<title>\n<scenario>"); render it as a heading so it does not run
  // into the body text. Other posts keep their body exactly as written.
  const callPost = !!post.dailyCall || typeof d.dailyCallPayoff === "string";
  const bodyBreak = callPost ? post.body.indexOf("\n") : -1;
  const callHeading = bodyBreak > 0 ? post.body.slice(0, bodyBreak) : null;
  const callRest = callHeading !== null ? post.body.slice(bodyBreak + 1) : null;

  if (withdrawn) return <p role="status">You withdrew this post. <a href="/me#submissions">View my submissions</a></p>;
  return (
    <article data-feed-post={post.id} className={`thread-post ${styles.post}${threadPage ? ` ${styles.detailPost}` : ""}${post.dailyCall ? ` ${styles.dailyCallPost}` : ""}`} aria-label={`Post by ${post.authorName}`}>
      <div className="thread-rail">
        <AvatarProfileLink userId={post.authorId} className={styles.avatarLink}
          name={post.authorName} hue={post.authorHue} avatar={post.authorAvatar} size={44} emblem={post.systemPublisher && post.dailyCallPayoffFor == null} mascot={post.dailyCallPayoffFor != null} />
        {showComments && <span className="line" aria-hidden="true" />}
      </div>
      <div className="thread-main">
        {post.dailyCall && <p className={styles.callEyebrow}>Daily Call</p>}
        {post.repostedBy && <div className={styles.attribution}>
          <Link href={`/u/${post.repostedBy.id}`}>{post.repostedBy.name}</Link> reposted{" "}
          <Link href={threadHref} prefetch={false}>this {post.kind === "build" ? "build" : "discussion"}</Link>
        </div>}
        <header className={`thread-head ${styles.byline}`}>
          <div className={styles.bylineText}>
            <Link className="post-author" href={`/u/${post.authorId}`}>
              {post.authorName}
            </Link>
            {post.roomName && post.roomSlug && <span className={styles.topic}>
              <span aria-hidden="true">›</span> <Link href={`/rooms/${post.roomSlug}`}>{post.roomName}</Link>
            </span>}
            {threadPage
              ? <span className={styles.permalink}><time className="time" dateTime={post.createdAt} title={playerDisplayTime(post.createdAt)?.label} suppressHydrationWarning>{timeAgo(post.createdAt)}</time></span>
              : <Link className={styles.permalink} href={threadHref} prefetch={false}>
                  <PermalinkTime iso={post.createdAt} context={`Open thread by ${post.authorName}`} />
                </Link>}
          </div>
          <details className={styles.options} onKeyDown={closeDisclosure}>
            <summary aria-label="Post options" title="Post options"><ThreadIcon name="more" /></summary>
            <div className={styles.optionsPanel}>
              <small>Posted <time dateTime={post.createdAt}>{playerDisplayTime(post.createdAt)?.label}</time></small>
              {post.authorFlair && (post.authorStatsHref
                ? <Link href={post.authorStatsHref} prefetch={false} className={styles.flairLink}
                    aria-label={`View ${post.authorName}’s verified Riot stats, ${post.authorFlair}`}>{flair}</Link>
                : <span>{flair}</span>)}
              <WinStreak wins={post.authorWinStreak}/>
              {visible && <>
                <details ref={reactionPicker}
                  onBlur={event => {
                    if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
                  }}
                  onKeyDown={closeDisclosure}>
                  <summary title="More reactions" aria-label={`More reactions, ${otherReactionCount} total`}>
                    More reactions{otherReactionCount > 0 && <span className={styles.count}>{otherReactionCount}</span>}
                  </summary>
                  <div className={styles.choices} role="group" aria-label="Choose a reaction">
                    {REACTION_EMOJIS.filter(e => e !== "❤️").map(e => (
                      <button key={e} type="button" className={`action-btn${mine.includes(e) ? " mine" : ""}`}
                        disabled={action.busy} aria-pressed={mine.includes(e)} title={reactionNames[e] ?? e}
                        aria-label={`${reactionNames[e] ?? e}, ${reactions[e] ?? 0} reactions`} onClick={() => {
                          if (reactionPicker.current) {
                            reactionPicker.current.open = false;
                            reactionPicker.current.querySelector("summary")?.focus();
                          }
                          void react(e);
                        }}>
                        <span aria-hidden="true">{e}</span>{reactions[e] || ""}
                      </button>
                    ))}
                  </div>
                </details>
                {post.canQuote && <QuoteControl original={{ postId:post.id, author:post.authorName, body:tagExcerpt(post.body, 180), room:post.roomName }}
                  signedIn={signedIn} viewerId={viewerId}/>}
              </>}
              {visible && signedIn && viewerId === post.authorId &&
                <button type="button" className="text-btn" disabled={action.busy} onClick={async () => {
                  if (await action.send("/api/social/reply-policy", {postId:post.id, closed:!post.repliesClosed})) router.refresh();
                }}>{post.repliesClosed ? "Reopen replies" : "Close replies"}</button>}
              {signedIn && viewerId === post.authorId
                ? <WithdrawSubmission kind="post" id={post.id} onWithdraw={() => setWithdrawn(true)} />
                : <SafetyReport kind="post" targetId={post.id} />}
            </div>
          </details>
        </header>
        {(d.briefing === true || post.status === "held") && (
          <div className={styles.context}>
            {d.briefing === true && <span>Automated patch update</span>}
            {post.status === "held" && <strong>Awaiting moderator review</strong>}
          </div>
        )}
        {callHeading !== null ? <>
          <p className={styles.callTitle}>{threadPage ? callHeading
            : <Link className={styles.bodyLink} href={threadHref} prefetch={false}>{callHeading}</Link>}</p>
          {callRest && <RichBody body={callRest} threadHref={threadPage ? undefined : threadHref} threadLinkClassName={styles.bodyLink}/>}
        </> : post.body && <RichBody body={post.body} threadHref={threadPage ? undefined : threadHref} threadLinkClassName={styles.bodyLink}/>}
        {post.quote && <QuotePreview original={post.quote.original}/>}
        {post.dailyCallPayoffFor && <p className={styles.discussionLinks}>
          <Link href={`/post/${post.dailyCallPayoffFor}`} prefetch={false}>Read the original Daily Call</Link>
        </p>}
        {post.kind === "build" && <BuildAttachment post={post} patch={patch} canReconfirm={visible && viewerId === post.authorId}/>}

        {d.briefing === true && typeof d.notesUrl === "string" && (
          <p><a href={d.notesUrl} rel="noopener noreferrer" target="_blank">
            {d.notesUrl === PATCH_NOTES_INDEX ? "Browse Riot’s official patch notes" : `Read Riot’s patch ${publicPatch(d.patch)} notes`}
          </a></p>
        )}

        {post.kind === "poll" && Array.isArray(d.options) && (
          <div className={styles.ballot}>
            {(d.options as string[]).map((opt, i) => {
              const n = shownResults?.[i] ?? 0;
              const pct = pollTotal ? Math.round(n * 100 / pollTotal) : 0;
              if (!visible) return <p key={i} className="meta">{opt}</p>;
              const outcome = <>
                {showPercentages && <span className={styles.pollFill} style={{ width: `${pct}%` }} aria-hidden="true" />}
                <span>{opt}{myVote === i && <><span aria-hidden="true"> ✓</span>{callClosed && <span className="sr-only"> · Your vote</span>}</>}</span>
                {showPercentages && <span className={styles.percent}>{pct}%<span className="sr-only"> ({n} of {pollTotal} {pollTotal === 1 ? "vote" : "votes"})</span></span>}
              </>;
              return callClosed ? <div key={i} className="poll-option">{outcome}</div> : (
                <button key={i} type="button" disabled={action.busy} aria-pressed={myVote === i}
                  className="poll-option" onClick={() => vote(i)}>{outcome}</button>
              );
            })}
            {visible && <div className={styles.tally}>
              {!post.dailyCall && d.call === true && <span>Make the Call</span>}
              {pollTotal > 0 ? <details>
                <summary title="See vote totals">{pollTotal} {pollTotal === 1 ? "vote" : "votes"}</summary>
                <ul aria-label="Vote totals">
                  {(d.options as string[]).map((option, i) => {
                    const n = shownResults?.[i] ?? 0;
                    return <li key={i}>{option} — {n} {n === 1 ? "vote" : "votes"} ({Math.round(n * 100 / pollTotal)}%)</li>;
                  })}
                </ul>
              </details> : <span>{dailyCallVoteNote(callClosed, pollTotal)}</span>}
              {callCutoff && <span>{callClosed
                ? post.dailyCall?.finalized ? "Final tally" : "Voting closed. Tally pending."
                : <>Vote until <LocalTime iso={callCutoff} format={{month: "short", day: "numeric", hour: "numeric", minute: "2-digit"}} /></>}</span>}
              {!signedIn && myVote !== null && !callClosed && (
                <span>Counted as a guest vote. <Link href={signInHref(threadHref)}>Sign in</Link> on this
                  browser and vote to replace it — it still counts just once.</span>
              )}
            </div>}
          </div>
        )}

        {post.dailyCall && breakdownState === "published" && callBreakdown && (
          <div className={styles.breakdown}>
            <p className={styles.breakdownTitle}>The breakdown</p>
            <p><strong>When two options make sense.</strong> {callBreakdown.when}</p>
            <p><strong>What can go wrong.</strong> {callBreakdown.risk}</p>
            <p><strong>What changes the call.</strong> {callBreakdown.changes}</p>
          </div>
        )}
        {post.dailyCall && breakdownState === "unpublished" && (
          <p className={styles.breakdownNote}>The breakdown hasn’t been published yet.</p>
        )}

        {post.kind === "card" && (matchContext
          ? <MatchDiscussionPreview match={matchContext} fromMatch={fromMatch} postId={post.id}/>
          : <MatchCard data={d} patch={patch} itemPatch={post.itemPatch} itemDetails={post.itemDetails} />)}

        {destination && (
          <a className={styles.clip} href={destination.href} target="_blank" rel="noopener noreferrer nofollow ugc">
            <span className={styles.play} aria-hidden="true">▶</span>
            <span>Watch clip on {destination.hostname.replace(/^www\./, "")}</span>
            <span aria-hidden="true">↗</span>
          </a>
        )}
        {visible && !threadPage && (post.kind === "build" || matchContext || post.isQuestion || post.lastReplyId) && <div className={styles.discussionLinks}>
          {post.kind === "build" && <Link href={threadHref} prefetch={false}>{d.swap ? "Discuss this swap" : "Discuss this build"} →</Link>}
          {matchContext && !post.isQuestion && <Link href={threadHref} prefetch={false}>View discussion →</Link>}
          {post.isQuestion && <Link href={threadHref} prefetch={false}>Discuss this decision →</Link>}
          {post.lastReplyId && post.lastReplyAt && <Link href={`${threadHref}#reply-${post.lastReplyId}`} prefetch={false}>Latest player reply{" "}
            <time dateTime={post.lastReplyAt} suppressHydrationWarning>{timeAgo(post.lastReplyAt)}</time>
          </Link>}
        </div>}
        {visible && <ActionFeedback error={action.error} />}
        {visible && <div className={styles.tools} role="group" aria-label="Post actions">
          <button type="button" className={`action-btn${mine.includes("❤️") ? " mine" : ""}`}
            aria-label={`Like, ${likeCount} ${likeCount === 1 ? "like" : "likes"}`} title="Like" aria-pressed={mine.includes("❤️")}
            disabled={action.busy} onClick={() => react("❤️")}>
            <ThreadIcon name="heart" filled={mine.includes("❤️")} />{likeCount > 0 && <span className={styles.count}>{likeCount}</span>}
          </button>
          {threadPage
            ? <a href={`#replies-${post.id}`} className="action-btn" title="Replies"
                aria-label={`Jump to replies, ${replyCount} ${replyCount === 1 ? "reply" : "replies"}`}>
                <ThreadIcon name="reply" />{replyCount > 0 && <span className={styles.count}>{replyCount}</span>}
              </a>
            : <button type="button" className="action-btn"
                onClick={() => { if (!inlineReplies) setReplyVisit(n => n + 1); setInlineReplies(open => !open); }}
                aria-expanded={showComments} aria-controls={`thread-replies-${post.id}`} title="Replies"
                aria-label={`${showComments ? "Hide" : "Show"} replies, ${replyCount} ${replyCount === 1 ? "reply" : "replies"}`}>
                <ThreadIcon name="reply" />{replyCount > 0 && <span className={styles.count}>{replyCount}</span>}
              </button>}
          {post.canRepost && <RepostControl key={String(post.myRepost)} postId={post.id} initial={post.myRepost === true} signedIn={signedIn}/>}
          <PostLibraryActions postId={post.id} signedIn={signedIn}/>
        </div>}

      </div>
      {visible && <div id={`thread-replies-${post.id}`} className={styles.replyPanel} hidden={!showComments}>
          {replyVisit > 0 && <CommentSection
            key={viewerId ?? "guest"}
            active={showComments}
            visit={replyVisit}
            threadPage={threadPage}
            initialComments={initialComments}
            postId={post.id}
            topic={post.kind === "build" && typeof d.champion === "string" ? d.champion + " build" : matchContext ? matchContext.champion + " match" : post.roomName ?? undefined}
            signedIn={signedIn}
            viewerId={viewerId}
            viewerIdentity={viewerIdentity}
            onReplyCount={recordReplyCount}
            matchContext={matchContext}
            decisionQuestion={post.isQuestion}
            repliesClosed={post.repliesClosed}
            allowOneFix={post.kind === "card"}
          />}
      </div>}
    </article>
  );
}
