import { fetchJSON } from "../../http";
import { workTypeOf } from "../../roles";
import { htmlToText } from "../../text";
import type { Company, Job } from "../../types";
import { jobId, type AtsAgent } from "./types";

interface WdListItem {
  title: string;
  externalPath: string;
  locationsText?: string;
  postedOn?: string;
  bulletFields?: string[];
}
interface WdDetail {
  jobPostingInfo: {
    title: string;
    jobDescription?: string;
    location?: string;
    additionalLocations?: string[];
    startDate?: string;
    postedOn?: string;
    jobReqId?: string;
    externalUrl?: string;
    remoteType?: string;
  };
}

/** "tenant/wd5/site" -> pieces. */
export function parseWorkdayToken(token: string) {
  const [tenant, wd, site] = token.split("/");
  if (!tenant || !wd || !site) throw new Error(`bad Workday token "${token}"`);
  const host = `https://${tenant}.${wd}.myworkdayjobs.com`;
  return { tenant, wd, site, host, api: `${host}/wday/cxs/${tenant}/${site}` };
}

/** "Posted Today" / "Posted Yesterday" / "Posted 3 Days Ago" / "Posted 30+ Days Ago" -> ISO date (approximate). */
export function workdayPostedToIso(postedOn: string | undefined, now = Date.now()): string | null {
  const t = String(postedOn || "").toLowerCase();
  let days: number | null = null;
  if (/today/.test(t)) days = 0;
  else if (/yesterday/.test(t)) days = 1;
  else {
    const m = /(\d+)\+?\s*day/.exec(t);
    if (m) days = /\+/.test(t) ? 31 : +m[1];
  }
  return days === null ? null : new Date(now - days * 864e5).toISOString();
}

/** "4 Locations" says nothing; the posting path names the first one ("/job/California---San-Francisco/..."). */
export function workdayLocation(p: { locationsText?: string; externalPath: string }): string {
  const text = p.locationsText || "";
  if (!/^\d+ locations?$/i.test(text)) return text;
  const first = p.externalPath.split("/")[2]?.split("---").map((x) => x.replace(/-/g, " ")).join(" - ");
  return first ? `${text} (incl. ${first})` : text;
}

export const workday: AtsAgent = {
  ats: "workday",
  async list(co: Company, queries: string[]) {
    const { api, host, site } = parseWorkdayToken(co.token);
    const seen = new Map<string, Job>();
    // Workday sorts by relevance and returns at most 20 per page, so read two pages per query.
    for (const q of (queries.length ? queries : [""]).slice(0, 4)) for (const offset of [0, 20]) {
      const data = await fetchJSON<{ jobPostings?: WdListItem[] }>(
        `${api}/jobs`,
        { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ appliedFacets: {}, limit: 20, offset, searchText: q }) },
        20000,
      );
      for (const p of data.jobPostings || []) {
        if (seen.has(p.externalPath)) continue;
        const location = workdayLocation(p);
        seen.set(p.externalPath, {
          id: jobId("workday", co.token, p.externalPath),
          source: "workday",
          company: co.name,
          title: p.title.trim(),
          location,
          workType: workTypeOf(location),
          url: `${host}/${site}${p.externalPath}`,
          postedAt: workdayPostedToIso(p.postedOn),
          salary: "",
          description: "",
          sector: co.sector,
          stage: co.stage,
        });
      }
    }
    return [...seen.values()];
  },
  async get(token, externalPath, companyName) {
    const { api, host, site } = parseWorkdayToken(token);
    const d = await fetchJSON<WdDetail>(`${api}${externalPath}`);
    const p = d.jobPostingInfo;
    const location = [p.location, ...(p.additionalLocations || [])].filter(Boolean).join("; ");
    return {
      id: jobId("workday", token, externalPath),
      source: "workday",
      company: companyName || token.split("/")[0],
      title: p.title.trim(),
      location,
      workType: workTypeOf(location, p.remoteType || ""),
      url: p.externalUrl || `${host}/${site}${externalPath}`,
      postedAt: p.startDate ? new Date(p.startDate).toISOString() : workdayPostedToIso(p.postedOn),
      salary: "",
      description: htmlToText(p.jobDescription),
    };
  },
};
