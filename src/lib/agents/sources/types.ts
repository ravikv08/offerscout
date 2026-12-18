import type { Ats, Company, Job } from "../../types";

/** A specialist agent that reads one applicant-tracking system's public API. */
export interface AtsAgent {
  ats: Ats;
  /** List open postings at a company. `queries` lets search-based systems (Workday) narrow the list. */
  list(company: Company, queries: string[]): Promise<Job[]>;
  /** One posting with its full description. */
  get(token: string, externalId: string, companyName?: string): Promise<Job>;
}

export const jobId = (source: string, token: string, ext: string | number) => `${source}:${token}:${ext}`;
