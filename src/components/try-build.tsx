"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/client";
import { signInHref } from "@/lib/signin-return";

export function TryBuild({champion,slug,initialId}: {champion:string;slug:string;initialId?:number}) {
  const router = useRouter();
  const [savedId,setSavedId] = useState<number | null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const playbookId = savedId ?? initialId;
  async function save() {
    if (busy || playbookId) return;
    setBusy(true);
    setError("");
    const result = await postJson("/api/account/build-trials",{action:"save",champion,slug});
    if (result.ok) {
      if (typeof result.data.id === "number") setSavedId(result.data.id);
      else setError("Your save couldn’t be confirmed.");
    }
    else if (result.status===401) router.push(signInHref("/builds?champ=" + encodeURIComponent(champion) + "#guide-" + slug));
    else setError(result.data.error);
    setBusy(false);
  }
  return <>
    <button className={playbookId ? "btn small secondary" : "btn small"} type="button"
      onClick={save} aria-disabled={Boolean(busy || playbookId)} aria-busy={busy}>
      {playbookId ? "Saved ✓" : busy ? "Saving…" : "Save to playbook"}
    </button>
    {playbookId && <span role="status" className="saved-feedback"><Link href={`/playbook?tab=builds&saved=${playbookId}#saved-${playbookId}`}>View playbook</Link></span>}
    {error && <span role="alert">{error}</span>}
  </>;
}
