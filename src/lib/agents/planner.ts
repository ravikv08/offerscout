/**
 * Planner: turns a plain-English goal ("Director of AI roles at Bay Area fintech startups, posted this week")
 * into a concrete search plan. Explicit form fields always win over what the model infers.
 */
import { generateText, Output } from "ai";
import { z } from "zod";
import { llmAvailable, model } from "../llm";
import type { LocationPref, SearchPlan, SearchRequest, Sector, Stage } from "../types";

const SECTORS = ["ai", "fintech", "bigtech", "data", "infra", "health", "consumer", "other"] as const;
const STAGES = ["bigtech", "public", "late", "growth", "early"] as const;

const PlanSchema = z.object({
  roles: z.array(z.string()).describe("2-6 job titles to search for, e.g. 'Director of Data', 'AI Architect'"),
  locations: z.enum(["us", "bay", "remote"]),
  hours: z.number().describe("posted within N hours; 24, 48, 168 or 336"),
  sectors: z.array(z.enum(SECTORS)),
  stages: z.array(z.enum(STAGES)),
  companies: z.array(z.string()).describe("specific company names the user asked for, else empty"),
});

export const DEFAULT_ROLES = ["Director of Data", "Head of AI", "AI Architect", "Machine Learning Architect", "Data Architect", "Director of AI"];

export async function plan(req: SearchRequest): Promise<SearchPlan> {
  let inferred: z.infer<typeof PlanSchema> | null = null;
  let note: string | undefined;
  if (req.goal?.trim() && llmAvailable()) {
    try {
      const { output } = await generateText({
        model: model("fast"),
        output: Output.object({ schema: PlanSchema }),
        system:
          "You plan a job search. Read the user's goal and fill in the search plan. Use only what the goal says; leave sectors, stages and companies empty when it doesn't mention them. 'Bay Area' or a Bay Area city means locations=bay; 'remote' means remote; otherwise us. 'This week' is 168 hours, 'today' 24, 'two weeks' 336, default 48.",
        prompt: req.goal,
      });
      inferred = output;
    } catch (e) {
      note = "Couldn't read the goal automatically, so the search uses your filters only.";
    }
  } else if (req.goal?.trim()) {
    note = "AI planning is off on this server, so the search uses your filters only.";
  }

  const pick = <T,>(explicit: T[] | undefined, fromModel: T[] | undefined, fallback: T[]) => (explicit?.length ? explicit : fromModel?.length ? fromModel : fallback);
  const roles = pick(req.roles.filter(Boolean), inferred?.roles, DEFAULT_ROLES);
  const sectors = pick<Sector>(req.sectors, inferred?.sectors, []);
  const stages = pick<Stage>(req.stages, inferred?.stages, []);
  const companies = pick(req.companies, inferred?.companies, []);
  const locations: LocationPref = req.locations || inferred?.locations || "us";
  const hours = clampHours(req.hours || inferred?.hours || 48);

  return { roles, locations, hours, sectors, stages, companies, agents: [], note };
}

export const clampHours = (h: number) => Math.min(336, Math.max(24, Math.round(h)));
