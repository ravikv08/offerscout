import { afterEach, describe, expect, it } from "vitest";
import { type InterviewOutput, prepareInterview, verifyStories } from "../src/lib/agents/interview";
import { checkClaim, numbersIn } from "../src/lib/agents/truth";
import { setModelForTests } from "../src/lib/llm";
import { job, mockModel, RESUME } from "./helpers";

afterEach(() => setModelForTests(null));

/** RESUME bullets: E0.0 "4–6 hour task to under 10 minutes", E0.1 "60% to 85–90%", E1.0 "costs 30%". */
const story = (over: Partial<InterviewOutput["stories"][number]> = {}) => ({
  question: "Tell me about a time you shipped something ambiguous.",
  src: ["E0.0"],
  situation: "A research task at Apple took analysts 4–6 hours each time.",
  action: "Built a multi-agent search tool over the internal corpus.",
  result: "The same task finished in under 10 minutes.",
  followUps: ["How did you evaluate it?"],
  ...over,
});

const prep = (over: Partial<InterviewOutput> = {}): InterviewOutput => ({
  noPosting: false,
  rounds: [{ kind: "recruiter", name: "Recruiter screen", focus: "Level and comp", prep: "Know your range." }],
  questions: [{ q: "How do you evaluate an agent?", kind: "technical", why: "Checks whether evals are real or aspirational.", approach: "Walk through the framework from Apple." }],
  stories: [story()],
  gaps: [{ gap: "Kafka", say: "I haven't run Kafka in production; the closest is streaming on Databricks." }],
  askThem: ["Which team owns the evaluation harness today?"],
  closing: "Ask for the offer timeline and restate the one problem you'd start on.",
  ...over,
});

describe("grounding helpers", () => {
  it("compares numbers the way a reader would", () => {
    expect([...numbersIn("cut 4,500 rows by 30%")]).toEqual(["4500", "30%"]);
  });
  it("accepts figures from a cited bullet and rejects the rest", () => {
    const sources = new Map([["E0.0", "Built a tool that cut a 4–6 hour task to under 10 minutes."]]);
    expect(checkClaim("cut it from 4–6 hours to 10 minutes", ["E0.0"], sources).invented).toEqual([]);
    expect(checkClaim("used by 500 designers", ["E0.0"], sources).invented).toEqual(["500"]);
    expect(checkClaim("anything", ["E9.9"], sources).unknownSources).toEqual(["E9.9"]);
  });
  it("lets confirmed facts authorise a figure the resume lacks", () => {
    const sources = new Map([["E1.1", "Hired and led a team of engineers and analysts."]]);
    expect(checkClaim("led a team of 12", ["E1.1"], sources, "Team size was 12.").invented).toEqual([]);
  });
});

describe("interview agent", () => {
  it("keeps stories the resume backs up", () => {
    const { prep: kept, rejected } = verifyStories(prep(), RESUME);
    expect(kept.stories).toHaveLength(1);
    expect(rejected).toEqual([]);
  });

  it("drops a story that invents a metric, and says which", () => {
    const { prep: kept, rejected } = verifyStories(prep({ stories: [story({ result: "Adoption reached 500 analysts in 90 days." })] }), RESUME);
    expect(kept.stories).toHaveLength(0);
    expect(rejected[0].reason).toMatch(/figures your resume doesn't state \(500/);
  });

  it("drops a story that cites a bullet you don't have", () => {
    const { rejected } = verifyStories(prep({ stories: [story({ src: ["E7.2"] })] }), RESUME);
    expect(rejected[0].reason).toMatch(/E7\.2.*isn't a line in your resume/);
  });

  it("drops a story with no source at all", () => {
    const { rejected } = verifyStories(prep({ stories: [story({ src: [] })] }), RESUME);
    expect(rejected[0].reason).toMatch(/cited no resume bullet/);
  });

  it("keeps the good stories when only some fail", () => {
    const { prep: kept, rejected } = verifyStories(prep({ stories: [story(), story({ question: "Bad one", result: "Saved $4,000,000." })] }), RESUME);
    expect(kept.stories.map((s) => s.question)).toEqual([prep().stories[0].question]);
    expect(rejected).toHaveLength(1);
  });

  it("runs end to end against a model", async () => {
    setModelForTests(mockModel(prep()));
    const r = await prepareInterview(RESUME, job({ title: "Head of AI", description: "x".repeat(300) }));
    expect(r.prep.rounds[0].name).toBe("Recruiter screen");
    expect(r.prep.stories).toHaveLength(1);
    expect(r.rejected).toEqual([]);
  });

  it("refuses a posting with no description, and a posting that isn't one", async () => {
    setModelForTests(mockModel(prep()));
    await expect(prepareInterview(RESUME, job({ title: "Head of AI", description: "" }))).rejects.toThrow(/no description/);
    setModelForTests(mockModel(prep({ noPosting: true })));
    await expect(prepareInterview(RESUME, job({ title: "Head of AI", description: "x".repeat(300) }))).rejects.toThrow(/isn't a job description/);
  });
});
