import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import type { Embedder } from "./types";

// bge-small-en-v1.5: 384 dims, CLS pooling, normalized (the model card's recommended setup).
const MODEL = "Xenova/bge-small-en-v1.5";
export const EMBEDDING_DIMS = 384;

/**
 * A local embedder on transformers.js. The model downloads on first use (about 130 MB) into
 * MODEL_CACHE_DIR (default `.cache/models`, a docker volume in compose). Nothing leaves the machine
 * after that download.
 */
export function createBgeEmbedder(cacheDir = process.env.MODEL_CACHE_DIR || ".cache/models"): Embedder {
  let loading: Promise<FeatureExtractionPipeline> | undefined;
  const load = () => {
    env.cacheDir = cacheDir;
    loading ??= pipeline("feature-extraction", MODEL, { dtype: "fp32" });
    return loading;
  };

  return {
    async embed(texts) {
      if (texts.length === 0) return [];
      const extract = await load();
      const output = await extract(texts, { pooling: "cls", normalize: true });
      const vectors = output.tolist() as number[][];
      for (const v of vectors) {
        if (v.length !== EMBEDDING_DIMS) throw new Error(`embedding has ${v.length} dims, expected ${EMBEDDING_DIMS}`);
      }
      return vectors;
    },
  };
}
