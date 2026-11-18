import { describe, expect, it } from "vitest";
import { alignRequests } from "./align";

// Unit vectors at a given angle, so cosine similarity between two of them is cos(Δangle).
const at = (deg: number) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
// cos(20°) ≈ 0.940, cos(40°) ≈ 0.766, cos(43°) ≈ 0.731, cos(45°) ≈ 0.707, cos(90°) = 0

describe("alignRequests", () => {
  it("pairs each gold request with its most similar extracted request, one to one", () => {
    const result = alignRequests([at(0), at(90)], [at(85), at(10)]);
    expect(result.pairs.map(({ gold, extracted }) => [gold, extracted])).toEqual([
      [1, 0],
      [0, 1],
    ]);
    expect(result.missedGold).toEqual([]);
    expect(result.extraExtracted).toEqual([]);
  });

  it("takes the strongest pair first, so a greedy second choice can't steal it", () => {
    // Gold 0 is closest to extracted 0 (20°) but gold 1 is closer still (5°). Gold 1 wins it,
    // and gold 0 falls to extracted 1 (30° away, similarity ≈ 0.866).
    const result = alignRequests([at(0), at(25)], [at(20), at(-30)]);
    expect(result.pairs.map(({ gold, extracted }) => [gold, extracted])).toEqual([
      [1, 0],
      [0, 1],
    ]);
  });

  it("doesn't pair requests below the threshold, leaving one missed and one extra", () => {
    const result = alignRequests([at(0)], [at(45)]);
    expect(result.pairs).toEqual([]);
    expect(result.missedGold).toEqual([0]);
    expect(result.extraExtracted).toEqual([0]);
  });

  it("uses the threshold it's given", () => {
    expect(alignRequests([at(0)], [at(45)], { threshold: 0.7 }).pairs).toHaveLength(1);
  });

  it("aligns at 0.75 by default", () => {
    // cos(40°) ≈ 0.766 clears 0.75; cos(43°) ≈ 0.731 doesn't.
    expect(alignRequests([at(0)], [at(40)]).pairs).toHaveLength(1);
    expect(alignRequests([at(0)], [at(43)]).pairs).toHaveLength(0);
  });

  it("flags pairs between 0.70 and 0.80, whether or not they were aligned", () => {
    const result = alignRequests([at(0), at(100)], [at(40), at(143)]);
    // 40° ≈ 0.766 aligned; 43° ≈ 0.731 not aligned (below 0.75); both borderline.
    expect(result.pairs.map((p) => [p.gold, p.extracted])).toEqual([[0, 0]]);
    expect(result.borderline.map((b) => [b.gold, b.extracted, b.aligned])).toEqual([
      [0, 0, true],
      [1, 1, false],
    ]);
    expect(result.borderline[0].similarity).toBeCloseTo(0.766, 3);
  });

  it("handles a message where one side is empty", () => {
    expect(alignRequests([], [at(0)])).toMatchObject({ pairs: [], missedGold: [], extraExtracted: [0] });
    expect(alignRequests([at(0)], [])).toMatchObject({ pairs: [], missedGold: [0], extraExtracted: [] });
  });
});
