/**
 * Outreach agent: who to contact about one posting, and what to send them.
 *
 * Two halves, deliberately split. Finding people is deterministic — it builds LinkedIn people
 * searches the user opens themselves, because LinkedIn's terms forbid automated scraping and
 * OfferScout never fetches linkedin.com. Writing the message is the LLM's job, once per surface,
 * because a 300-character connection note and a paid InMail are different pieces of writing and a
 * single blob pasted into both reads as a template in at least one of them.
 *
 * Code then enforces what the surfaces enforce: LinkedIn silently truncates a connection note past
 * 300 characters, so a 340-character draft is a message whose ask gets cut off mid-sentence.
 */
import { generateText, Output } from "ai";
import { z } from "zod";
import { model } from "../llm";
import { subjectWords } from "../roles";
import type { Job, Resume } from "../types";
import { bulletSources, checkClaim, resumeView, THIRD_PARTY_GUARD } from "./truth";

/** LinkedIn's own limits. The note is a hard truncation; the rest are what gets read. */
export const LIMITS = { note: 300, inmailSubject: 60, inmailWords: 170, emailWords: 200 } as const;

export interface OutreachTarget {
  key: "hiring" | "recruiter" | "referral";
  label: string;
  why: string;
  links: { label: string; url: string }[];
}

/** Trim "Stripe, Inc." to "Stripe" so a people search isn't scoped to the legal entity. */
export function shortCompany(name: string): string {
  return name.replace(/\s*[,|]?\s*\b(inc|llc|ltd|corp|corporation|co|gmbh|plc|sa|ag|pbc)\b\.?\s*$/i, "").trim() || name;
}

/** Shared with the employer directory, so LinkedIn search URLs are built in exactly one place. */
export const peopleSearch = (query: string, degrees?: string[]) => {
  const p = new URLSearchParams({ keywords: query });
  if (degrees?.length) p.set("network", JSON.stringify(degrees));
  return `https://www.linkedin.com/search/results/people/?${p}`;
};

const orTerms = (a: string[]) => (a.length ? `(${a.map((x) => `"${x}"`).join(" OR ")})` : "");

/**
 * The three groups worth contacting: who owns the hire, who recruits for that team, and who could
 * introduce you. Deterministic, so it works with no model and costs nothing.
 */
export function outreachTargets(job: Job, resume: Resume | null): OutreachTarget[] {
  const co = shortCompany(job.company);
  // Seniority words are dropped: searching Anthropic for "manager" returns every manager there.
  const area = [...new Set(subjectWords(job.title))].slice(0, 4);
  const leaders = ["Head", "VP", "Director", "Senior Manager"];
  const past = (resume?.experience || []).map((e) => shortCompany(e.company)).filter((c) => c.toLowerCase() !== co.toLowerCase()).slice(0, 3);

  return [
    {
      key: "hiring",
      label: "The hiring team",
      why: `Leaders at ${co} whose remit covers ${area.join(", ") || job.title}. One of them most likely owns this hire — message the closest match, not all of them.`,
      links: [
        { label: "Leaders in this area", url: peopleSearch(`"${co}" ${orTerms(leaders)} ${orTerms(area)}`) },
        { label: "Anyone in this area", url: peopleSearch(`"${co}" ${orTerms(area)}`) },
      ],
    },
    {
      key: "recruiter",
      label: "The recruiter for this team",
      why: `Recruiters and sourcers at ${co}. Tell them you applied and include the job link — they can move your application out of the pile in a way nobody else can.`,
      links: [{ label: "Search recruiters", url: peopleSearch(`"${co}" (recruiter OR "talent acquisition" OR sourcer) ${orTerms(area)}`) }],
    },
    {
      key: "referral",
      label: "A warm intro or referral",
      why: `Your first-degree connections at ${co} first, then people a mutual can introduce you to${past.length ? `, then former colleagues from ${past.join(", ")}` : ""}. Most companies pay a referral bonus, so asking is doing them a favour too.`,
      links: [
        { label: "1st-degree at " + co, url: peopleSearch(`"${co}"`, ["F"]) },
        { label: "2nd-degree in this area", url: peopleSearch(`"${co}" ${orTerms(area)}`, ["S"]) },
        ...(past.length ? [{ label: "Former colleagues now at " + co, url: peopleSearch(`"${co}" ${orTerms(past)}`) }] : []),
      ],
    },
  ];
}

export const DraftSchema = z.object({
  note: z.string().describe(`LinkedIn connection note to the hiring lead, UNDER ${LIMITS.note} characters including spaces`),
  inmailSubject: z.string().describe(`InMail subject, under ${LIMITS.inmailSubject} characters, concrete. Never "Quick question" or "Opportunity"`),
  inmail: z.string().describe("InMail body, 120-160 words: two specific overlaps, one real result, one clear ask"),
  recruiterEmail: z.string().describe("short email to a recruiter who has your application, under 150 words"),
  referralAsk: z.string().describe("message to an existing contact asking for a referral; makes it easy to say no"),
  /** Resume bullet ids every figure above came from. */
  src: z.array(z.string()),
  angle: z.string().describe("one sentence: the overlap this outreach leads with, and why it is the strongest one"),
});
export type DraftOutput = z.infer<typeof DraftSchema>;

export interface OutreachResult {
  targets: OutreachTarget[];
  drafts: DraftOutput;
  /** Limit and grounding problems found after the model answered. */
  warnings: string[];
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

export function outreachPrompt(r: Resume, job: Job, facts = ""): string {
  return `You write outreach for one candidate about one job they are pursuing. You write the way a competent person writes to a stranger they respect: short, specific, no flattery, no selling. ${THIRD_PARTY_GUARD}

RULES
1. The RESUME and USER-CONFIRMED FACTS are the only source of truth. Never invent experience, employers, metrics or mutual connections.
2. Every figure you use must appear in a resume bullet, and you list the bullet ids you used in src.
3. Each surface is a different piece of writing, not the same text at four lengths:
   - note: under ${LIMITS.note} characters. One overlap, one sentence on why this role, no ask beyond connecting. Count the characters.
   - inmailSubject: under ${LIMITS.inmailSubject} characters, says something real about the fit.
   - inmail: 120-160 words. It costs the sender a paid credit, so it must earn a reply: two overlaps with this posting, one concrete result, one specific ask.
   - recruiterEmail: they already have the application. Give them the role, the link, and the one line that makes moving it forward easy.
   - referralAsk: written to someone who knows the candidate. Make saying no easy and costless.
4. Never claim to have used a tool or worked in a domain the resume does not show. Overlaps must be real.
5. No "I came across your profile", no "I hope this finds you well", no "passionate", no "excited about the opportunity".
6. Name the company as a person would say it, not its legal entity.

RESUME
${JSON.stringify(resumeView(r))}

USER-CONFIRMED FACTS
${facts.trim() || "(none)"}

JOB POSTING (${job.company}, ${job.title}${job.url ? ", " + job.url : ""})
${job.description.slice(0, 20000)}`;
}

/** Enforce the surface limits and check every figure against the bullets the model cited. */
export function checkDrafts(d: DraftOutput, resume: Resume, facts = ""): string[] {
  const warnings: string[] = [];
  if (d.note.length > LIMITS.note) {
    warnings.push(`The connection note is ${d.note.length} characters. LinkedIn cuts it off at ${LIMITS.note}, so trim it before sending.`);
  }
  if (d.inmailSubject.length > LIMITS.inmailSubject) {
    warnings.push(`The InMail subject is ${d.inmailSubject.length} characters; inboxes truncate it past about ${LIMITS.inmailSubject}.`);
  }
  if (words(d.inmail) > LIMITS.inmailWords) warnings.push(`The InMail runs to ${words(d.inmail)} words — long enough that people skim it. Cut it to about 150.`);
  if (words(d.recruiterEmail) > LIMITS.emailWords) warnings.push(`The recruiter email runs to ${words(d.recruiterEmail)} words. Shorter gets read.`);

  const sources = bulletSources(resume);
  const body = [d.note, d.inmail, d.recruiterEmail, d.referralAsk].join(" ");
  const { invented, unknownSources } = checkClaim(body, d.src, sources, facts);
  if (unknownSources.length) warnings.push(`A draft cited ${unknownSources.join(", ")}, which isn't a line in your resume. Check the claims before sending.`);
  if (invented.length) warnings.push(`A draft uses figures your resume doesn't state (${invented.join(", ")}). Fix or remove them before sending.`);
  return warnings;
}

export async function draftOutreach(resume: Resume, job: Job, facts = ""): Promise<OutreachResult> {
  const { output } = await generateText({
    model: model("smart"),
    output: Output.object({ schema: DraftSchema }),
    prompt: outreachPrompt(resume, job, facts),
  });
  return { targets: outreachTargets(job, resume), drafts: output, warnings: checkDrafts(output, resume, facts) };
}
