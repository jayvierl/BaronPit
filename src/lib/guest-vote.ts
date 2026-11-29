import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { dbAvailable } from "./db";

/**
 * Guest voting identity: an anonymous, signed, httpOnly cookie. The cookie
 * carries a random token plus its HMAC; the database only ever stores the
 * token's SHA-256 hash as `guest_key` (the same at-rest convention as session
 * tokens), so a database leak does not hand out votable identities — forging
 * a cookie for a stored key still requires the server secret.
 *
 * The signing secret follows the codebase's existing HMAC convention
 * (AUTH_RATE_KEY, falling back to RESEND_API_KEY, as in auth.ts). When
 * neither is configured, guest voting fails closed: guests keep the
 * signed-in-only behavior instead of voting under a guessable key.
 */
export const GUEST_VOTER_COOKIE = "wp_guest_voter";
export const GUEST_VOTER_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

function guestSecret(): string | null {
  return process.env.AUTH_RATE_KEY || process.env.RESEND_API_KEY || null;
}

export function guestVotingEnabled(): boolean {
  return guestSecret() !== null && dbAvailable();
}

const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");
const signToken = (secret: string, token: string): string =>
  createHmac("sha256", secret).update("guest-voter:" + token).digest("hex");

export interface IssuedGuestVoter {
  /** Value to set in the wp_guest_voter cookie. */
  cookieValue: string;
  /** The guest_key stored in wp_guest_poll_votes. */
  guestKey: string;
}

export function issueGuestVoter(): IssuedGuestVoter | null {
  const secret = guestSecret();
  if (!secret) return null;
  const token = randomBytes(32).toString("hex");
  return { cookieValue: token + "." + signToken(secret, token), guestKey: hashToken(token) };
}

const COOKIE_SHAPE = /^([a-f0-9]{64})\.([a-f0-9]{64})$/;

/** Verify a wp_guest_voter cookie value and return its stored guest_key. */
export function guestKeyForCookie(value: unknown): string | null {
  const secret = guestSecret();
  if (!secret || typeof value !== "string") return null;
  const match = COOKIE_SHAPE.exec(value);
  if (!match) return null;
  const expected = Buffer.from(signToken(secret, match[1]), "hex");
  const actual = Buffer.from(match[2], "hex");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return hashToken(match[1]);
}

/** The current request's guest_key, from the signed cookie (null if none/invalid). */
export async function currentGuestKey(): Promise<string | null> {
  const value = (await cookies()).get(GUEST_VOTER_COOKIE)?.value;
  return guestKeyForCookie(value);
}

/** HMAC digest for rate-limit buckets, mirroring auth.ts's pre-auth digests. */
export function guestRateDigest(value: string): string | null {
  const secret = guestSecret();
  return secret ? createHmac("sha256", secret).update(value).digest("hex") : null;
}
