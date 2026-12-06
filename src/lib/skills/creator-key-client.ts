// Browser-side creator identity: the ashc_ key the server issued on first publish.
export const CREATOR_KEY_STORAGE = "ash.creatorKey";
export const CREATOR_CARDS_EVENT = "ash:creator-cards";

export function readCreatorKey(): string | null {
  try {
    return localStorage.getItem(CREATOR_KEY_STORAGE);
  } catch {
    return null;
  }
}

export function storeCreatorKey(key: string) {
  try {
    localStorage.setItem(CREATOR_KEY_STORAGE, key);
  } catch {}
}
