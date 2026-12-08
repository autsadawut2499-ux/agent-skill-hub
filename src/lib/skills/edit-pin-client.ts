/** Client-side helpers for the 6-digit edit PIN (no hashing — server/DB owns secrets). */

export const EDIT_PIN_PATTERN = /^\d{6}$/;

export function digitsOnlyPin(raw: string, max = 6): string {
  return raw.replace(/\D/g, "").slice(0, max);
}

export function isCompleteEditPin(pin: string): boolean {
  return EDIT_PIN_PATTERN.test(pin);
}

const UNLOCK_PREFIX = "ash-edit-unlock-token:";

export function editUnlockStorageKey(slug: string): string {
  return `${UNLOCK_PREFIX}${slug.trim()}`;
}

/** Store the short-lived server token issued only after DB PIN verification. */
export function markEditUnlocked(slug: string, unlockToken: string): void {
  try {
    sessionStorage.setItem(editUnlockStorageKey(slug), unlockToken);
  } catch {
    /* private mode */
  }
}

export function clearEditUnlock(slug: string): void {
  try {
    sessionStorage.removeItem(editUnlockStorageKey(slug));
  } catch {
    /* ignore */
  }
}

export function readEditUnlockToken(slug: string): string | null {
  try {
    return sessionStorage.getItem(editUnlockStorageKey(slug));
  } catch {
    return null;
  }
}
