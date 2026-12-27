/**
 * Model layer. Every agent asks for a model here, so swapping providers or models is one env var.
 * Calls go through Vercel AI Gateway: set AI_GATEWAY_API_KEY locally; on Vercel, OIDC auth works
 * automatically, but note the token is a request header there, not an env var (see llmAvailable).
 */
import type { LanguageModel } from "ai";

let override: LanguageModel | null = null;

/** Tests inject a mock model here. */
export function setModelForTests(m: LanguageModel | null) {
  override = m;
}

export function llmAvailable(): boolean {
  if (override || process.env.AI_GATEWAY_API_KEY) return true;
  // VERCEL_OIDC_TOKEN is not a runtime variable. Vercel writes it at build time and
  // for `vercel env pull`; in a deployed function the token arrives as the
  // x-vercel-oidc-token request header instead, which @ai-sdk/gateway reads for us
  // through getVercelOidcToken(). So on Vercel there IS a credential even though no
  // env var shows one, and checking only the variable turned every AI feature off in
  // production while the Gateway would have authenticated fine.
  // Deliberately optimistic: if OIDC is disabled for the project and no key is set,
  // the Gateway call fails and the route reports it, rather than the whole feature
  // silently disappearing with no way to tell why.
  return !!(process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL);
}

/** "fast" for planning and extraction, "smart" for resume tailoring. */
export function model(kind: "fast" | "smart" = "fast"): LanguageModel {
  if (override) return override;
  const id = kind === "smart" ? process.env.OFFERSCOUT_MODEL_SMART : process.env.OFFERSCOUT_MODEL_FAST;
  if (!id) throw new Error(`Set OFFERSCOUT_MODEL_${kind.toUpperCase()} (an AI Gateway model id such as "provider/model").`);
  return id;
}
