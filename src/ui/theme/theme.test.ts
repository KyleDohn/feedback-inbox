import { describe, expect, it } from "vitest";
import { applyStoredTheme, parsePreference, resolveTheme } from "./theme";

describe("theme", () => {
  it("follows the system setting by default", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("lets an explicit choice override the system setting", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("treats a missing or unknown stored value as system", () => {
    expect(parsePreference(null)).toBe("system");
    expect(parsePreference("purple")).toBe("system");
    expect(parsePreference("dark")).toBe("dark");
  });
});

describe("applyStoredTheme (the script that runs before paint)", () => {
  function run(stored: string | null, systemDark: boolean, storageThrows = false) {
    const root = { dataset: {} as Record<string, string> };
    applyStoredTheme(
      () => {
        if (storageThrows) throw new Error("blocked");
        return stored;
      },
      () => systemDark,
      root,
    );
    return root.dataset.theme;
  }

  it("sets data-theme from the stored choice, or the system when there is none", () => {
    expect(run("light", true)).toBe("light");
    expect(run(null, true)).toBe("dark");
    expect(run("bogus", false)).toBe("light");
  });

  it("still sets a theme when storage is blocked", () => {
    expect(run("dark", true, true)).toBe("dark");
    expect(run("dark", false, true)).toBe("light");
  });

  it("works when serialized into an inline script", () => {
    const root = { dataset: {} as Record<string, string> };
    new Function("read", "systemDark", "root", `(${applyStoredTheme.toString()})(read, systemDark, root)`)(
      () => "dark",
      () => false,
      root,
    );
    expect(root.dataset.theme).toBe("dark");
  });
});
