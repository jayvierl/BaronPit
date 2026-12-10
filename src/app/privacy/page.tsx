import type { Metadata } from "next";
import { PRIVACY_EMAIL } from "@/lib/brand";

const PRIVACY_TITLE = "Privacy Policy";
const PRIVACY_DESCRIPTION = "What Baron Pit stores about your account, social content, Riot data and moderation records — and how to delete your account or ask a privacy question.";
export const metadata: Metadata = {
  title: PRIVACY_TITLE,
  description: PRIVACY_DESCRIPTION,
  alternates: { canonical: "/privacy" },
  openGraph: { title: PRIVACY_TITLE, description: PRIVACY_DESCRIPTION },
  twitter: { title: PRIVACY_TITLE, description: PRIVACY_DESCRIPTION },
};

export default function PrivacyPage() {
  return (
    <div style={{ maxWidth: 720, margin: "0 auto" }} className="card">
      <h1 className="page-title">Privacy Policy</h1>
      <p className="meta">Last updated: December 9, 2026</p>
      <h2 className="section">What we store</h2>
      <ul>
        <li><strong>Account:</strong> your sign-in email, display name, bio, picture choice, optional featured discussion or room, privately declared age band, and the terms version you accepted. Your public profile does not show your age group.</li>
        <li><strong>Social content:</strong> posts, comments, reactions, poll votes (from accounts and from signed-out browsers), follows, room memberships, endorsements, time-limited duo listings, structured duo requests, private choices about playing together again, and reports you make or receive. After an eligible duo session, both players must opt in before either sees that the other wants another game.</li>
        <li><strong>Riot data:</strong> when someone looks up a player, we replace their recent snapshot with up to 100 matches, current rank and top champion mastery. Public game views only show ranked Solo/Duo and Flex, normal Draft, Blind Pick, ARAM, Swiftplay and Quickplay. Social profiles use the newest 20-game sample. Looking up a match does not publish a post. Sharing a public match adds its selected scoreboard and source date to the conversation. You can withdraw your post. Copies already shared outside the site may remain. A separate rank record keeps at most one observation per day and ranked queue, with tier, division, LP, wins, losses and the time observed. Rank history starts when we first record a rank for that player.</li>
        <li><strong>Moderation records:</strong> filter scores, held/removed content, reports, and sanctions, kept so enforcement is consistent and appealable. When U.S. law requires preservation after a qualifying CyberTipline report, the one-year period runs from the completed submission. A legal hold can require longer retention. Designated responders handle urgent evidence.</li>
        <li><strong>Safety signals:</strong> sign-in and participation rate limits use time-limited counters. Staff keep restricted records of enforcement and appeals. We use these records to review abuse and correct mistakes.</li>
      </ul>
      <p>If you vote without signing in, this browser keeps a random voter cookie for up to 30 days so one browser counts once per poll; we store only a hash of it with your choice.</p>
      <h2 className="section">Your profile picture</h2>
      <p>Your saved picture appears alongside your name on your public profile, posts and replies. You can change it or return to your initials in Edit profile. Choosing a champion portrait or a linked League icon uses existing game artwork.</p>
      <p>When personal photo uploads are available, the editor prepares the crop on your device. On save, it sends the cropped image for private safety screening. A processor checks the submitted image and its display copy. Some pictures also need human review. Only an approved picture you select can appear publicly. Safety evidence can be retained when a report or legal hold requires it.</p>
      <p>Your followers can see your name on a discussion you repost. Undo removes the attribution from their feed. We retain the original share date so repeated reposts keep their place. Deleting your account deletes that record.</p>
      <h2 className="section">Queue games</h2>
      <p>Queue games keep recent rounds in this browser. Signed-in players can volunteer separately for a two-week play study.
        Until the study closes, we store your account reference, a consent identifier, and flags by game and UTC day for a visit, first move, finish,
        copied challenge or result link, shared-link arrival and first move, and a current-day puzzle start. Study records omit senders, positions, scores and links.
        Staff see aggregate counts. Withdraw in any game to delete your study records. The daily cleanup deletes participant records after day 28 of the study.</p>
      <h2 className="section">Private community tools</h2>
      <p>Either person in an accepted duo can check both recent Riot profiles. For up to 30 days from acceptance we keep the check time, coverage and timestamps of the first shared game and a later-day repeat within seven days. This record contains no match IDs or replay data.</p>
      <p>Your optional duo plan stores only your role, preferred partner role, play times, playstyle and chat preference. Only you can view or clear it in Duo Finder. Saving it never publishes a listing.</p>
      <p>Your Saved Duos list is private. Pinning someone sends no notification. Blocking someone removes the pin in both directions. Each partner in an accepted, scheduled session can download a calendar reminder. The event omits both players’ names and Riot IDs. Changes to a booking do not update a copy already imported into a calendar.</p>
      <p>Saved build editions, optional match references and reflections are private. Removing a saved build deletes its reflections. We count how many players return to attach a match or write a note using aggregate totals. Sharing a discussion creates a separate public post.</p>
      <p>Your playbook and thread notification settings are private. Activity shows replies to your posts and comments. You can watch all replies in a thread or mute it. Manage muted threads in Activity. Other players see the reply you mark helpful and any follow-up you choose to post publicly.</p>
      <p>Duo Finder participants can join a separate 28-day study on the pilot page. The research store keeps
        your account reference, consent version and consent date. The admin dashboard counts your listing, request and acceptance activity
        and counts first games, later-day repeat games and mutual queue-again choices only when both players volunteered before their request. Staff see aggregate totals.
        You can withdraw at any time. Consent expires after 28 days and the daily cleanup deletes the row.</p>
      <p>For a proposed NA duo evening, adults can volunteer one role and session time. Staff see counts. Withdraw on the pilot page. The daily cleanup removes expired choices. Verified Duo Finder study members may separately opt in to count their first eligible Suggested visit per UTC day and whether an available partner fit. Turning this off or leaving the study deletes those visit flags.</p>
      <p>The optional four-week community pilot records days of participation, grouped by activity, and your recruitment channel. The pilot page explains retention and how to withdraw. An enrolled player may also opt in once on a featured matchup. For up to 30 minutes in that tab, the pilot records the start time and whether they open another visible discussion or post a new visible question. The sample stores no page addresses or post IDs and is erased with the pilot records. A club or coaching interest submission is optional. We do not send this data to advertising services.</p>
      <p>We count visible public match discussions and replies to understand how often questions receive a response and people return to post. These totals include writers without linked Riot accounts. Private saves and email addresses are not displayed in these results. Day-seven visit measurements cover only the separate opt-in pilot.</p>
      <h2 className="section">What we don&apos;t do</h2>
      <ul>
        <li>No sale of personal data. No advertising trackers. No password storage — there are no passwords.</li>
        <li>Display names are pseudonymous by design; we never require your real name.</li>
      </ul>
      <h2 className="section">Drafts and reading progress on this device</h2>
      <p>If you start a post or reply before signing in, this browser can hold the draft while you use your email link. The app restores it once, for up to 30 minutes. Your email contains a sign-in link. Draft text stays in this browser until you submit it. Signing out clears saved sign-in drafts from the device.</p>
      <p>This browser remembers the last reply you read in up to 80 threads so it can mark new replies when you return. These markers contain IDs and reply timestamps and stay on this device. Clearing site data removes them.</p>
      <p>While you are signed in, this tab can remember an unfinished post for 30 minutes so you can visit another thread and return. Drafts belong to the account and room where you wrote them. Posting or discarding clears the draft. Signing out invalidates these drafts across tabs.</p>
      <h2 className="section">Your choices</h2>
      <p>In My submissions, you can withdraw a post or reply at any time. Other players lose access to that conversation branch immediately. We clear ordinary withdrawn text and attachments from the post record. We retain the original when needed for a safety case and keep a private receipt showing its status.</p>
      <p>You can unlink a Riot ID at any time from your profile, which removes its association with your account. To delete your account and social content, email <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a> from your account email. Some case records may need to be preserved to address ongoing abuse, review an appeal or meet a legal obligation. Contact us about a suspected under-13 account so we can review it and remove data as required.</p>
      <h2 className="section">Third parties</h2>
      <p>We use the Riot Games API for player data, Resend to deliver sign-in emails, and Vercel/Neon for hosting and database services. When managed text screening is enabled, OpenAI processes submitted text fields for moderation. The screening request excludes account IDs, age bands and account email addresses. Game data displayed here belongs to Riot Games and the players who generated it.</p>
    </div>
  );
}
