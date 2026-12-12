/** Small, dependency-free stable hash (FNV-1a, 32-bit) rendered as base36. */
export function fnv1a(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** Normalise free text so trivial whitespace changes don't create a "new" incident. */
export function normaliseText(text: string | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function issueFingerprint(parts: Array<string | undefined>): string {
  return fnv1a(parts.map(normaliseText).join("|"));
}
