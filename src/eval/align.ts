/** Embeddings are unit length (bge-small, normalized), so cosine similarity is the dot product. */
export function cosine(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

// 0.80 at first; lowered once after the first run (issue 06, Q17), where a correct pair scored 0.794
// and no wrong pair scored above 0.75.
export const ALIGN_THRESHOLD = 0.75;
/** Pairs scoring in this band are listed for a manual check, aligned or not. */
export const BORDERLINE = { min: 0.7, max: 0.8 } as const;

export type AlignedPair = { gold: number; extracted: number; similarity: number };
export type Alignment = {
  pairs: AlignedPair[];
  /** Gold requests (by index) that nothing extracted lined up with. */
  missedGold: number[];
  /** Extracted requests (by index) that matched no gold request. */
  extraExtracted: number[];
  borderline: (AlignedPair & { aligned: boolean })[];
};

/**
 * Lines up one message's extracted requests with its gold requests (Q1 in issue 06). Pairs are
 * taken one to one, most similar first, and only at or above the threshold. Inputs are the
 * embeddings of each request's `title + summary`.
 */
export function alignRequests(
  gold: number[][],
  extracted: number[][],
  { threshold = ALIGN_THRESHOLD }: { threshold?: number } = {},
): Alignment {
  const all: AlignedPair[] = [];
  gold.forEach((g, gi) => extracted.forEach((e, ei) => all.push({ gold: gi, extracted: ei, similarity: cosine(g, e) })));

  const byStrength = [...all].sort((a, b) => b.similarity - a.similarity || a.gold - b.gold || a.extracted - b.extracted);
  const usedGold = new Set<number>();
  const usedExtracted = new Set<number>();
  const pairs: AlignedPair[] = [];
  for (const p of byStrength) {
    if (p.similarity < threshold) break;
    if (usedGold.has(p.gold) || usedExtracted.has(p.extracted)) continue;
    usedGold.add(p.gold);
    usedExtracted.add(p.extracted);
    pairs.push(p);
  }

  const isAligned = (p: AlignedPair) => pairs.some((q) => q.gold === p.gold && q.extracted === p.extracted);
  return {
    pairs,
    missedGold: gold.map((_, i) => i).filter((i) => !usedGold.has(i)),
    extraExtracted: extracted.map((_, i) => i).filter((i) => !usedExtracted.has(i)),
    borderline: all
      .filter((p) => p.similarity >= BORDERLINE.min && p.similarity < BORDERLINE.max)
      .map((p) => ({ ...p, aligned: isAligned(p) })),
  };
}
