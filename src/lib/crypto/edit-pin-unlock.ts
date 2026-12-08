import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const TTL_MS = 60 * 60 * 1000; // same browser session after one successful PIN check

function unlockSecret(): string {
  // Reuse the same server secret used for AI key encryption; never expose to the browser.
  return process.env.AI_KEY_ENCRYPTION_SECRET?.trim() || "edit-pin-unlock-dev-only";
}

/** Short-lived token proving edit PIN was verified against the database. */
export function issueEditUnlockToken(ownerId: string, slug: string): string {
  const exp = Date.now() + TTL_MS;
  const body = `edit-unlock:${ownerId}:${slug.trim()}:${exp}`;
  const sig = createHmac("sha256", unlockSecret()).update(body, "utf8").digest("base64url");
  return `${exp}.${sig}`;
}

export function verifyEditUnlockToken(ownerId: string, slug: string, token: string | null | undefined): boolean {
  if (!token) return false;
  const [expRaw, sig] = token.split(".");
  const exp = Number(expRaw);
  if (!expRaw || !sig || !Number.isFinite(exp) || Date.now() > exp) return false;
  const body = `edit-unlock:${ownerId}:${slug.trim()}:${exp}`;
  const expected = createHmac("sha256", unlockSecret()).update(body, "utf8").digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
