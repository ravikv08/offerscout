/** Title, seniority and location rules shared by the match agent and the ATS agents. */
import type { LocationPref, Seniority, WorkType } from "./types";
import { normTitle } from "./text";

const STOP = new Set(["of", "and", "the", "for", "in", "a", "an", "to", "&"]);
const SYN: Record<string, string> = { ml: "machine learning", ai: "ai", genai: "generative ai", eng: "engineering", mgr: "manager", vp: "vice president" };

/**
 * Words that say how senior a role is, not what it is about. They make a title match (a Director
 * job really is for a director) but ruin a keyword search: searching a company for "manager" finds
 * every manager it has, not the team you want.
 */
const SENIORITY = /^(director|head|senior|junior|lead|principal|staff|manager|management|vice|president|chief|associate|sr|jr)$/;
export const isSeniorityWord = (w: string) => SENIORITY.test(w);

/** The words of a role that describe the work itself: "Manager of Applied AI" -> applied, ai. */
export const subjectWords = (role: string) => roleWords(role).filter((w) => !isSeniorityWord(w) && w.length > 2);

/** Significant words of a role, with synonyms expanded ("Head of AI" -> head, ai). */
export function roleWords(role: string): string[] {
  return normTitle(role)
    .split(" ")
    .flatMap((w) => (SYN[w] ? SYN[w].split(" ") : [w]))
    .filter((w) => w && !STOP.has(w));
}

/** A title matches a target role when it contains every significant word of the role (order-free). */
export function titleMatchesRole(title: string, role: string): boolean {
  const t = " " + roleWords(title).join(" ") + " ";
  const words = roleWords(role);
  return words.length > 0 && words.every((w) => t.includes(" " + w + " ") || (w.length > 4 && t.includes(w)));
}

/** Titles that share the role family even if they miss a word. Used for "related" matches. */
const FAMILY = /\b(ai|a\.i\.|artificial intelligence|machine learning|ml|data|analytics|llm|genai|agent|platform|architect)\b/i;
export const inFamily = (title: string) => FAMILY.test(title);

/** Roles nobody targeting tech leadership wants by accident. */
const EXCLUDE = /\b(intern|internship|new grad|recruit(er|ing)|sales|account executive|marketing|paralegal|nurse|driver|warehouse|cashier|technician|product finance|finance (director|manager|lead)|fp&a|accountant|controller|counsel|attorney|data cent(er|re)|facilit(y|ies)|construction|electrical)\b/i;
export const excluded = (title: string) => EXCLUDE.test(title);

export function seniorityOf(title: string): Seniority {
  if (/\b(principal|staff|director|head|vp|vice president|distinguished|chief|fellow)\b/i.test(title)) return "director";
  if (/\b(senior|sr\.?|lead|manager)\b/i.test(title)) return "senior";
  return "mid";
}

const BAY = /\b(san francisco|sf\b|bay area|palo alto|mountain view|menlo park|sunnyvale|cupertino|san jose|santa clara|redwood city|san mateo|oakland|berkeley|fremont|south san francisco|foster city|los gatos|milpitas|emeryville)\b/i;
const US = /\b(united states|usa|u\.s\.a?|us|alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|west virginia|wisconsin|wyoming|new york|nyc|seattle|austin|boston|chicago|denver|los angeles|atlanta|washington|dc|miami|dallas|houston|portland|phoenix|san diego|philadelphia|pittsburgh|raleigh|salt lake|minneapolis|detroit|nashville|charlotte|columbus|irvine|americas|north america)\b/i;
const US_STATE = /\b[A-Z][A-Za-z .]+,\s*(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b/;
const NON_US = /\b(sweden|stockholm|norway|oslo|denmark|copenhagen|finland|helsinki|switzerland|zurich|zürich|geneva|italy|milan|rome|portugal|lisbon|belgium|brussels|austria|vienna|czech|prague|romania|bucharest|greece|athens|turkey|istanbul|philippines|manila|vietnam|indonesia|jakarta|malaysia|kuala lumpur|thailand|bangkok|uae|dubai|abu dhabi|saudi|riyadh|south africa|cape town|nigeria|lagos|kenya|nairobi|egypt|argentina|buenos aires|chile|santiago|colombia|bogota|bogotá|new zealand|auckland|hong kong|taiwan|taipei|melbourne|brisbane|chennai|gurgaon|gurugram|noida|mumbai|delhi|canada|toronto|vancouver|montreal|united kingdom|uk\b|london|ireland|dublin|germany|berlin|munich|france|paris|netherlands|amsterdam|spain|madrid|barcelona|india|bengaluru|bangalore|hyderabad|pune|singapore|japan|tokyo|australia|sydney|brazil|são paulo|sao paulo|mexico|israel|tel aviv|poland|warsaw|china|shanghai|beijing|korea|seoul|emea|apac|latam|europe)\b/i;

export function workTypeOf(location: string, hint = ""): WorkType {
  // The ATS's own workplace field wins over words in the location text.
  const h = hint.toLowerCase();
  if (/remote/.test(h)) return "remote";
  if (/hybrid/.test(h)) return "hybrid";
  if (/on-?site|in.?office/.test(h)) return "onsite";
  const s = location.toLowerCase();
  if (/remote/.test(s)) return "remote";
  if (/hybrid/.test(s)) return "hybrid";
  return location ? "onsite" : "";
}

export interface LocationInfo {
  bay: boolean;
  us: boolean;
  remote: boolean;
  nonUsOnly: boolean;
}

export function locationInfo(location: string, workType: WorkType): LocationInfo {
  const bay = BAY.test(location);
  const us = bay || US.test(location) || US_STATE.test(location);
  const remote = workType === "remote" || /remote/i.test(location);
  const nonUs = NON_US.test(location);
  return { bay, us, remote, nonUsOnly: nonUs && !us };
}

/** Does a posting's location satisfy the user's preference? Unknown locations pass (we'd rather show than hide). */
export function locationOk(info: LocationInfo, pref: LocationPref, location: string): boolean {
  if (!location.trim() || /^\d+ locations?\b/i.test(location.trim())) return true; // unknown: show rather than hide
  if (info.nonUsOnly) return false;
  if (pref === "bay") return info.bay || (info.remote && (info.us || !info.nonUsOnly));
  if (pref === "remote") return info.remote;
  return info.us || info.remote;
}
