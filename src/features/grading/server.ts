import "server-only";

/**
 * Word 5-gram shingles for similarity analysis. Text is lower-cased and
 * stripped of punctuation so trivial formatting changes don't matter.
 */
export function shingles(text: string, size = 5): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + size <= words.length; i++) out.add(words.slice(i, i + size).join(" "));
  return out;
}

/** Jaccard overlap of two shingle sets (0..1). */
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  for (const s of small) if (large.has(s)) inter++;
  return inter / (a.size + b.size - inter);
}

/**
 * Balanced peer-review assignment: each submission receives `perSubmission`
 * reviewers, nobody reviews themselves, and review load is spread evenly by a
 * rotated cyclic assignment over a shuffled order.
 */
export function assignPeers(authorIds: string[], perSubmission: number, seed = Date.now()): { authorId: string; reviewerId: string }[] {
  const n = authorIds.length;
  if (n < 2) return [];
  const k = Math.min(perSubmission, n - 1);
  const order = [...authorIds];
  let s = seed % 2147483647 || 1;
  for (let i = order.length - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const pairs: { authorId: string; reviewerId: string }[] = [];
  for (let i = 0; i < n; i++) {
    for (let offset = 1; offset <= k; offset++) pairs.push({ authorId: order[i]!, reviewerId: order[(i + offset) % n]! });
  }
  return pairs;
}
