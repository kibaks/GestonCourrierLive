/** Fusionne des réglages enregistrés (éventuellement incomplets ou anciens) avec les valeurs par défaut. */
export function mergeScanSettings<T extends object>(defaults: T, saved: Partial<T> | null | undefined): T {
  const out = { ...defaults };
  for (const [key, value] of Object.entries(saved ?? {})) {
    if (value !== undefined && value !== null) (out as Record<string, unknown>)[key] = value;
  }
  return out;
}
