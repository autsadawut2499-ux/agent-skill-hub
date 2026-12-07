/** Browser-local connection key storage for a published skill slug. */
export const connectionStorageKey = (slug: string) => `ash-connection:${slug}`;

export function readStoredConnection(slug: string): string {
  try {
    return localStorage.getItem(connectionStorageKey(slug)) ?? "";
  } catch {
    return "";
  }
}

export function writeStoredConnection(slug: string, key: string) {
  try {
    localStorage.setItem(connectionStorageKey(slug), key);
  } catch {
    /* ignore quota / private mode */
  }
}

export function clearStoredConnection(slug: string) {
  try {
    localStorage.removeItem(connectionStorageKey(slug));
  } catch {
    /* ignore */
  }
}
