import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

export const EDIT_PIN_PATTERN = /^\d{6}$/;

export function isValidEditPin(pin: string): boolean {
  return EDIT_PIN_PATTERN.test(pin);
}

/** One-way hash bound to the skill id so the same PIN cannot be copied across cards. */
export function hashEditPin(pin: string, skillId: string): string {
  if (!isValidEditPin(pin)) throw new Error("invalid_edit_pin");
  return `sha256:${createHash("sha256").update(`edit-pin:${skillId}:${pin}`, "utf8").digest("hex")}`;
}

export function verifyEditPin(pin: string, skillId: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !isValidEditPin(pin)) return false;
  const a = Buffer.from(hashEditPin(pin, skillId));
  const b = Buffer.from(storedHash);
  return a.length === b.length && timingSafeEqual(a, b);
}
