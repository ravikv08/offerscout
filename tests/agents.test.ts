import { afterEach, describe, expect, it } from "vitest";
import { runScout, scout, workdayQueries } from "../src/lib/agents/orchestrator";
import { plan } from "../src/lib/agents/planner";
import { applyTailoring, tailor, type TailorOutput } from "../src/lib/agents/tailor";
import { fromAshby } from "../src/lib/agents/sources/ashby";
import { fromGreenhouse } from "../src/lib/agents/sources/greenhouse";
import { fromLever } from "../src/lib/agents/sources/lever";
import type { AtsAgent } from "../src/lib/agents/sources/types";
import { setModelForTests } from "../src/lib/llm";
import { resumeToDocxBuffer } from "../src/lib/resume/docx";
import type { Company } from "../src/lib/types";
import { hoursAgo, job, mockModel, RESUME } from "./helpers";

afterEach(() => setModelForTests(null));

describe("ATS normalisers", () => {
  it("Greenhouse", () => {
    const j = fromGreenhouse({ id: 7, title: " Head of AI ", absolute_url: "https://gh/7", location: { name: "Remote - US" }, first_published: "2026-12-15T00:00:00Z", content: "&lt;p&gt;Lead AI&lt;/p&gt;" }, "acme", "Acme");
    expect(j).toMatchObject({ id: "greenhouse:acme:7", title: "Head of AI", workType: "remote", description: "Lead AI", postedAt: "2026-12-15T00:00:00Z" });
  });
  it("Lever", () => {
    const j = fromLever({ id: "x", text: "AI Architect", hostedUrl: "https://lever/x", createdAt: Date.parse("2026-12-16T00:00:00Z"), workplaceType: "hybrid", categories: { location: "New York, NY" }, descriptionPlain: "About", lists: [{ text: "Requirements", content: "<li>Python</li>" }], salaryRange: { min: 200000, max: 250000, currency: "USD" } }, "acme");
    expect(j.workType).toBe("hybrid");
    expect(j.salary).toBe("USD 200,000–250,000");
    expect(j.description).toContain("Requirements\n• Python");
  });
  it("Ashby", () => {
    const j = fromAshby({ id: "a", title: "Director, Data", jobUrl: "https://ashby/a", location: "San Francisco", isRemote: true, publishedAt: "2026-12-16T00:00:00Z", descriptionPlain: "Own data." }, "acme", "Acme");
    expect(j.location).toBe("San Francisco; Remote");
    expect(j.workType).toBe("remote");
  });
});

/** Fake specialists: one healthy board per ATS, plus one that always fails. */
function fakeAgents(): Record<string, AtsAgent> {
  const list = (jobs: ReturnType<typeof job>[]): AtsAgent["list"] => async () => jobs;
  return {
    greenhouse: {
      ats: "greenhouse",
      list: async (c: Company) => {
        if (c.token === "broken") throw new Error("HTTP 404");
        return [job({ title: "Director of Data Platform", company: c.name, postedAt: hoursAgo(2) }), job({ title: "Account Executive", company: c.name })];
      },
      get: async () => job({ title: "x" }),
    },
    lever: { ats: "lever", list: list([job({ title: "Senior AI Architect", company: "Leverco", location: "Remote - US", workType: "remote" })]), get: async () => job({ title: "x" }) },
    ashby: { ats: "ashby", list: list([job({ title: "Director of Data Platform", company: "Acme", url: "https://dup" })]), get: async () => job({ title: "x" }) },
    workday: {
      ats: "workday",
      list: list([job({ id: "workday:big/wd1/site:/job/1", source: "workday", title: "Director of Data Engineering", company: "BigCo", description: "" })]),
      get: async () => job({ source: "workday", title: "Director of Data Engineering", company: "BigCo", description: "Python, SQL, Snowflake, Kafka" }),
    },
  };
}

const COS: Company[] = [
  { name: "Acme", ats: "greenhouse", token: "acme", sector: "fintech", stage: "late" },
  { name: "Broken", ats: "greenhouse", token: "broken", sector: "fintech", stage: "late" },
  { name: "Leverco", ats: "lever", token: "leverco", sector: "ai", stage: "growth" },
  { name: "Acme", ats: "ashby", token: "acme", sector: "fintech", stage: "late" },
  { name: "BigCo", ats: "workday", token: "big/wd1/site", sector: "bigtech", stage: "bigtech" },
];

describe("orchestrator", () => {
  it("plans, fans out to every specialist, isolates failures, scores, merges duplicates and ranks", async () => {
    const { events, result } = await scout(
      { roles: ["Director of Data", "AI Architect"], locations: "us", hours: 168, resumeText: "Python SQL Snowflake" },
      { agents: fakeAgents() as never, companies: COS },
    );
    expect(events[0].type).toBe("plan");
    const plan = events[0].type === "plan" ? events[0].plan : null;
    expect(plan!.agents).toEqual(["Greenhouse agent", "Lever agent", "Ashby agent", "Workday agent", "LinkedIn agent", "Match agent"]);
    expect(result).not.toBeNull();
    const r = result!;
    expect(r.stats.boardsSearched).toBe(5);
    expect(r.stats.boardsFailed).toEqual([{ name: "Broken (greenhouse)", error: "HTTP 404" }]);
    expect(r.stats.duplicatesMerged).toBe(1); // Acme posted the same role on two boards
    expect(r.jobs.map((j) => j.title)).not.toContain("Account Executive");
    expect(r.jobs.map((j) => j.company).sort()).toEqual(["Acme", "BigCo", "Leverco"]);
    // the Workday job had no description; the orchestrator loaded it so skills could be compared
    expect(r.jobs.find((j) => j.company === "BigCo")!.reasons.join(" ")).toMatch(/covers 3 of 4 skills/);
    expect(r.jobs[0].score).toBeGreaterThanOrEqual(r.jobs[r.jobs.length - 1].score);
    expect(r.linkedin.length).toBe(2);
  });
  it("reports a clear error when filters match no companies", async () => {
    const events = [];
    for await (const e of runScout({ roles: ["AI Architect"], locations: "us", hours: 48 }, { agents: fakeAgents() as never, companies: [] })) events.push(e);
    expect(events.at(-1)).toMatchObject({ type: "error" });
  });
  it("builds Workday queries from the distinctive words of the roles", () => {
    expect(workdayQueries(["Director of Data", "Head of AI", "Machine Learning Architect", "Data Architect"])).toEqual(["data", "architect", "ai", "machine learning"]);
  });
});

describe("planner", () => {
  it("turns a plain-English goal into a plan; explicit filters win", async () => {
    setModelForTests(mockModel({ roles: ["Director of AI", "AI Architect"], locations: "bay", hours: 168, sectors: ["fintech"], stages: [], companies: [] }));
    const p = await plan({ goal: "Director of AI roles at Bay Area fintechs this week", roles: [], locations: "remote", hours: 0 });
    expect(p.roles).toEqual(["Director of AI", "AI Architect"]);
    expect(p.sectors).toEqual(["fintech"]);
    expect(p.locations).toBe("remote"); // the user's explicit choice
    expect(p.hours).toBe(168);
  });
  it("falls back to filters when no model is configured", async () => {
    const p = await plan({ goal: "anything", roles: ["Head of Data"], locations: "us", hours: 48 });
    expect(p.roles).toEqual(["Head of Data"]);
    expect(p.note).toMatch(/AI planning is off/);
  });
});

const analysis = (over: Partial<TailorOutput> = {}): TailorOutput => ({
  noPosting: false,
  headline: "Data & AI Leader | Agents and Evaluation",
  summary: "Data and AI leader with 14 years building data platforms and production AI agents.",
  skills: [{ label: "AI", items: "Multi-agent systems, MCP, RAG" }],
  experience: [{ i: 0, bullets: [{ src: "E0.1", text: "Raised model accuracy from 60% to 85–90% with an evaluation framework and LLM-as-judge.", reason: "evals keyword" }, { src: "E0.0", text: "Built a multi-agent search tool that cut a 4–6 hour task to under 10 minutes.", reason: "" }] }],
  must: [{ req: "Agents", before: 1, after: 1, evidence: "Apple" }, { req: "Kafka", before: 0, after: 0, evidence: "GAP: no Kafka" }],
  pref: [{ req: "Fintech", before: 1, after: 1, evidence: "TabaPay" }],
  seniority: { before: 12, after: 13, note: "" },
  domain: { before: 7, after: 8, note: "" },
  logistics: { score: 5, note: "" },
  keywords: [{ term: "LLM-as-judge", variants: ["llm-as-judge"], importance: "required" }, { term: "Snowflake", variants: ["snowflake"], importance: "preferred" }],
  gaps: ["Kafka"],
  confirm: ["Have you used Kafka in production?"],
  verdict: "Apply: strong agent and data leadership fit.",
  ...over,
});

describe("tailor agent", () => {
  it("applies edits and reorders bullets", () => {
    const { resume, fixes } = applyTailoring(RESUME, analysis());
    expect(resume.experience[0].bullets[0]).toMatch(/LLM-as-judge/);
    expect(resume.experience[1]).toEqual(RESUME.experience[1]); // untouched entry stays as is
    expect(resume.skills.map((s) => s.items).join(", ")).toContain("Snowflake"); // dropped skill group restored
    expect(fixes.some((f) => /Restored skills/.test(f))).toBe(true);
  });
  it("rejects invented numbers, banned buzzwords and unsupported new bullets", () => {
    const { resume, fixes } = applyTailoring(
      RESUME,
      analysis({
        experience: [
          { i: 0, bullets: [{ src: "E0.0", text: "Built a multi-agent search tool used by 500 designers.", reason: "" }, { src: "E0.1", text: "Spearheaded an evaluation framework.", reason: "" }, { src: null, text: "Led a team of 12.", reason: "" }] },
        ],
        summary: "A passionate, robust leader.",
      }),
    );
    expect(resume.experience[0].bullets).toEqual(RESUME.experience[0].bullets);
    expect(resume.summary).toBe(RESUME.summary);
    expect(fixes.join(" ")).toMatch(/number\(s\) 500/);
    expect(fixes.join(" ")).toMatch(/banned buzzword/);
    expect(fixes.join(" ")).toMatch(/new bullets need facts/);
  });
  it("runs end to end with a model and scores before/after", async () => {
    setModelForTests(mockModel(analysis()));
    const r = await tailor(RESUME, job({ title: "Head of AI", description: "x".repeat(300) }));
    expect(r.scoreAfter).toBeGreaterThanOrEqual(r.scoreBefore);
    expect(r.keywordCoverage.find((k) => k.term === "LLM-as-judge")).toMatchObject({ before: false, after: true });
  });
  it("refuses a posting with no description", async () => {
    setModelForTests(mockModel(analysis()));
    await expect(tailor(RESUME, job({ title: "Head of AI", description: "" }))).rejects.toThrow(/no description/);
  });
});

describe("docx export", () => {
  it("produces a Word file", async () => {
    const buf = await resumeToDocxBuffer(RESUME);
    expect(buf.subarray(0, 2).toString()).toBe("PK");
    expect(buf.length).toBeGreaterThan(5000);
  });
});
