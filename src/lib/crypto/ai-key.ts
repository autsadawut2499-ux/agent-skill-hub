import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

function loadSecret(secret = process.env.AI_KEY_ENCRYPTION_SECRET): Buffer {
  if (!secret) throw new Error("AI_KEY_ENCRYPTION_SECRET is not set.");
  const key = Buffer.from(secret, "base64");
  if (key.length !== 32) throw new Error("AI_KEY_ENCRYPTION_SECRET must be 32 bytes, base64 encoded.");
  return key;
}

export function aiKeyHint(plain: string): string {
  return plain.slice(-4);
}

// Associated data binds a ciphertext to its skill so it cannot be copied to another row.
export function encryptAiKey(plain: string, context: string, secret?: string) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, loadSecret(secret), iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const ciphertext = [VERSION, iv, body, cipher.getAuthTag()]
    .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
    .join(".");
  return { ciphertext, hint: aiKeyHint(plain) };
}

export function decryptAiKey(ciphertext: string, context: string, secret?: string): string {
  const [version, iv, body, tag] = ciphertext.split(".");
  if (version !== VERSION || !iv || !body || !tag) throw new Error("Unsupported AI key ciphertext format.");
  const decipher = createDecipheriv(ALGORITHM, loadSecret(secret), Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}
