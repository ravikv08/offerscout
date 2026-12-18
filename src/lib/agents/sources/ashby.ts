import { fetchJSON } from "../../http";
import { workTypeOf } from "../../roles";
import { htmlToText } from "../../text";
import type { Company, Job } from "../../types";
import { jobId, type AtsAgent } from "./types";

interface AshbyJob {
  id: string;
  title: string;
  location?: string;
  secondaryLocations?: { location: string }[];
  isRemote?: boolean;
  workplaceType?: string;
  publishedAt?: string;
  jobUrl: string;
  isListed?: boolean;
  descriptionPlain?: string;
  descriptionHtml?: string;
  compensation?: { compensationTierSummary?: string; scrapeableCompensationSalarySummary?: string };
}
interface AshbyBoard {
  jobs: AshbyJob[];
  organizationName?: string;
}

const API = "https://api.ashbyhq.com/posting-api/job-board";

export function fromAshby(j: AshbyJob, token: string, companyName?: string): Job {
  const location = [j.location, ...(j.secondaryLocations || []).map((x) => x.location)].filter(Boolean).join("; ") + (j.isRemote && !/remote/i.test(j.location || "") ? "; Remote" : "");
  return {
    id: jobId("ashby", token, j.id),
    source: "ashby",
    company: companyName || token,
    title: j.title.trim(),
    location,
    workType: workTypeOf(location, j.workplaceType || ""),
    url: j.jobUrl,
    postedAt: j.publishedAt || null,
    salary: j.compensation?.scrapeableCompensationSalarySummary || j.compensation?.compensationTierSummary || "",
    description: j.descriptionPlain || htmlToText(j.descriptionHtml),
  };
}

export const ashby: AtsAgent = {
  ats: "ashby",
  async list(co: Company) {
    const data = await fetchJSON<AshbyBoard>(`${API}/${co.token}?includeCompensation=true`, {}, 25000);
    return (data.jobs || []).filter((j) => j.isListed !== false).map((j) => ({ ...fromAshby(j, co.token, co.name || data.organizationName), sector: co.sector, stage: co.stage }));
  },
  async get(token, id, companyName) {
    // Ashby has no single-posting endpoint in the public API; read the board and pick the job.
    const data = await fetchJSON<AshbyBoard>(`${API}/${token}?includeCompensation=true`, {}, 25000);
    const j = (data.jobs || []).find((x) => x.id === id);
    if (!j) throw new Error("posting not found on the Ashby board (it may be closed)");
    return fromAshby(j, token, companyName || data.organizationName);
  },
};
