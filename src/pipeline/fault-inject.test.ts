import { describe, expect, it } from "vitest";
import { fakeEmbedder, wholeBodyExtractor } from "../../test/fakes";
import { classifyError } from "./errors";
import { injectFault, parseFaultInject } from "./fault-inject";
import { passThroughMatcher } from "./pass-through";

describe("parseFaultInject", () => {
  it.each([
    [undefined, null],
    ["", null],
    ["extract", { stage: "extract", code: "model_unavailable" }],
    ["embed:network", { stage: "embed", code: "network" }],
    [" match:auth ", { stage: "match", code: "auth" }],
  ])("reads %o", (value, expected) => {
    expect(parseFaultInject(value)).toEqual(expected);
  });

  it.each(["clean", "extract:nonsense", "extract:stalled", "match:auth:extra"])("refuses %o at startup", (value) => {
    expect(() => parseFaultInject(value)).toThrow(/FAULT_INJECT/);
  });
});

describe("injectFault", () => {
  const real = { extractor: wholeBodyExtractor, embedder: fakeEmbedder, matcher: passThroughMatcher };

  it.each([
    "rate_limited",
    "model_unavailable",
    "network",
    "timeout",
    "auth",
    "bad_request",
    "model_refusal",
    "truncated",
    "schema_invalid",
    "internal",
  ] as const)("makes the extract stage throw an error that classifies as %s", async (code) => {
    const deps = injectFault(real, { stage: "extract", code });

    const error = await deps.extractor.extract("Dark mode please").catch((e: unknown) => e);

    expect(classifyError(error).code).toBe(code);
  });

  it("only breaks the chosen stage", async () => {
    const deps = injectFault(real, { stage: "match", code: "rate_limited" });

    await expect(deps.extractor.extract("Dark mode please")).resolves.toMatchObject({ requests: [{}] });
    await expect(deps.embedder.embed(["x"])).resolves.toHaveLength(1);
    await expect(deps.matcher.match({ title: "x", summary: "x", quote: "x" })).rejects.toBeDefined();
  });

  it("breaks embedding when asked", async () => {
    const deps = injectFault(real, { stage: "embed", code: "internal" });

    await expect(deps.embedder.embed(["x"])).rejects.toBeDefined();
  });

  it("changes nothing without a fault", () => {
    expect(injectFault(real, null)).toBe(real);
  });
});
