import { describe, expect, it } from "vitest";
import { fakeClaude } from "../../test/fakes";
import { createHaikuExtractor, ExtractionError } from "./haiku-extractor";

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

    expect(error).toBeInstanceOf(ExtractionError);
    expect(error).toMatchObject({ code });
  });

  it("reports the tokens the call used", async () => {
    const extractor = createHaikuExtractor(
      fakeClaude({ parsed_output: ONE_ASK, usage: { input_tokens: 812, output_tokens: 64 } }).client,
    );

    expect((await extractor.extract("Dark mode please")).usage).toEqual({ inputTokens: 812, outputTokens: 64 });
  });
});
