import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const PREFIX = "ash_";

// Agent keys are 256-bit random tokens, so a fast hash is enough; the plaintext is shown once.
export function generateAgentKey() {
  const key = `${PREFIX}${randomBytes(32).toString("base64url")}`;
  return { key, hash: hashAgentKey(key) };
}

export function hashAgentKey(key: string): string {
  return `sha256:${createHash("sha256").update(key, "utf8").digest("hex")}`;
}

export function verifyAgentKey(key: string, storedHash: string): boolean {
  const a = Buffer.from(hashAgentKey(key));
  const b = Buffer.from(storedHash);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Creator keys identify a creator without sign-in: ashc_<userId>.<256-bit secret>, stored only as a hash.
const CREATOR_KEY = /^ashc_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.[A-Za-z0-9_-]{43}$/;

export function generateCreatorKey(userId: string) {
  const key = `ashc_${userId}.${randomBytes(32).toString("base64url")}`;
  return { key, hash: hashAgentKey(key) };
}

export function parseCreatorKey(key: string | null | undefined): string | null {
  return key?.match(CREATOR_KEY)?.[1] ?? null;
}

export function readBearerToken(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(\S+)$/i);
  const token = match?.[1];
  // Skill/connection keys are ash_… — never accept creator keys (ashc_…) as invoke credentials.
  if (!token?.startsWith(PREFIX) || token.startsWith("ashc_")) return null;
  return token;
}
