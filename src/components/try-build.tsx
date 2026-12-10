"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/client";
import { signInHref } from "@/lib/signin-return";

export function TryBuild({champion,slug}: {champion:string;slug:string}) {
  const router = useRouter();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function save() {
    if (busy) return;
    setBusy(true);
    const result = await postJson("/api/account/build-trials",{action:"save",champion,slug});
    if (result.ok) router.push("/playbook?tab=builds&saved=" + result.data.id + "#saved-" + result.data.id);
    else if (result.status===401) router.push(signInHref("/builds?champ=" + encodeURIComponent(champion) + "#guide-" + slug));
    else setError(result.data.error);
    setBusy(false);
  }
  return <><button className="btn small" type="button" onClick={save} disabled={busy}>{busy ? "Saving…" : "Try this build"}</button>
    {error && <span role="alert">{error}</span>}</>;
}
