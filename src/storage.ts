export function readMigratedStorageValue(
  key: string,
  legacyKey: string,
): string | null {
  const current = window.localStorage.getItem(key);
  if (current !== null) {
    return current;
  }

  const legacy = window.localStorage.getItem(legacyKey);
  if (legacy !== null) {
    window.localStorage.setItem(key, legacy);
  }
  return legacy;
}
