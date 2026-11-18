// FAULT_INJECT=<extract|embed|match>[:<error code>] makes one stage fail, for tests and the demo.
import { APIConnectionError, APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";
import { ERROR_CODES, type ErrorCode } from "./errors";
import { ExtractionError } from "./haiku-extractor";
import type { Embedder, Extractor, Matcher } from "./types";

const STAGES = ["extract", "embed", "match"] as const;
type FaultStage = (typeof STAGES)[number];
// `stalled` comes from the dead-letter queue, never from a stage call.
type FaultCode = Exclude<ErrorCode, "stalled">;
export type Fault = { stage: FaultStage; code: FaultCode };

/** Reads FAULT_INJECT. Unset or empty means no fault. Anything unreadable stops the worker at startup. */
export function parseFaultInject(value: string | undefined): Fault | null {
  const raw = value?.trim();
  if (!raw) return null;
  const [stage, code = "model_unavailable", ...rest] = raw.split(":");
  const valid =
    rest.length === 0 &&
    (STAGES as readonly string[]).includes(stage) &&
    code !== "stalled" &&
    (ERROR_CODES as readonly string[]).includes(code);
  if (!valid) {
    throw new Error(
      `FAULT_INJECT must be <${STAGES.join("|")}>[:<${ERROR_CODES.filter((c) => c !== "stalled").join("|")}>]`,
    );
  }
  return { stage: stage as FaultStage, code: code as FaultCode };
}

/** A real-looking error that `classifyError` maps to `code`, so a fault takes the real failure path. */
function faultError(code: FaultCode): Error {
  const status = (s: number) =>
    APIError.generate(s, { type: "error", error: { type: "injected", message: "FAULT_INJECT" } }, "FAULT_INJECT", new Headers());
  switch (code) {
    case "rate_limited":
      return status(429);
    case "model_unavailable":
      return status(529);
    case "network":
      return new APIConnectionError({ message: "FAULT_INJECT" });
    case "timeout":
      return new APIConnectionTimeoutError({ message: "FAULT_INJECT" });
    case "auth":
      return status(401);
    case "bad_request":
      return status(400);
    case "model_refusal":
    case "truncated":
    case "schema_invalid":
      return new ExtractionError(code);
    case "internal":
      return new Error("FAULT_INJECT");
  }
}

type StageDeps = { extractor: Extractor; embedder: Embedder; matcher: Matcher };

/** Wraps the chosen stage's dependency so every call to it throws the fault. */
export function injectFault<D extends StageDeps>(deps: D, fault: Fault | null): D {
  if (!fault) return deps;
  const fail = async (): Promise<never> => {
    throw faultError(fault.code);
  };
  switch (fault.stage) {
    case "extract":
      return { ...deps, extractor: { modelId: deps.extractor.modelId, extract: fail } };
    case "embed":
      return { ...deps, embedder: { embed: fail } };
    case "match":
      return { ...deps, matcher: { modelId: deps.matcher.modelId, match: fail } };
  }
}
