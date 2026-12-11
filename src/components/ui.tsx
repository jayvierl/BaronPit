import Image from "next/image";
import Link from "next/link";
import { publicAvatar, championAvatarArt, avatarImageUrl, isOfficialRiotIcon, type AvatarRef } from "@/lib/avatar";
import { playerDisplayTime } from "@/lib/player-display-time";
import { parseBodySegments } from "@/lib/game-tags";
import { GameTagChip } from "./game-tag";
import { WardMascot } from "./ward-mascot";

type AvatarProps = {
  name: string; hue: number; size?: number; imageUrl?: string; avatar?: AvatarRef; mascot?: boolean; emblem?: boolean;
};

function avatarInitials(name: string) {
  return name.trim().split(/\s+/, 2).map(word => Array.from(word)[0]).join("").toUpperCase() || "?";
}

export function Avatar({ name, hue, size = 40, imageUrl, avatar, mascot = false, emblem = false }: AvatarProps) {
  const ref = publicAvatar(avatar);
  const url = avatarImageUrl(ref) ?? (imageUrl && isOfficialRiotIcon(imageUrl) ? imageUrl : undefined);
  const officialIcon = url && isOfficialRiotIcon(url) ? url : undefined;
  const art = ref.kind === "champion" ? championAvatarArt(ref.id, true)
    : ref.kind === "upload" && url ? { backgroundImage: `url("${url}")` } : undefined;
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, background: `hsl(${hue} 16% 38%)`, fontSize: Math.round(size * 0.42) }}
      aria-hidden
    >
      {avatarInitials(name)}
      {emblem ? <Image unoptimized src="/baron-emblem-96.webp" alt="" width={size} height={size}/> : mascot ? <WardMascot compact size={size}/> : <>
        {officialIcon && <Image src={officialIcon} alt="" width={size} height={size}
          loading={imageUrl ? "eager" : "lazy"} fetchPriority={imageUrl ? "high" : undefined} />}
        {art && <span className="avatar-art" style={art} />}
      </>}
    </span>
  );
}

export function AvatarProfileLink({ userId, className, ...avatar }: Omit<AvatarProps, "imageUrl"> & {
  userId: number; className?: string;
}) {
  // The monogram is also the visible fallback while an image loads or if it fails.
  return <Link href={`/u/${userId}`} className={className} aria-label={`${avatarInitials(avatar.name)}, ${avatar.name}’s profile`}>
    <Avatar {...avatar} />
  </Link>;
}

export function timeAgo(iso: string, relativeDays = false): string {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return "now";
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (relativeDays || d < 30) return `${d}d`;
  return new Date(iso).toLocaleDateString("en-US", { month:"short", day:"numeric", year:"numeric", timeZone:"UTC" });
}

export { rankLabel } from "@/lib/rank";

export function PermalinkTime({ iso, context }: { iso: string; context: string }) {
  const stamp = playerDisplayTime(iso);
  return <><time className="time" dateTime={iso} title={stamp?.label} aria-label={stamp?.label} suppressHydrationWarning>{timeAgo(iso)}</time>
    <span className="sr-only"> · {context}</span></>;
}

/** Only the official game news site is linked automatically. Other URLs stay as text. */
const officialNewsLink = /^https:\/\/www\.leagueoflegends\.com\/[a-z-]+\/news\/[a-z0-9-]+(?:\/[a-z0-9-]+)*\/?$/i;

export function RichBody({ body, threadHref, threadLinkClassName }: { body: string; threadHref?: string; threadLinkClassName?: string }) {
  // Champion/item tag tokens render as chips; the text between them keeps
  // the existing hashtag / official-link treatment.
  const segments = parseBodySegments(body);
  // All prose opens the same thread. Keep one keyboard stop for it even if
  // hashtags or the official news link split the text into several segments.
  // Tag chips are interactive themselves, so they are never wrapped in the
  // thread link and always stay reachable.
  let proseLinked = false;
  const nodes = [];
  for (const [index, segment] of segments.entries()) {
    if (segment.type === "tag") {
      nodes.push(<GameTagChip key={index} tag={segment.tag} />);
      continue;
    }
    const parts = segment.text.split(/(https?:\/\/[^\s]+|#[\p{L}\p{N}_]+)/gu);
    for (const [i, part] of parts.entries()) {
      const key = `${index}:${i}`;
      if (part.startsWith("#")) {
        nodes.push(<a key={key} className="tag" href={`/search?q=${encodeURIComponent(part)}`}>{part}</a>);
      } else if (officialNewsLink.test(part)) {
        nodes.push(<a key={key} href={part} rel="noopener noreferrer" target="_blank">leagueoflegends.com ↗</a>);
      } else if (threadHref && part.trim()) {
        const tabIndex = proseLinked ? -1 : undefined;
        proseLinked = true;
        nodes.push(<Link key={key} href={threadHref} prefetch={false}
          className={threadLinkClassName} tabIndex={tabIndex}>{part}</Link>);
      } else {
        nodes.push(part);
      }
    }
  }
  return <p className="post-body">{nodes}</p>;
}
