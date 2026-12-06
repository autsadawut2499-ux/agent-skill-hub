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

export function readBearerToken(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(\S+)$/i);
  return match?.[1]?.startsWith(PREFIX) ? match[1] : null;
}
