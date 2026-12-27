/**
 * Interview agent: turns one posting plus the user's resume into a prep pack — the likely loop,
 * the questions each round really tests, and answer-ready stories built from the user's own bullets.
 *
 * Why the stories cite sources: an interview story that contains an invented metric is worse than
 * no story at all, because the candidate has to defend it live, in front of someone who will ask a
 * follow-up. So every story names the resume bullets it came from (`src: ["E0.1"]`) and code checks
 * its figures against those bullets before the user ever sees it. A story that fails is reported,
 * not quietly shown.
 */
import { generateText, Output } from "ai";
import { z } from "zod";
import { model } from "../llm";
import type { Job, Resume } from "../types";
import { bulletSources, checkClaim, resumeView, THIRD_PARTY_GUARD } from "./truth";

export const ROUND_KINDS = ["recruiter", "hiring-manager", "technical", "panel", "executive", "case", "references"] as const;
export const QUESTION_KINDS = ["technical", "behavioural", "leadership", "domain", "logistics"] as const;

const StorySchema = z.object({
  question: z.string().describe("the question this story answers, in the interviewer's words"),
  src: z.array(z.string()).describe("resume bullet ids this is built from, e.g. ['E0.1']; never empty"),
  situation: z.string(),
  action: z.string(),
  result: z.string(),
  followUps: z.array(z.string()).describe("1-3 follow-up questions an interviewer would ask next"),
});

export const InterviewSchema = z.object({
  noPosting: z.boolean().describe("true only if the text is not a real job description"),
  rounds: z.array(z.object({ kind: z.enum(ROUND_KINDS), name: z.string(), focus: z.string(), prep: z.string() })),
  questions: z.array(
    z.object({
      q: z.string(),
      kind: z.enum(QUESTION_KINDS),
      why: z.string().describe("what the interviewer is actually checking"),
      approach: z.string().describe("how to answer, grounded in this candidate's experience"),
    }),
  ),
  stories: z.array(StorySchema),
  gaps: z.array(z.object({ gap: z.string(), say: z.string().describe("an honest line that addresses it without claiming it") })),
  askThem: z.array(z.string()).describe("questions worth asking, specific to this company and role"),
  closing: z.string().describe("one sentence on how to close the final round"),
});
export type InterviewOutput = z.infer<typeof InterviewSchema>;

export interface InterviewResult {
  prep: InterviewOutput;
  /** Stories whose figures code could not trace back to the cited bullets; removed from `prep`. */
  rejected: { question: string; reason: string }[];
}

export function interviewPrompt(r: Resume, job: Job, facts = ""): string {
  return `You prepare one candidate for one interview loop. You are specific and factual, and you never put a claim in the candidate's mouth that their resume does not support. ${THIRD_PARTY_GUARD}

RULES
1. The RESUME and the USER-CONFIRMED FACTS are the only source of truth about the candidate. Never invent employers, titles, dates, metrics, tools or results.
2. Every story is built from real resume bullets and lists their ids in src. Rephrasing is expected; new figures are not. Each figure in a story must appear in a bullet you cited or in the confirmed facts.
3. Write 4-6 stories covering the requirements this posting weights most heavily. Situation and action in 1-2 sentences each; result states the outcome the bullet actually claims.
4. Write 8-12 questions across the kinds, weighted to what the posting emphasises. "why" says what is really being tested, not a restatement of the question.
5. Rounds: the loop this company and level would realistically run. If the posting names its process, follow it; otherwise infer from the role and say what the prep is for each.
6. gaps: requirements the resume does not cover. "say" is an honest line that acknowledges it and redirects to adjacent real experience — never a claim of the missing skill.
7. askThem: questions that could only be asked about this role, drawn from the posting. No generic "what's the culture like".
8. If the text is not a real job description, set noPosting true and leave the rest empty.

RESUME
${JSON.stringify(resumeView(r))}

USER-CONFIRMED FACTS
${facts.trim() || "(none)"}

JOB POSTING (${job.company}, ${job.title}${job.url ? ", " + job.url : ""})
${job.description.slice(0, 30000)}`;
}

/** Drop stories whose numbers aren't in the bullets they cite. Returns the kept pack and what went. */
export function verifyStories(out: InterviewOutput, resume: Resume, facts = ""): InterviewResult {
  const sources = bulletSources(resume);
  const rejected: InterviewResult["rejected"] = [];
  const stories = out.stories.filter((s) => {
    if (!s.src.length) {
      rejected.push({ question: s.question, reason: "The story cited no resume bullet, so nothing backs it up." });
      return false;
    }
    const { invented, unknownSources } = checkClaim([s.situation, s.action, s.result].join(" "), s.src, sources, facts);
    if (unknownSources.length) {
      rejected.push({ question: s.question, reason: `It cited ${unknownSources.join(", ")}, which isn't a line in your resume.` });
      return false;
    }
    if (invented.length) {
      rejected.push({ question: s.question, reason: `It used figures your resume doesn't state (${invented.join(", ")}).` });
      return false;
    }
    return true;
  });
  return { prep: { ...out, stories }, rejected };
}

export async function prepareInterview(resume: Resume, job: Job, facts = ""): Promise<InterviewResult> {
  if (job.description.trim().length < 200) {
    throw new Error("This posting has no description loaded yet. Open it, or paste the description, then try again.");
  }
  const { output } = await generateText({
    model: model("smart"),
    output: Output.object({ schema: InterviewSchema }),
    prompt: interviewPrompt(resume, job, facts),
  });
  if (output.noPosting) {
    throw new Error("That text isn't a job description (it looks like a login page or a list of jobs). Paste the posting itself.");
  }
  return verifyStories(output, resume, facts);
}
