/** Text helpers that work on the server (no DOM). */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", mdash: "—", ndash: "–", hellip: "…", bull: "•" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z0-9]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** HTML (possibly entity-escaped, as Greenhouse returns it) to readable plain text. */
export function htmlToText(html: string | null | undefined): string {
  let s = String(html || "");
  if (/&lt;\/?[a-z]/i.test(s)) s = decodeEntities(s); // escaped HTML
  s = s
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "\n• ")
    .replace(/<\/\s*(p|div|h[1-6]|li|ul|ol|tr|section)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(s)
    .replace(/[ \t\f\v\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}(?=• )/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const normTitle = (t: string) =>
  t.toLowerCase().replace(/\(.*?\)/g, " ").replace(/[^a-z0-9]+/g, " ").replace(/\b(sr|snr)\b/g, "senior").trim();

/** True when the text looks like a real job description rather than a login wall or a list page. */
export function looksLikeJobDescription(t: string): boolean {
  t = String(t || "");
  return (
    t.trim().length >= 400 &&
    /(qualification|requirement|responsibilit|years of experience|experience (with|in)|what you('|’)ll do|about the role|you will|minimum|preferred|what we('|’)re looking for)/i.test(t) &&
    !/(join linkedin|sign in to (view|see)|agree & join)/i.test(t.slice(0, 1500))
  );
}
