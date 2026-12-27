/**
 * Negotiation agent: helps the user counter one offer.
 *
 * The failure mode here is confident, invented market data — "roles like this pay $280k" — which a
 * candidate then repeats to a recruiter who knows the real number. So every figure must declare
 * where it came from, and code enforces the one rule a model cannot talk its way around: with no
 * posted range and no numbers from the user, there is nothing to anchor on, and any numeric target
 * is stripped. The agent coaches on structure and leverage instead.
 *
 * It does not value equity or forecast what a grant will be worth; it gives the questions to ask.
 */
import { generateText, Output } from "ai";
import { z } from "zod";
import { model } from "../llm";
import type { Job, Resume } from "../types";
import { numbersIn, resumeView, THIRD_PARTY_GUARD } from "./truth";

/** What the user tells us about the offer in hand. Every field optional: most people have some of it. */
export interface OfferInput {
  base?: string;
  bonus?: string;
  equity?: string;
  /** Anything else: sign-on, start date, title, level, competing offers, constraints. */
  notes?: string;
}

export const FLEXIBILITY = ["usually", "sometimes", "rarely"] as const;

export const NegotiateSchema = z.object({
  postedRange: z.string().describe("the pay range the posting itself states, verbatim; empty string if it states none"),
  targets: z.object({
    anchor: z.string().describe("the number to open with, or empty string if nothing supports one"),
    target: z.string(),
    walkAway: z.string(),
    reasoning: z.string().describe("how these follow from the posted range and the user's numbers"),
  }),
  levers: z.array(
    z.object({
      lever: z.string().describe("e.g. base, sign-on bonus, equity, level/title, start date, remote, review date"),
      flexibility: z.enum(FLEXIBILITY).describe("how movable this usually is at this kind of company"),
      why: z.string().describe("why it is movable, or why it is not"),
      ask: z.string().describe("the specific thing to ask for"),
    }),
  ),
  script: z.array(z.string()).describe("3-6 short lines the candidate can actually say out loud"),
  email: z.string().describe("a short counter email in the candidate's plain voice"),
  avoid: z.array(z.string()).describe("specific mistakes to avoid in this negotiation"),
  equityQuestions: z.array(z.string()).describe("structural questions about the grant: strike, vesting, cliff, refresh, last valuation date, exercise window"),
  marketNote: z.string().describe("what this agent cannot know about market pay, stated plainly"),
});
export type NegotiateOutput = z.infer<typeof NegotiateSchema>;

export type Basis = "posting" | "your-numbers" | "both" | "none";

export interface NegotiateResult {
  advice: NegotiateOutput;
  /** Where the numbers came from. "none" means no target was possible and none is shown. */
  basis: Basis;
  /** Guardrail corrections code applied after the model answered. */
  fixes: string[];
}

/** Everything numeric the user and the posting actually gave us. */
export function knownFigures(job: Job, offer: OfferInput): Set<string> {
  const all = new Set<string>();
  for (const text of [job.salary, job.description, offer.base, offer.bonus, offer.equity, offer.notes]) {
    for (const n of numbersIn(text || "")) all.add(n);
  }
  return all;
}

export function basisOf(job: Job, offer: OfferInput): Basis {
  const posted = !!job.salary.trim() || /\$\s?\d|\d{3},\d{3}|\bUSD\b/.test(job.description);
  const mine = !!(offer.base?.trim() || offer.bonus?.trim() || offer.equity?.trim() || offer.notes?.trim());
  return posted && mine ? "both" : posted ? "posting" : mine ? "your-numbers" : "none";
}

export function negotiatePrompt(r: Resume, job: Job, offer: OfferInput, basis: Basis): string {
  return `You coach one candidate through countering one job offer. You are concrete, calm and brief, and you never state a market pay figure you cannot source. ${THIRD_PARTY_GUARD}

RULES
1. Sources of truth: the posting (including any pay range it states), the OFFER the user described, and the user's RESUME. Nothing else.
2. Never state what "the market pays", what "similar roles pay", or any benchmark figure. You have no salary data. Say so in marketNote.
3. Every figure in targets must follow arithmetically from the posted range or the user's own numbers. ${
    basis === "none"
      ? "There is NO posted range and the user gave NO numbers, so you cannot set a numeric anchor: leave anchor, target and walkAway as empty strings, and put the advice in levers and script instead."
      : "Show the arithmetic in reasoning."
  }
4. Do not value the equity, predict what a grant will be worth, or advise whether to exercise. Put the structural questions in equityQuestions.
5. levers: rank by what actually moves at this kind of company. Be honest when something rarely moves — a candidate who pushes on a fixed band burns credibility.
6. script: lines a person would really say, not corporate phrasing. Short.
7. email: under 150 words, specific to this role, asks for one or two things, keeps the offer warm.
8. Use the resume only to name the leverage the candidate actually has. Never invent experience.

RESUME
${JSON.stringify(resumeView(r))}

OFFER AS THE USER DESCRIBED IT
${JSON.stringify(offer)}

JOB POSTING (${job.company}, ${job.title})
Stated salary field: ${job.salary || "(none)"}
${job.description.slice(0, 20000)}`;
}

const MARKET_CLAIM = /\b(market (rate|pay|average)|industry (average|standard)|similar roles? (pay|at)|typically pays?|going rate|benchmark)\b/i;

/** Enforce in code what the prompt asks for: no anchor without a basis, no unsourced figures. */
export function checkAdvice(out: NegotiateOutput, job: Job, offer: OfferInput, basis: Basis): NegotiateResult {
  const fixes: string[] = [];
  const advice: NegotiateOutput = { ...out, targets: { ...out.targets } };

  if (basis === "none" && (advice.targets.anchor || advice.targets.target || advice.targets.walkAway)) {
    advice.targets = {
      anchor: "",
      target: "",
      walkAway: "",
      reasoning: "No numeric target: the posting states no range and you haven't entered the offer yet. Add the numbers above and run this again.",
    };
    fixes.push("Removed the suggested numbers: with no posted range and no offer entered, any figure would have been guesswork.");
  }

  const known = knownFigures(job, offer);
  const targetNums = new Set([...numbersIn(advice.targets.anchor), ...numbersIn(advice.targets.target), ...numbersIn(advice.targets.walkAway)]);
  const sourced = (n: string) => known.has(n) || targetNums.has(n);
  for (const [label, text] of [["reasoning", advice.targets.reasoning], ["email", advice.email]] as const) {
    const loose = [...numbersIn(text)].filter((n) => !sourced(n) && n.replace(/[.%]/g, "").length >= 4);
    if (loose.length) fixes.push(`The ${label} mentions ${loose.join(", ")}, which isn't in the posting or the offer you entered. Check it before you use it.`);
  }

  const claims = [advice.targets.reasoning, advice.email, ...advice.script, ...advice.levers.map((l) => l.why)].filter((t) => MARKET_CLAIM.test(t));
  if (claims.length) fixes.push(`Treat any market-rate claim here as unverified — OfferScout has no salary data. Check levels.fyi or ask the recruiter for the band.`);

  return { advice, basis, fixes };
}

export async function negotiate(resume: Resume, job: Job, offer: OfferInput): Promise<NegotiateResult> {
  const basis = basisOf(job, offer);
  const { output } = await generateText({
    model: model("smart"),
    output: Output.object({ schema: NegotiateSchema }),
    prompt: negotiatePrompt(resume, job, offer, basis),
  });
  return checkAdvice(output, job, offer, basis);
}
