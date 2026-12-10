"use client";
import { hasDraftContinuation } from "@/lib/auth-draft";
import { DraftHelp } from "./draft-help";
import { postJson } from "@/lib/client";
import { useHydrated } from "@/components/use-hydrated";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { TERMS_VERSION, isAgeBand, type AgeBand } from "@/lib/account-policy";
import { AgeField, TermsField } from "./declaration";
import { CodeSignInForm } from "./code-signin-form";
import styles from "./signin.module.css";

export function SignInForm({ returnTo, enrol, initialSignup, initialCode = false, expired, accountId, knownAgeBand = null }: {
  returnTo: string; enrol: boolean; initialSignup: boolean; initialCode?: boolean; expired: boolean; accountId?: number; knownAgeBand?: AgeBand | null;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const path = returnTo.split(/[?#]/, 1)[0];
  const purpose = path === "/lfg" ? "Sign in to return to Duo Finder with your choices."
    : path === "/profile/edit" ? "After sign-in, you’ll return to the profile editor."
    : path.startsWith("/u/") ? "After sign-in, you’ll return to this community profile."
    : path.startsWith("/rooms/") ? "After sign-in, you’ll return to this room."
    : path.startsWith("/post/") ? "After sign-in, you’ll return to this discussion."
    : "We’ll email you a one-time link and a six-digit code. Use whichever works for you.";
  const [signup,setSignup] = useState(initialSignup);
  const [ageBand,setAgeBand] = useState<string>(knownAgeBand ?? "");
  const [accepted,setAccepted] = useState(false);
  const [email,setEmail] = useState("");
  const [busy,setBusy] = useState(false);
  const [step,setStep] = useState<"request" | "sent" | "code">(initialCode ? "code" : "request");
  const [attempt,setAttempt] = useState(0);
  const emailInput = useRef<HTMLInputElement>(null);
  const restoreFocus = useRef(false);
  const [error,setError] = useState(expired ? "That link expired. Request a fresh one." : "");
  useEffect(() => {
    if (step === "request" && restoreFocus.current) {
      emailInput.current?.focus();
      restoreFocus.current = false;
    }
  }, [step]);
  function requestAgain(address: string) {
    setEmail(address);
    setAttempt(0);
    setError("");
    restoreFocus.current = true;
    setStep("request");
  }
  async function requestEmail() {
    if (!hydrated || busy || ((signup || enrol) && !isAgeBand(ageBand)) || (enrol && !accepted)) return;
    const address = (emailInput.current?.value ?? email).trim();
    setEmail(address);
    setBusy(true); setError("");
    try {
      const result = await postJson(enrol ? "/api/account/eligibility" : "/api/auth/request-link",
        enrol ? {accountId,ageBand,accepted,termsVersion:TERMS_VERSION} : {email:address,mode:signup ? "signup" : "signin",ageBand,next:returnTo});
      if (!result.ok) { setError(result.data.error); return; }
      if (enrol) { router.replace(returnTo); router.refresh(); return; }
      setAttempt(n => n + 1);
      setStep("sent");
    } catch (err) { setError(err instanceof Error ? err.message : "Check your connection and try again."); }
    finally { setBusy(false); }
  }
  return <div className={styles.sheet}>
    <h1>{enrol ? "Community eligibility" : step === "sent" ? "Check your email" : step === "code" ? "Enter your sign-in code" : signup ? "Create your account" : "Sign in"}</h1>
    {!enrol && step === "request" && <p className={styles.purpose}>{purpose}</p>}
    {!enrol && hasDraftContinuation(returnTo) && <DraftHelp destination={returnTo}/>}
    {error && <p role="alert" className="notice err">{error}</p>}
    {step === "request" ? <>
      <form method="post" onSubmit={event => { event.preventDefault(); void requestEmail(); }}>
        {(signup || enrol) && <AgeField value={ageBand} onChange={setAgeBand} locked={enrol && !!knownAgeBand}/>}
        {enrol && isAgeBand(ageBand) && <TermsField checked={accepted} onChange={setAccepted}/>}
        {!enrol && (!signup || isAgeBand(ageBand)) && <div className="field"><label htmlFor="email">Email address</label>
          <input ref={emailInput} id="email" disabled={busy} type="email" autoComplete="email" required defaultValue={email} placeholder="you@example.com"/>
        </div>}
        {(!(signup || enrol) || isAgeBand(ageBand)) && <button type="submit" className="btn gold" disabled={!hydrated || busy || (enrol && !accepted)}>
          {busy ? "Working…" : enrol ? "Save and continue" : signup ? "Send my welcome link" : "Email me a sign-in link"}</button>}
      </form>
      {!enrol && <div className={styles.actions}>
        <button className="text-btn" type="button" disabled={!hydrated || busy} onClick={() => { setEmail((emailInput.current?.value ?? email).trim()); setError(""); setStep("code"); }}>
          Have a code? Sign in with it instead</button>
        <button className="text-btn" type="button" disabled={!hydrated || busy} onClick={() => { setEmail((emailInput.current?.value ?? email).trim()); setSignup(!signup); setError(""); }}>
          {signup ? "Already have an account? Sign in" : "New here? Create an account"}</button>
      </div>}
    </> : <>
      <p className={styles.purpose}>{step === "sent"
        ? <>If <strong>{email}</strong> can receive a sign-in email, open its link or enter its code here within 15 minutes.</>
        : "Use the email address and six-digit code from your sign-in email."}</p>
      {step === "sent" && attempt > 1 && <p role="status" className="meta">Another email was requested. Check your inbox or spam folder.</p>}
      <CodeSignInForm key={attempt} initialEmail={email} suggestedAgeBand={signup && step === "sent" && isAgeBand(ageBand) ? ageBand : undefined}
        emailRequested={step === "sent"} requesting={busy}
        onBack={requestAgain} onResend={requestEmail}/>
    </>}
    <noscript><p>Enable JavaScript to {enrol ? "confirm community eligibility" : "sign in"}.</p></noscript>
  </div>;
}
