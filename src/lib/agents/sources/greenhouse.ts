import { fetchJSON } from "../../http";
import { workTypeOf } from "../../roles";
import { htmlToText } from "../../text";
import type { Company, Job } from "../../types";
import { jobId, type AtsAgent } from "./types";

interface GhJob {
  id: number;
  title: string;
  absolute_url: string;
  location?: { name?: string };
  updated_at?: string;
  first_published?: string;
  company_name?: string;
  content?: string;
  metadata?: { name: string; value: unknown }[] | null;
}

const API = "https://boards-api.greenhouse.io/v1/boards";

export function fromGreenhouse(j: GhJob, token: string, companyName?: string): Job {
  const location = j.location?.name || "";
  return {
    id: jobId("greenhouse", token, j.id),
    source: "greenhouse",
    company: companyName || j.company_name || token,
    title: j.title.trim(),
    location,
    workType: workTypeOf(location),
    url: j.absolute_url,
    postedAt: j.first_published || j.updated_at || null,
    salary: "",
    description: htmlToText(j.content),
  };
}

export const greenhouse: AtsAgent = {
  ats: "greenhouse",
  async list(co: Company) {
    const data = await fetchJSON<{ jobs: GhJob[] }>(`${API}/${co.token}/jobs?content=true`, {}, 20000);
    return (data.jobs || []).map((j) => ({ ...fromGreenhouse(j, co.token, co.name), sector: co.sector, stage: co.stage }));
  },
  async get(token, id, companyName) {
    const j = await fetchJSON<GhJob>(`${API}/${token}/jobs/${id}`);
    return fromGreenhouse(j, token, companyName);
  },
};
