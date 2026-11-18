import { describe, expect, it } from "vitest";
import { peopleBarWidth } from "./people-bar";

describe("peopleBarWidth", () => {
  it("scales a count against the list's largest", () => {
    expect(peopleBarWidth(5, 5)).toBe(100);
    expect(peopleBarWidth(2, 5)).toBe(40);
    expect(peopleBarWidth(1, 3)).toBe(33);
  });

  it("stays between 0 and 100 for odd input", () => {
    expect(peopleBarWidth(0, 0)).toBe(0);
    expect(peopleBarWidth(3, 0)).toBe(0);
    expect(peopleBarWidth(7, 5)).toBe(100);
    expect(peopleBarWidth(-1, 5)).toBe(0);
  });
});
