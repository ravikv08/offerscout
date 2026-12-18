import { MockLanguageModelV4 } from "ai/test";
import type { Job, Resume } from "../src/lib/types";

/** A mock model that answers every call with the given JSON (structured output is parsed from text). */
export function mockModel(answer: unknown | ((prompt: string) => unknown)) {
  return new MockLanguageModelV4({
    doGenerate: async (opts: { prompt: unknown }) => {
      const text = JSON.stringify(typeof answer === "function" ? (answer as (p: string) => unknown)(JSON.stringify(opts.prompt)) : answer);
      return {
        content: [{ type: "text", text }],
        finishReason: { unified: "stop", raw: undefined },
        usage: { inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 20, text: 20, reasoning: undefined } },
        warnings: [],
      };
    },
  } as never);
}

export const hoursAgo = (h: number) => new Date(Date.now() - h * 36e5).toISOString();

export function job(p: Partial<Job> & { title: string }): Job {
  return {
    id: p.id || `greenhouse:acme:${Math.random().toString(36).slice(2)}`,
    source: "greenhouse",
    company: "Acme",
    location: "San Francisco, CA",
    workType: "onsite",
    url: "https://example.com/job",
    postedAt: hoursAgo(5),
    salary: "",
    description: "",
    ...p,
  };
}

export const RESUME: Resume = {
  name: "Ravi Kumar",
  contact: ["Cupertino, CA | ravi@example.com"],
  headline: "Data & AI Leader",
  summary: "Data and AI leader with 14 years building data platforms.",
  experience: [
    { company: "Apple (Contract)", title: "AI Architect", dates: "Jan 2026 – Present", bullets: ["Built a multi-agent search tool that cut a 4–6 hour task to under 10 minutes.", "Raised model accuracy from 60% to 85–90% with an evaluation framework."] },
    { company: "TabaPay", title: "Director of Data Solutions", dates: "May 2022 – Jun 2024", bullets: ["Cut storage costs 30% with a multi-cloud data platform.", "Hired and led a team of engineers and analysts."] },
  ],
  projects: [],
  skills: [{ label: "AI", items: "Multi-agent systems, MCP, RAG" }, { label: "Data", items: "Snowflake, Databricks, AWS (Redshift, S3)" }],
  education: [{ text: "M.S., Management Information Systems, University of Houston" }],
};
