import { describe, expect, it } from "vitest";
import { seedTarget } from "./target";

describe("seedTarget", () => {
  it("seeds the demo database by default", () => {
    expect(seedTarget(undefined)).toBe("inbox");
    expect(seedTarget("inbox")).toBe("inbox");
  });

  it("seeds the dogfood database when asked", () => {
    expect(seedTarget("dogfood")).toBe("inbox_dogfood");
  });

  it("refuses the test and eval databases, and typos", () => {
    for (const name of ["test", "eval", "inbox_test", "inbox_eval", "dogfod"]) {
      expect(() => seedTarget(name)).toThrowError(/inbox or dogfood/);
    }
  });
});
