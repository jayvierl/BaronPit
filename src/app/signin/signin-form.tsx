"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useHydrated } from "@/components/use-hydrated";
import { TERMS_VERSION, isAgeBand, type AgeBand } from "@/lib/account-policy";
import { hasDraftContinuation } from "@/lib/auth-draft";
import { postJson } from "@/lib/client";
import { CodeSignInForm } from "./code-signin-form";
import { AgeField, TermsField } from "./declaration";
import { DraftHelp } from "./draft-help";
import styles from "./signin.module.css";

type Step = "request" | "sent" | "code";

export function SignInForm({ returnTo, enrol, initialSignup, expired, accountId, knownAgeBand = null }: {
  returnTo: string; enrol: boolean; initialSignup: boolean; expired: boolean; accountId?: number; knownAgeBand?: AgeBand | null;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const path = returnTo.split(/[?#]/, 1)[0];
  const purpose = path === "/lfg" ? "Sign in to return to Duo Finder with your choices."
    : path === "/profile/edit" ? "Your link will take you back to the profile editor."
    : path.startsWith("/u/") ? "Your link will take you back to this community profile."
    : path.startsWith("/rooms/") ? "Your link will take you back to this room."
    : path.startsWith("/post/") ? "Your link will take you back to this discussion."
    : "Use a one-time email link or a six-digit code.";
  const [signup, setSignup] = useState(initialSignup);
  const [step, setStep] = useState<Step>("request");
  const [ageBand, setAgeBand] = useState<string>(knownAgeBand ?? "");
  const [accepted, setAccepted] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(expired ? "That link expired. Request a fresh one." : "");
  const sheet = useRef<HTMLDivElement>(null);
  const previous = useRef({ step, signup });

  useEffect(() => {
    if (previous.current.step === step && previous.current.signup === signup) return;
    previous.current = { step, signup };
    const form = sheet.current;
    if (!form) return;
    const emailField = form.querySelector<HTMLInputElement>("#signin-code-email");
    const selector = step === "sent" ? "[role=status][tabindex]"
      : step === "code" && emailField?.validity.valid ? "#signin-code"
      : "form :is(input, select):enabled";
    form.querySelector<HTMLElement>(selector)?.focus();
  }, [step, signup]);

  function switchStep(next: Step) {
    setError("");
    setStep(next);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!hydrated || busy || ((signup || enrol) && !isAgeBand(ageBand)) || (enrol && !accepted)) return;
    setBusy(true);
    setError("");
    try {
      const result = await postJson(enrol ? "/api/account/eligibility" : "/api/auth/request-link",
        enrol ? {accountId, ageBand, accepted, termsVersion: TERMS_VERSION} : {email, mode: signup ? "signup" : "signin", ageBand, next: returnTo});
      if (!result.ok) { setError(result.data.error); return; }
      if (enrol) { router.replace(returnTo); router.refresh(); return; }
      setStep("sent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const title = enrol ? "Community eligibility" : step === "sent" ? "Check your email"
    : step === "code" ? "Enter your sign-in code" : signup ? "Create your account" : "Sign in";
  return <div className={styles.sheet} ref={sheet}>
    <h1>{title}</h1>
    {!enrol && step === "request" && <p className={styles.purpose}>{purpose}</p>}
    {step === "code" && <p className={styles.purpose}>Enter the code from your email to continue in this browser.</p>}
    {!enrol && hasDraftContinuation(returnTo) && <DraftHelp destination={returnTo}/>}
    {error && <p role="alert" className="notice err">{error}</p>}
    {step === "request" && <>
      <form method="post" onSubmit={submit}>
        {(signup || enrol) && <AgeField value={ageBand} onChange={setAgeBand} locked={enrol && !!knownAgeBand}/>}
        {enrol && isAgeBand(ageBand) && <TermsField checked={accepted} onChange={setAccepted}/>}
        {!enrol && (!signup || isAgeBand(ageBand)) && <div className="field">
          <label htmlFor="email">Email address</label>
          <input id="email" type="email" autoComplete="email" required value={email} readOnly={busy}
            onChange={event => setEmail(event.target.value)} placeholder="you@example.com"/>
        </div>}
        {(!(signup || enrol) || isAgeBand(ageBand)) && <button type="submit" className="btn gold" disabled={!hydrated || busy || (enrol && !accepted)}>
          {busy ? (enrol ? "Saving…" : "Requesting link…") : enrol ? "Save and continue" : signup ? "Send my welcome link" : "Email me a sign-in link"}
        </button>}
      </form>
      {!enrol && <div className={styles.alternatives}>
        <button type="button" className="text-btn" disabled={!hydrated || busy} onClick={() => switchStep("code")}>I have a sign-in code</button>
        <button type="button" className="text-btn" disabled={!hydrated || busy} onClick={() => { setSignup(!signup); setError(""); }}>
          {signup ? "Already have an account? Sign in" : "New here? Create an account"}
        </button>
      </div>}
    </>}
    {step === "sent" && <>
      <p className={styles.purpose} role="status" tabIndex={-1}>
        {signup ? "Look for your welcome email at " : "If you have an account, look for an email at "}<strong>{email}</strong>.
        {" "}Your link and code expire in 15 minutes.
      </p>
      <button type="button" className="btn gold" onClick={() => switchStep("code")}>Enter the six-digit code</button>
      <div className={styles.alternatives}>
        <button type="button" className="text-btn" onClick={() => switchStep("request")}>Use another email or request a new link</button>
      </div>
    </>}
    {step === "code" && <CodeSignInForm email={email} onEmailChange={setEmail} onBack={() => switchStep("request")}/>}
    <noscript><p>Enable JavaScript to {enrol ? "confirm community eligibility" : "sign in"}.</p></noscript>
  </div>;
}
