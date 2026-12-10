"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./signin.module.css";
import { useHydrated } from "@/components/use-hydrated";
import { postJson } from "@/lib/client";
import { safeReturnTo } from "@/lib/signin-return";
import { TERMS_VERSION, isAgeBand, type AgeBand } from "@/lib/account-policy";
import { AgeField, TermsField } from "./declaration";

/**
 * The stay-in-this-browser alternative to the emailed link: email + the
 * 6-digit code from the same message. Mirrors the link confirm page — inspect
 * first (which validates the code), then confirm with consent when required.
 */
export function CodeSignInForm({ initialEmail, suggestedAgeBand, emailRequested, requesting, onBack, onResend }: {
  initialEmail: string; suggestedAgeBand?: AgeBand; emailRequested: boolean; requesting: boolean;
  onBack: (email: string) => void; onResend: () => Promise<void>;
}) {
  const hydrated = useHydrated();
  const emailInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  const consentHeading = useRef<HTMLParagraphElement>(null);
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [needsConsent, setNeedsConsent] = useState<boolean | null>(null);
  const [knownBand, setKnownBand] = useState<string | null>(null);
  const [ageBand, setAgeBand] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const disabled = !hydrated || busy || requesting;
  useEffect(() => {
    if (needsConsent) consentHeading.current?.focus();
    else if (emailRequested || initialEmail) codeInput.current?.focus();
    else emailInput.current?.focus();
  }, [emailRequested, initialEmail, needsConsent]);

  function retryCode(message: string) {
    setError(message);
    setNeedsConsent(null);
    requestAnimationFrame(() => { codeInput.current?.focus(); codeInput.current?.select(); });
  }

  async function confirm(band: string, termsAccepted: boolean) {
    const result = await postJson("/api/auth/verify-code", {
      action: "confirm", email, code, ageBand: band, accepted: termsAccepted, termsVersion: TERMS_VERSION,
    });
    if (!result.ok) {
      if (result.status === 409) {
        // Consent state changed since inspect; ask again on this form.
        setNeedsConsent(true);
        setAccepted(false);
        setError(result.data.error);
      } else {
        retryCode(result.data.error);
      }
      return;
    }
    window.location.replace(safeReturnTo(typeof result.data.returnTo === "string" ? result.data.returnTo : "/me"));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (disabled) return;
    setBusy(true);
    setError("");
    try {
      if (needsConsent === null) {
        const info = await postJson("/api/auth/verify-code", { action: "inspect", email, code });
        if (!info.ok) { retryCode(info.data.error); return; }
        const band = typeof info.data.ageBand === "string" && isAgeBand(info.data.ageBand) ? info.data.ageBand : null;
        if (info.data.needsConsent !== true) {
          await confirm(band ?? "", false);
          return;
        }
        setKnownBand(band);
        setAgeBand(band ?? suggestedAgeBand ?? "");
        setNeedsConsent(true);
        return;
      }
      await confirm(ageBand, accepted);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form method="post" onSubmit={submit}>
      {error && <p id="code-error" role="alert" className="notice err">{error}</p>}
      {needsConsent === null ? (
        <>
          {!emailRequested && <div className="field">
            <label htmlFor="signin-code-email">Email address</label>
            <input ref={emailInput} id="signin-code-email" readOnly={disabled} type="email" autoComplete="email" required value={email}
              onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          </div>}
          <div className="field">
            <label htmlFor="signin-code">6-digit code from the email</label>
            <input ref={codeInput} id="signin-code" readOnly={disabled} type="text" inputMode="numeric" autoComplete="one-time-code" required
              pattern="[0-9]{6}" value={code} aria-describedby={error ? "code-hint code-error" : "code-hint"}
              onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(""); }}
              placeholder="123456" className={styles.code} />
            <span className="meta" id="code-hint">Use the newest email. You can paste all six digits.</span>
          </div>
          <button type="submit" className="btn gold" disabled={disabled || code.length !== 6}>
            {busy ? "Checking…" : "Sign in with code"}
          </button>
        </>
      ) : (
        <>
          <p ref={consentHeading} tabIndex={-1}>Confirm your age group and the community terms to finish signing in.</p>
          <AgeField value={ageBand} onChange={setAgeBand} locked={!!knownBand} />
          {isAgeBand(ageBand) && <TermsField checked={accepted} onChange={setAccepted} />}
          <button type="submit" className="btn gold" disabled={disabled || !isAgeBand(ageBand) || !accepted}>
            {busy ? "Signing in…" : "Confirm and sign in"}
          </button>
        </>
      )}
      <div className={styles.actions}>
        {emailRequested && <button className="text-btn" type="button" disabled={disabled} onClick={onResend}>
          {requesting ? "Requesting…" : "Request another email"}</button>}
        <button className="text-btn" type="button" disabled={disabled} onClick={() => onBack(email)}>
          {emailRequested ? "Change email address" : "Back to email sign-in"}</button>
      </div>
    </form>
  );
}
