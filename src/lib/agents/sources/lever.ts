import { fetchJSON } from "../../http";
import { workTypeOf } from "../../roles";
import { htmlToText } from "../../text";
import type { Company, Job } from "../../types";
import { jobId, type AtsAgent } from "./types";

interface LeverJob {
  id: string;
  text: string;
  hostedUrl: string;
  createdAt?: number;
  workplaceType?: string;
  categories?: { location?: string; allLocations?: string[] };
  descriptionPlain?: string;
  lists?: { text: string; content: string }[];
  additionalPlain?: string;
  salaryRange?: { min: number; max: number; currency?: string };
}

const API = "https://api.lever.co/v0/postings";

export function fromLever(j: LeverJob, token: string, companyName?: string): Job {
  const locs = [j.categories?.location, ...(j.categories?.allLocations || [])].filter(Boolean) as string[];
  const location = [...new Set(locs)].join("; ");
  return {
    id: jobId("lever", token, j.id),
    source: "lever",
    company: companyName || token,
    title: j.text.trim(),
    location,
    workType: workTypeOf(location, j.workplaceType || ""),
    url: j.hostedUrl,
    postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
    salary: j.salaryRange ? `${j.salaryRange.currency || "USD"} ${j.salaryRange.min.toLocaleString()}–${j.salaryRange.max.toLocaleString()}` : "",
    description: [j.descriptionPlain, ...(j.lists || []).map((l) => `${l.text}\n${htmlToText(l.content)}`), j.additionalPlain].filter(Boolean).join("\n\n"),
  };
}

export const lever: AtsAgent = {
  ats: "lever",
  async list(co: Company) {
    const data = await fetchJSON<LeverJob[]>(`${API}/${co.token}?mode=json`, {}, 20000);
    return (Array.isArray(data) ? data : []).map((j) => ({ ...fromLever(j, co.token, co.name), sector: co.sector, stage: co.stage }));
  },
  async get(token, id, companyName) {
    return fromLever(await fetchJSON<LeverJob>(`${API}/${token}/${id}?mode=json`), token, companyName);
  },
};
