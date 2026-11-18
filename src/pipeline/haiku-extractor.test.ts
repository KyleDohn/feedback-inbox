import { describe, expect, it } from "vitest";
import { fakeClaude } from "../../test/fakes";
import { createHaikuExtractor } from "./haiku-extractor";
import { ModelAnswerError } from "./errors";

const ONE_ASK = { requests: [{ title: "Add dark mode", summary: "A dark theme.", quote: "dark mode please" }], no_request_reason: null };

describe("HaikuExtractor failures", () => {
  it.each([
    ["the model refuses", { stop_reason: "refusal", parsed_output: null }, "model_refusal"],
    ["the answer is cut off", { stop_reason: "max_tokens", parsed_output: null }, "truncated"],
    ["the answer doesn't parse", { parsed_output: null }, "schema_invalid"],
    ["the answer has the wrong shape", { parsed_output: { requests: [{ title: "x" }] } }, "schema_invalid"],
  ])("fails with a typed code when %s", async (_, response, code) => {
    const extractor = createHaikuExtractor(fakeClaude(response).client);

    const error = await extractor.extract("Dark mode please").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ModelAnswerError);
    expect(error).toMatchObject({ code });
  });

  it("asks a second time when the answer doesn't fit the schema, and uses the second answer", async () => {
    const claude = fakeClaude(
      { parsed_output: { requests: [{ title: "x" }] } },
      { parsed_output: { requests: [{ title: "Add dark mode", summary: "A dark theme.", quote: "dark mode" }], no_request_reason: null } },
    );

    const found = await createHaikuExtractor(claude.client).extract("Dark mode please");

    expect(claude.requests).toHaveLength(2);
    expect(found.requests).toMatchObject([{ title: "Add dark mode" }]);
  });

  it("fails as schema_invalid only after two answers that don't fit", async () => {
    const claude = fakeClaude({ parsed_output: null });

    const error = await createHaikuExtractor(claude.client).extract("Dark mode please").catch((e: unknown) => e);

    expect(error).toMatchObject({ code: "schema_invalid" });
    expect(claude.requests).toHaveLength(2);
  });

  it("doesn't ask again after a refusal", async () => {
    const claude = fakeClaude({ stop_reason: "refusal", parsed_output: null });

    await createHaikuExtractor(claude.client).extract("Dark mode please").catch(() => {});

    expect(claude.requests).toHaveLength(1);
  });

  it("reports the tokens the call used", async () => {
    const extractor = createHaikuExtractor(
      fakeClaude({ parsed_output: ONE_ASK, usage: { input_tokens: 812, output_tokens: 64 } }).client,
    );

    expect((await extractor.extract("Dark mode please")).usage).toEqual({ inputTokens: 812, outputTokens: 64 });
  });
});
