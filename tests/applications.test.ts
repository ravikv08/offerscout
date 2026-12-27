import { describe, expect, it } from "vitest";
import { needsAttention, remove, setStage, summarise, type TrackedApplication, trackJob, update } from "../src/lib/applications";
import type { ScoredJob } from "../src/lib/types";
import { job } from "./helpers";

const scored = (over: Partial<ScoredJob> & { title: string }): ScoredJob => ({
  ...job(over),
  score: 78,
  matchedRole: "Head of AI",
  seniority: "director",
  reasons: [],
  ...over,
});

const days = (n: number) => new Date(Date.now() - n * 864e5).toISOString();

describe("tracking", () => {
  it("tracks a job once and keeps its score", () => {
    const j = scored({ title: "Head of AI", id: "greenhouse:acme:1" });
    const once = trackJob([], j);
    expect(once[0]).toMatchObject({ id: "greenhouse:acme:1", stage: "saved", score: 78, appliedAt: null });
    expect(trackJob(once, j)).toHaveLength(1);
  });

  it("records every stage change and stamps the application date on the first move", () => {
    const list = trackJob([], scored({ title: "Head of AI", id: "a" }));
    const applied = setStage(list, "a", "applied");
    expect(applied[0].appliedAt).not.toBeNull();
    const screened = setStage(applied, "a", "screen");
    expect(screened[0].history.map((h) => h.stage)).toEqual(["saved", "applied", "screen"]);
    // the application date is when it left "saved", not when it last moved
    expect(screened[0].appliedAt).toBe(applied[0].appliedAt);
  });

  it("ignores a no-op stage change and supports notes and removal", () => {
    const list = setStage(trackJob([], scored({ title: "x", id: "a" })), "a", "saved");
    expect(list[0].history).toHaveLength(1);
    expect(update(list, "a", { notes: "Referred by Dana" })[0].notes).toBe("Referred by Dana");
    expect(remove(list, "a")).toEqual([]);
  });
});

const app = (over: Partial<TrackedApplication>): TrackedApplication => ({
  id: "a",
  company: "Acme",
  title: "Head of AI",
  url: "",
  location: "",
  score: 70,
  stage: "applied",
  appliedAt: days(12),
  updatedAt: days(12),
  notes: "",
  nextStep: null,
  history: [{ stage: "applied", at: days(12) }],
  ...over,
});

describe("what needs attention", () => {
  it("puts an overdue next step above an application that has merely gone quiet", () => {
    const list = [
      app({ id: "quiet", updatedAt: days(14) }),
      app({ id: "due", updatedAt: days(1), nextStep: { what: "Send the follow-up", due: days(3) } }),
    ];
    const out = needsAttention(list);
    expect(out.map((o) => o.app.id)).toEqual(["due", "quiet"]);
    expect(out[0].reason).toMatch(/3 days overdue: Send the follow-up/);
  });

  it("says a step due today is due today", () => {
    const out = needsAttention([app({ nextStep: { what: "Email the recruiter", due: days(0) }, updatedAt: days(0) })]);
    expect(out[0].reason).toBe("Due today: Email the recruiter");
  });

  it("leaves a fresh application and a closed one alone", () => {
    expect(needsAttention([app({ updatedAt: days(2) })])).toEqual([]);
    expect(needsAttention([app({ stage: "rejected", updatedAt: days(90) })])).toEqual([]);
  });

  it("nags about a job saved and never applied to", () => {
    const out = needsAttention([app({ stage: "saved", appliedAt: null, updatedAt: days(9), history: [{ stage: "saved", at: days(9) }] })]);
    expect(out[0].reason).toMatch(/Saved 9 days ago and not applied to yet/);
  });

  it("uses a tighter window for later stages", () => {
    // 6 days quiet: fine after applying (10-day window), overdue in a final round (5-day window)
    expect(needsAttention([app({ updatedAt: days(6) })])).toEqual([]);
    expect(needsAttention([app({ stage: "final", updatedAt: days(6) })])).toHaveLength(1);
  });
});

describe("summary", () => {
  it("counts the funnel from history, so a rejection still counts the interview it reached", () => {
    const list = [
      app({ id: "1", stage: "rejected", history: [{ stage: "applied", at: days(30) }, { stage: "screen", at: days(25) }, { stage: "interviewing", at: days(20) }, { stage: "rejected", at: days(10) }] }),
      app({ id: "2", stage: "screen", history: [{ stage: "applied", at: days(9) }, { stage: "screen", at: days(4) }] }),
      app({ id: "3", stage: "applied", history: [{ stage: "applied", at: days(8) }] }),
      app({ id: "4", stage: "saved", appliedAt: null, history: [{ stage: "saved", at: days(1) }] }),
    ];
    const s = summarise(list);
    expect(s.total).toBe(4);
    expect(s.open).toBe(3); // the rejection is closed
    expect(s.byStage.rejected).toBe(1);
    // three were applied to; two got a human response; one reached an interview
    expect(s.responseRate).toBeCloseTo(2 / 3);
    expect(s.interviewRate).toBeCloseTo(1 / 3);
    expect(s.funnel.find((f) => f.stage === "screen")).toMatchObject({ reached: 2, rate: 2 / 3 });
    expect(s.funnel.find((f) => f.stage === "interviewing")).toMatchObject({ reached: 1, rate: 0.5 });
  });

  it("reports no rate rather than zero when nothing has been applied to", () => {
    const s = summarise([app({ stage: "saved", appliedAt: null, history: [{ stage: "saved", at: days(1) }] })]);
    expect(s.responseRate).toBeNull();
    expect(s.funnel[0].rate).toBeNull();
  });
});
