/**
 * Model layer. Every agent asks for a model here, so swapping providers or models is one env var.
 * Calls go through Vercel AI Gateway: set AI_GATEWAY_API_KEY locally; on Vercel, OIDC auth works automatically.
 */
import type { LanguageModel } from "ai";

let override: LanguageModel | null = null;

/** Tests inject a mock model here. */
export function setModelForTests(m: LanguageModel | null) {
  override = m;
}

export function llmAvailable(): boolean {
  return !!(override || process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN);
}

/** "fast" for planning and extraction, "smart" for resume tailoring. */
export function model(kind: "fast" | "smart" = "fast"): LanguageModel {
  if (override) return override;
  const id = kind === "smart" ? process.env.OFFERSCOUT_MODEL_SMART : process.env.OFFERSCOUT_MODEL_FAST;
  if (!id) throw new Error(`Set OFFERSCOUT_MODEL_${kind.toUpperCase()} (an AI Gateway model id such as "provider/model").`);
  return id;
}
