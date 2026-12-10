"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function FeedRetry({ label }: { label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <div className="empty" data-feed-state="unavailable">
    <span role="status">{label}</span>{" "}
    <button type="button" className="text-btn" disabled={pending} onClick={() => start(() => router.refresh())}>
      {pending ? "Retrying…" : "Retry"}
    </button>{" · "}<Link href="/lfg?game=arcade" prefetch={false}>Play a queue game</Link>
  </div>;
}
