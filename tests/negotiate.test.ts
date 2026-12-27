import { afterEach, describe, expect, it } from "vitest";
import { basisOf, checkAdvice, negotiate, type NegotiateOutput } from "../src/lib/agents/negotiate";
import { setModelForTests } from "../src/lib/llm";
import { job, mockModel, RESUME } from "./helpers";

afterEach(() => setModelForTests(null));

const advice = (over: Partial<NegotiateOutput> = {}): NegotiateOutput => ({
  postedRange: "$240,000 – $280,000",
  targets: { anchor: "$285,000", target: "$275,000", walkAway: "$250,000", reasoning: "Top of the posted $240,000–$280,000 band, nudged for the agent work they weight most." },
  levers: [{ lever: "Sign-on bonus", flexibility: "usually", why: "It doesn't touch the band or internal equity.", ask: "Ask for a one-time sign-on to bridge the gap." }],
  script: ["I'm excited about the role. The band you shared tops out at 280, and I'd be ready to sign at 275."],
  email: "Thanks for the offer. Based on the $240,000–$280,000 band you shared, I'd be ready to sign at $275,000.",
  avoid: ["Don't name a number before they share the band."],
  equityQuestions: ["What was the strike price set at, and when was the last 409A?"],
  marketNote: "OfferScout has no salary data: nothing here is a market benchmark.",
  ...over,
});

const posted = job({ title: "Head of AI", salary: "USD 240,000–280,000", description: "Lead the AI org." });
const bare = job({ title: "Head of AI", description: "Lead the AI org." });

describe("negotiation basis", () => {
  it("reads where the numbers can come from", () => {
    expect(basisOf(posted, {})).toBe("posting");
    expect(basisOf(bare, { base: "250k" })).toBe("your-numbers");
    expect(basisOf(posted, { base: "250k" })).toBe("both");
    expect(basisOf(bare, {})).toBe("none");
  });
  it("counts a range in the description, not just the salary field", () => {
    expect(basisOf(job({ title: "x", description: "The range for this role is $240,000 to $280,000." }), {})).toBe("posting");
  });
});

describe("negotiation guardrails", () => {
  it("keeps targets that follow from the posted band", () => {
    const r = checkAdvice(advice(), posted, {}, "posting");
    expect(r.advice.targets.anchor).toBe("$285,000");
    expect(r.fixes).toEqual([]);
  });

  it("strips numeric targets when nothing supports them", () => {
    const r = checkAdvice(advice(), bare, {}, "none");
    expect(r.advice.targets).toMatchObject({ anchor: "", target: "", walkAway: "" });
    expect(r.advice.targets.reasoning).toMatch(/No numeric target/);
    expect(r.fixes[0]).toMatch(/would have been guesswork/);
  });

  it("flags a market-rate claim as unverified", () => {
    const r = checkAdvice(advice({ script: ["The market rate for this role is 300."] }), posted, {}, "posting");
    expect(r.fixes.join(" ")).toMatch(/no salary data/);
  });

  it("flags a figure that is in neither the posting nor the offer", () => {
    const r = checkAdvice(advice({ email: "Comparable roles pay $320,000, so I'd want $275,000." }), posted, {}, "posting");
    expect(r.fixes.join(" ")).toMatch(/320000/);
  });

  it("treats the user's own numbers as a source", () => {
    const r = checkAdvice(
      advice({
        postedRange: "",
        targets: { anchor: "$310,000", target: "$300,000", walkAway: "$285,000", reasoning: "Your competing offer is $310,000, so that is the anchor." },
        email: "I have a competing offer at $310,000 and would rather be here. Can you get to $300,000?",
      }),
      bare,
      { notes: "Competing offer at $310,000" },
      "your-numbers",
    );
    expect(r.fixes).toEqual([]);
  });

  it("runs end to end and reports the basis", async () => {
    setModelForTests(mockModel(advice()));
    const r = await negotiate(RESUME, posted, { base: "$250,000" });
    expect(r.basis).toBe("both");
    expect(r.advice.levers[0].flexibility).toBe("usually");
  });
});
