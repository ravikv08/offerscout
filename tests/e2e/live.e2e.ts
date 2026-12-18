/**
 * Live end-to-end tests against the real careers-board APIs, through the agents and the API route handlers.
 * Run: npm run e2e   (needs internet access to Greenhouse, Lever, Ashby and Workday)
 */
import { describe, expect, it } from "vitest";
import { COMPANIES } from "../../src/lib/companies";
import { pool } from "../../src/lib/http";
import { ATS_AGENTS } from "../../src/lib/agents/sources";
import { scout } from "../../src/lib/agents/orchestrator";
import { resolveOnCompanyBoard } from "../../src/lib/agents/linkedin";
import { jobFromUrl } from "../../src/lib/agents/url";
import { resumeToDocxBuffer } from "../../src/lib/resume/docx";
import { RESUME } from "../helpers";
import type { Ats, Job } from "../../src/lib/types";

const sample: Partial<Record<Ats, Job>> = {};

describe("live: every company board answers", () => {
  it("lists postings from each registered board", async () => {
    const res = await pool(COMPANIES, 8, async (c) => {
      const jobs = await ATS_AGENTS[c.ats].list(c, ["data", "ai"]);
      if (jobs.length && !sample[c.ats]) sample[c.ats] = jobs[0];
      return jobs.length;
    });
    const report = COMPANIES.map((c, i) => ({ company: c.name, ats: c.ats, token: c.token, result: res[i] instanceof Error ? `FAIL ${(res[i] as Error).message}` : `${res[i]} postings` }));
    console.table(report);
    const failed = report.filter((r) => r.result.startsWith("FAIL"));
    if (failed.length) console.log("FAILED BOARDS:", JSON.stringify(failed));
    expect(failed.length).toBe(0);
  });
});

describe("live: single postings by link (URL agent)", () => {
  for (const ats of ["greenhouse", "lever", "ashby", "workday"] as Ats[]) {
    it(`${ats}: reads a full posting from its link`, async () => {
      const s = sample[ats];
      expect(s, `no ${ats} sample from the board test`).toBeTruthy();
      const j = await jobFromUrl(s!.url);
      expect(j).not.toBeNull();
      expect(j!.title).toBe(s!.title);
      expect(j!.description.length).toBeGreaterThan(200);
    });
  }
});

describe("live: LinkedIn agent resolves to the company board", () => {
  it("finds a real Greenhouse posting by title and company", async () => {
    const s = sample.greenhouse!;
    const co = COMPANIES.find((c) => c.ats === "greenhouse" && s.id.split(":")[1] === c.token)!;
    const r = await resolveOnCompanyBoard(s.title, co.name);
    expect(r.job?.title).toBe(s.title);
  });
});

describe("live: orchestrator end to end", () => {
  it("scouts all boards, scores and ranks", async () => {
    const { events, result } = await scout({
      roles: ["Director of Data", "Head of AI", "AI Architect", "Data Architect", "Machine Learning Engineer"],
      locations: "us",
      hours: 336,
      resumeText: "Python SQL Snowflake Databricks AWS Kafka machine learning LLM RAG MCP agents data governance roadmap hiring",
    });
    const r = result!;
    console.log("stats", JSON.stringify(r.stats), "agents", JSON.stringify(events.filter((e) => e.type === "agent")));
    console.table(r.jobs.slice(0, 15).map((j) => ({ score: j.score, company: j.company, title: j.title, location: j.location.slice(0, 40), source: j.source })));
    expect(r.jobs.length).toBeGreaterThan(5);
    expect(r.stats.boardsFailed.length).toBeLessThan(3);
    for (const j of r.jobs) {
      expect(j.score).toBeGreaterThanOrEqual(0);
      expect(j.url).toMatch(/^https:\/\//);
    }
  });
});

/** The API routes are plain Web handlers, so the e2e suite calls them directly: same code path as production, no server needed. */
import { POST as scoutPOST } from "../../src/app/api/scout/route";
import { POST as jobPOST } from "../../src/app/api/job/route";
import { POST as docxPOST } from "../../src/app/api/resume/docx/route";
import { POST as parsePOST } from "../../src/app/api/resume/parse/route";
import { GET as healthGET } from "../../src/app/api/health/route";

const post = (body: unknown) => new Request("http://local/api", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}` }, body: JSON.stringify(body) });

describe("live: HTTP API handlers", () => {
  it("health", async () => {
    expect(await healthGET().json()).toMatchObject({ ok: true, product: "OfferScout" });
  });
  it("scout streams agent events and a result", async () => {
    const res = await scoutPOST(post({ roles: ["Director of Data", "AI Architect"], locations: "us", hours: 336, sectors: ["fintech"] }));
    expect(res.headers.get("content-type")).toMatch(/event-stream/);
    const events = (await res.text()).split("\n\n").filter(Boolean).map((l) => JSON.parse(l.replace(/^data: /, "")));
    expect(events[0].type).toBe("plan");
    expect(events.some((e) => e.type === "agent" && e.agent === "Greenhouse agent" && e.status === "done")).toBe(true);
    const result = events.at(-1);
    expect(result.type).toBe("result");
    console.log("API scout matched", result.stats.matched, "of", result.stats.postingsSeen, "postings");
  });
  it("job link + LinkedIn link handling", async () => {
    const ok = await jobPOST(post({ url: sample.greenhouse!.url }));
    expect(ok.status).toBe(200);
    const li = await jobPOST(post({ url: "https://www.linkedin.com/jobs/view/4012345678/" }));
    expect(li.status).toBe(422);
    expect((await li.json()).needs).toEqual(["title", "company"]);
    const gone = await jobPOST(post({ url: "https://boards.greenhouse.io/stripe/jobs/1" }));
    expect(gone.status).toBe(404);
  });
  it("resume round trip: docx export, then parse it back", async () => {
    const dx = await docxPOST(post({ resume: RESUME }));
    expect(dx.status).toBe(200);
    const fd = new FormData();
    fd.append("file", new File([new Uint8Array(await dx.arrayBuffer())], "resume.docx"));
    const parsed = await (await parsePOST(new Request("http://local/api", { method: "POST", body: fd }))).json();
    expect(parsed.text).toContain("Raised model accuracy from 60% to 85–90%");
  });
  it("rejects bad input cleanly", async () => {
    expect((await scoutPOST(post({ hours: 9999 }))).status).toBe(400);
    expect((await jobPOST(post({ url: "x" }))).status).toBe(400);
  });
});

it("docx builder works offline too", async () => {
  expect((await resumeToDocxBuffer(RESUME)).length).toBeGreaterThan(5000);
});
