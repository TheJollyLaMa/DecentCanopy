// 🧠 Local embeddings: Snowflake/snowflake-arctic-embed-xs (Apache-2.0) through transformers.js (Apache-2.0).
// No API key and no text leaves the machine. Needs are embedded as queries, "Has" texts as passages.
import { QUERY_PREFIX } from './match.mjs';

export const MODEL = 'Snowflake/snowflake-arctic-embed-xs';

export async function createEmbedder({ model = MODEL, cacheDir = process.env.INTRODUCTIONS_MODEL_CACHE, dtype = 'fp32' } = {}) {
  const { pipeline, env } = await import('@huggingface/transformers');
  env.cacheDir = cacheDir || new URL('.model-cache/', import.meta.url).pathname;
  const extractor = await pipeline('feature-extraction', model, { dtype });
  return async (texts, { query = false } = {}) => {
    const output = await extractor(texts.map(text => (query ? QUERY_PREFIX : '') + text), { pooling: 'cls', normalize: true });
    return output.tolist();
  };
}
