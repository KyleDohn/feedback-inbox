import { EXTRACT_V1 } from "./extract.v1";
import { MATCH_V1 } from "./match.v1";
import { MATCH_V2 } from "./match.v2";

/** Every prompt version, by stage. A new version is a new file added here; old ones stay for eval comparisons. */
const PROMPTS = {
  extract: { [EXTRACT_V1.version]: EXTRACT_V1 },
  match: { [MATCH_V1.version]: MATCH_V1, [MATCH_V2.version]: MATCH_V2 },
} as const;

export type Prompt = { version: string; system: string };
export type PromptStage = keyof typeof PROMPTS;
// match.v2 became the default after the issue 06 eval: F1 0.845 → 1.000 on the same seed.
export const DEFAULT_PROMPT = { extract: EXTRACT_V1.version, match: MATCH_V2.version } as const;

export function getPrompt(stage: PromptStage, version: string = DEFAULT_PROMPT[stage]): Prompt {
  const prompt = (PROMPTS[stage] as Record<string, Prompt>)[version];
  if (!prompt) {
    throw new Error(`Unknown ${stage} prompt "${version}". Known: ${Object.keys(PROMPTS[stage]).join(", ")}`);
  }
  return prompt;
}
