import { afterEach, describe, expect, it } from "vitest";
import { checkDrafts, type DraftOutput, draftOutreach, LIMITS, outreachTargets, shortCompany } from "../src/lib/agents/outreach";
import { setModelForTests } from "../src/lib/llm";
import { job, mockModel, RESUME } from "./helpers";

afterEach(() => setModelForTests(null));

const drafts = (over: Partial<DraftOutput> = {}): DraftOutput => ({
  note: "Saw the AI platform role. I built a multi-agent search tool at Apple that cut a 4–6 hour research task to under 10 minutes, which looks close to the agent work you describe. Would like to connect.",
  inmailSubject: "Agent evaluation at Apple, and your platform role",
  inmail: "I read the posting for the AI platform role and two things lined up. ".repeat(4),
  recruiterEmail: "I applied to the AI platform role this morning. The short version: I built the agent search tool at Apple and raised its accuracy from 60% to 85–90% with an evaluation framework.",
  referralAsk: "No pressure at all, but if you know the team hiring for the AI platform role, I'd value a pointer. Happy to send a short blurb you can forward, or drop it entirely.",
  src: ["E0.0", "E0.1"],
  angle: "The agent evaluation work is the strongest overlap with what the posting weights.",
  ...over,
});

describe("outreach targets", () => {
  it("trims a legal entity to the name people say", () => {
    expect(shortCompany("Stripe, Inc.")).toBe("Stripe");
    expect(shortCompany("Acme Corp")).toBe("Acme");
    expect(shortCompany("Databricks")).toBe("Databricks");
  });

  it("builds the three groups and never links to a scrape", () => {
    const t = outreachTargets(job({ title: "Director of AI Platform", company: "Stripe, Inc." }), RESUME);
    expect(t.map((x) => x.key)).toEqual(["hiring", "recruiter", "referral"]);
    const urls = t.flatMap((x) => x.links.map((l) => l.url));
    expect(urls.every((u) => u.startsWith("https://www.linkedin.com/search/results/people/"))).toBe(true);
    expect(urls.join(" ")).toContain("Stripe");
    expect(urls.join(" ")).not.toContain("Stripe%2C+Inc");
  });

  it("searches on what the role is about, not how senior it is", () => {
    // "Manager of Applied AI Architecture" must not search Anthropic for every manager it employs.
    const urls = outreachTargets(job({ title: "Manager of Applied AI Architecture, FSI", company: "Anthropic" }), null)
      .flatMap((x) => x.links.map((l) => decodeURIComponent(l.url)));
    expect(urls.join(" ")).toContain('"applied"');
    expect(urls.some((u) => /"manager"/.test(u))).toBe(false);
  });

  it("offers former colleagues only when the resume names other employers", () => {
    const withResume = outreachTargets(job({ title: "Head of AI", company: "Acme" }), RESUME);
    expect(withResume[2].links.some((l) => /Former colleagues/.test(l.label))).toBe(true);
    const without = outreachTargets(job({ title: "Head of AI", company: "Acme" }), null);
    expect(without[2].links.some((l) => /Former colleagues/.test(l.label))).toBe(false);
  });
});

describe("outreach guardrails", () => {
  it("passes drafts that fit the surfaces and cite real bullets", () => {
    expect(checkDrafts(drafts(), RESUME)).toEqual([]);
  });

  it("catches a connection note LinkedIn would truncate", () => {
    const w = checkDrafts(drafts({ note: "x".repeat(LIMITS.note + 40) }), RESUME);
    expect(w[0]).toMatch(new RegExp(`${LIMITS.note + 40} characters`));
    expect(w[0]).toMatch(/cuts it off/);
  });

  it("catches an InMail subject that will be truncated in the inbox", () => {
    expect(checkDrafts(drafts({ inmailSubject: "y".repeat(LIMITS.inmailSubject + 5) }), RESUME).join(" ")).toMatch(/subject is 65 characters/);
  });

  it("catches an InMail long enough to be skimmed", () => {
    expect(checkDrafts(drafts({ inmail: "word ".repeat(LIMITS.inmailWords + 10) }), RESUME).join(" ")).toMatch(/words/);
  });

  it("catches a figure that is not in the cited bullets", () => {
    expect(checkDrafts(drafts({ recruiterEmail: "I led a team of 40 engineers." }), RESUME).join(" ")).toMatch(/figures your resume doesn't state \(40\)/);
  });

  it("runs end to end and returns targets alongside the drafts", async () => {
    setModelForTests(mockModel(drafts()));
    const r = await draftOutreach(RESUME, job({ title: "Head of AI", description: "Lead the AI org." }));
    expect(r.targets).toHaveLength(3);
    expect(r.drafts.inmailSubject).toMatch(/Apple/);
    expect(r.warnings).toEqual([]);
  });
});
