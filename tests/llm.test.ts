import { afterEach, describe, expect, it } from "vitest";
import { llmAvailable, setModelForTests } from "../src/lib/llm";

const KEYS = ["AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN", "VERCEL"] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));

afterEach(() => {
  setModelForTests(null);
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const clear = () => KEYS.forEach((k) => delete process.env[k]);

describe("model availability", () => {
  it("is off with no credential at all", () => {
    clear();
    expect(llmAvailable()).toBe(false);
  });

  it("is on with an explicit gateway key", () => {
    clear();
    process.env.AI_GATEWAY_API_KEY = "test";
    expect(llmAvailable()).toBe(true);
  });

  // The regression this file exists for. A deployed Vercel function never sees
  // VERCEL_OIDC_TOKEN -- the token comes in as the x-vercel-oidc-token header and
  // @ai-sdk/gateway picks it up itself. Checking only the variable reported "no AI
  // on this server" on a deployment whose Gateway was working.
  it("is on inside a Vercel deployment, where the OIDC token is a header not a variable", () => {
    clear();
    process.env.VERCEL = "1";
    expect(llmAvailable()).toBe(true);
  });

  it("is on locally after `vercel env pull` writes the build-time token", () => {
    clear();
    process.env.VERCEL_OIDC_TOKEN = "test";
    expect(llmAvailable()).toBe(true);
  });
});
