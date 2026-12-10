"use client";
import styles from "./build-playbook.module.css";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/client";

export function BuildReflection({id,games}: {id:number; games:{id:string; label:string}[]}) {
  const router=useRouter();
  const token=useRef("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [confirming,setConfirming]=useState(false);

  async function change(body:Record<string,unknown>) {
    setBusy(true);
    const result=await postJson("/api/account/build-trials",{...body,id});
    setBusy(false);
    if (!result.ok) { setMessage(result.data.error); return false; }
    setMessage(body.action==="remove" ? "Build removed." : "Reflection saved privately.");
    router.refresh();
    return true;
  }
  return <div>
    <details><summary>Add a private reflection</summary>
      <form onChange={()=>{token.current="";setMessage("");}} onSubmit={async event=>{
        event.preventDefault();
        if (busy) return;
        const form=event.currentTarget;
        const data=new FormData(form);
        token.current ||= crypto.randomUUID();
        if (await change({action:"reflect",submission:token.current,verdict:data.get("verdict"),note:data.get("note"),matchId:data.get("matchId") || null})) {
          token.current=""; form.reset();
        }
      }}>
        <fieldset disabled={busy} className={styles.form}>
          <label>Verdict <select name="verdict" defaultValue="note"><option value="note">Just a note or match</option><option value="again">Would run again</option><option value="change">Would change an item</option></select></label>
          {games.length>0 && <label>Recent game <select name="matchId" defaultValue=""><option value="">Skip attachment</option>{games.map(g=><option key={g.id} value={g.id}>{g.label}</option>)}</select></label>}
          <label>Private note <textarea name="note" maxLength={500} rows={2} placeholder="What worked, or what would you change?"/></label>
          <button className="btn small" type="submit">{busy ? "Saving…" : "Save reflection"}</button>
        </fieldset>
      </form>
    </details>
    {confirming ? <div>Remove this build and its private notes? <button className="text-btn" disabled={busy} onClick={()=>change({action:"remove"})}>Remove</button>
      <button className="text-btn" disabled={busy} onClick={()=>setConfirming(false)}>Cancel</button></div>
      : <button className="text-btn" onClick={()=>setConfirming(true)}>Remove saved build</button>}
    <span role="status" aria-live="polite">{message}</span>
  </div>;
}
