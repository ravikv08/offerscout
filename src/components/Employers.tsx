"use client";
import { useState } from "react";
import { useLocal } from "@/components/store";
import { peopleSearch } from "@/lib/agents/outreach";
import type { TrackedApplication } from "@/lib/applications";
import { STAGE_LABEL as APP_STAGE_LABEL } from "@/lib/applications";
import {
  applicationsAt, careersUrl, describeEmployer, type EmployerFilter, EMPLOYERS,
  filterEmployers, NO_FILTER, SECTOR_LABEL, STAGE_LABEL, summarise, todaysPicks,
} from "@/lib/employers";
import type { Company, Sector, Stage } from "@/lib/types";

interface Props {
  apps: TrackedApplication[];
  /**
   * Owned by the page, not by this panel. Two useLocal hooks on the same key each keep their own
   * copy, so a list edited here left the tab's count stale until the next reload.
   */
  watch: string[];
  setWatch: (v: string[] | ((p: string[]) => string[])) => void;
}

const PER_PAGE = 10;
const SECTORS: Sector[] = ["ai", "fintech", "data", "infra", "bigtech", "consumer", "health"];
const STAGES: Stage[] = ["bigtech", "public", "late", "growth", "early"];
const today = () => new Date().toISOString().slice(0, 10);

/** Who to ask at a company. The same searches the Outreach agent builds, minus a specific job. */
const recruiters = (name: string) => peopleSearch(`"${name}" (recruiter OR "talent acquisition" OR sourcer)`);
const leaders = (name: string) => peopleSearch(`"${name}" ("head" OR "director" OR "VP") ("data" OR "AI" OR "engineering")`);

export function Employers({ apps, watch, setWatch }: Props) {
  const [tab, setTab] = useState<"today" | "all">("today");
  const [notes, setNotes] = useLocal<Record<string, string>>("employerNotes", {});
  const [applied, setApplied] = useLocal<Record<string, string[]>>("employerApplied", {});
  const [shift, setShift] = useLocal("pickShift", 0);
  const [filter, setFilter] = useState<EmployerFilter>(NO_FILTER);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<string | null>(null);

  const s = summarise(EMPLOYERS, watch, apps);
  const ticked = applied[today()] ?? [];
  const toggleWatch = (n: string) => setWatch(watch.includes(n) ? watch.filter((x) => x !== n) : [...watch, n]);
  const tick = (n: string) =>
    setApplied({ ...applied, [today()]: ticked.includes(n) ? ticked.filter((x) => x !== n) : [...ticked, n] });

  const list = filterEmployers(EMPLOYERS, filter, watch);
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const current = Math.min(page, pages);
  const slice = list.slice((current - 1) * PER_PAGE, current * PER_PAGE);
  const narrow = (f: Partial<EmployerFilter>) => { setFilter({ ...filter, ...f }); setPage(1); };

  const row = (c: Company) => {
    const mine = watch.includes(c.name);
    const at = applicationsAt(apps, c.name);
    const note = notes[c.name] ?? "";
    return (
      <article className="card stack" key={c.name} style={mine ? { borderColor: "var(--brand)" } : undefined}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "start" }}>
          <div style={{ minWidth: 0 }}>
            <h3 style={{ margin: 0, fontSize: "1.02rem" }}>
              {c.name} <span className="pill good">Searched daily</span>
              {at.length > 0 && <span className="pill mid" style={{ marginLeft: 6 }}>{at.length} tracked</span>}
            </h3>
            <div className="small muted" style={{ marginTop: 4 }}>
              {describeEmployer(c)}
            </div>
          </div>
          <button className="btn" onClick={() => toggleWatch(c.name)} aria-pressed={mine}>
            {mine ? "On my list ✓" : "Add to my list"}
          </button>
        </div>

        {at.length > 0 && (
          <div className="small muted">
            {at.slice(0, 3).map((a) => `${a.title} — ${APP_STAGE_LABEL[a.stage]}`).join(" · ")}
            {at.length > 3 ? ` · and ${at.length - 3} more` : ""}
          </div>
        )}

        {editing === c.name ? (
          <textarea
            autoFocus
            value={note}
            placeholder="What you know about them, who you spoke to, why they fit. Yours, kept in this browser."
            style={{ minHeight: 70 }}
            onChange={(e) => setNotes({ ...notes, [c.name]: e.target.value })}
            onBlur={() => setEditing(null)}
          />
        ) : (
          <button
            className="small"
            onClick={() => setEditing(c.name)}
            style={{ background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer", color: note ? "var(--ink)" : "var(--muted)" }}
          >
            {note || "Add a note…"}
          </button>
        )}

        <div className="row">
          <a className="btn" href={careersUrl(c)} target="_blank" rel="noopener noreferrer">Careers ↗</a>
          <a className="btn" href={recruiters(c.name)} target="_blank" rel="noopener noreferrer">Recruiters ↗</a>
          <a className="btn" href={leaders(c.name)} target="_blank" rel="noopener noreferrer">Hiring managers ↗</a>
        </div>
      </article>
    );
  };

  return (
    <div className="stack">
      <div className="card stack">
        <div>
          <h2 style={{ margin: 0 }}>Target employers</h2>
          <p className="small muted" style={{ marginTop: 6 }}>
            Every employer here is searched on each run. <strong>Recruiters</strong> and <strong>Hiring managers</strong> open a
            LinkedIn people search you can send yourself — OfferScout never signs in or posts there.
          </p>
        </div>
        <div className="row">
          <span className="pill">{s.searched} searched</span>
          <span className="pill">{s.mine} on my list</span>
          <span className="pill good">{s.appliedTo} applied to</span>
          <span className="pill mid">{s.openAt} still open</span>
        </div>
        <nav className="tabs" role="tablist" aria-label="Employer views" style={{ background: "var(--sunk)", padding: 4, borderRadius: 99, width: "fit-content" }}>
          <button role="tab" aria-selected={tab === "today"} onClick={() => setTab("today")} style={tab === "today" ? { background: "var(--brand)", color: "var(--brand-ink)" } : { color: "var(--muted)" }}>Today&apos;s 5</button>
          <button role="tab" aria-selected={tab === "all"} onClick={() => setTab("all")} style={tab === "all" ? { background: "var(--brand)", color: "var(--brand-ink)" } : { color: "var(--muted)" }}>All employers ({EMPLOYERS.length})</button>
        </nav>
      </div>

      {tab === "today" ? (
        <div className="card stack">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div>
              <h3 style={{ margin: 0, fontSize: "1.02rem" }}>Today&apos;s 5</h3>
              <span className="small muted">
                {new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })} ·{" "}
                {watch.length >= 5 ? `from your list of ${watch.length}` : watch.length ? "your list, topped up" : "a mix of established and still growing"} · tick each once you&apos;ve applied
              </span>
            </div>
            <button className="btn" onClick={() => setShift(shift + 1)}>Different picks</button>
          </div>
          {todaysPicks(EMPLOYERS, watch, new Date(), shift).map((p) => (
            <div className="row" key={p.company.name} style={{ justifyContent: "space-between", opacity: ticked.includes(p.company.name) ? 0.55 : 1 }}>
              <label className="row" style={{ gap: 10, minWidth: 0, cursor: "pointer" }}>
                <input type="checkbox" checked={ticked.includes(p.company.name)} onChange={() => tick(p.company.name)} aria-label={`Applied at ${p.company.name}`} />
                <span style={{ minWidth: 0 }}>
                  <span className="pill" style={p.mine ? { background: "var(--soft)", color: "var(--brand)" } : undefined}>{p.slot}</span>{" "}
                  <strong>{p.company.name}</strong>
                  <span className="small muted"> · {describeEmployer(p.company)}</span>
                </span>
              </label>
              <a className="btn" href={careersUrl(p.company)} target="_blank" rel="noopener noreferrer">Careers ↗</a>
            </div>
          ))}
          <p className="small muted">
            Five a day, mixed on purpose: applying only to the exciting startups, or only to the safe public companies, is how a
            search stalls. Add employers to your list and they lead the slate.
          </p>
        </div>
      ) : (
        <>
          <div className="card grid2">
            <label className="f">Show
              <select value={filter.mine ? "mine" : "all"} onChange={(e) => narrow({ mine: e.target.value === "mine" })}>
                <option value="all">All employers</option>
                <option value="mine">My list ({watch.length})</option>
              </select>
            </label>
            <label className="f">Industry
              <select value={filter.sector} onChange={(e) => narrow({ sector: e.target.value as Sector | "any" })}>
                <option value="any">All industries</option>
                {SECTORS.map((v) => <option key={v} value={v}>{SECTOR_LABEL[v]}</option>)}
              </select>
            </label>
            <label className="f">Company stage
              <select value={filter.stage} onChange={(e) => narrow({ stage: e.target.value as Stage | "any" })}>
                <option value="any">Any stage</option>
                {STAGES.map((v) => <option key={v} value={v}>{STAGE_LABEL[v]}</option>)}
              </select>
            </label>
            <label className="f">Search
              <input type="text" value={filter.q} placeholder="Employer name, e.g. Databricks" onChange={(e) => narrow({ q: e.target.value })} />
            </label>
          </div>

          <div className="small muted">{list.length} of {EMPLOYERS.length} employers</div>
          {!list.length && <div className="card muted">No employers match. Clear the filters, or search a different name.</div>}
          {slice.map(row)}

          {pages > 1 && (
            <div className="row" style={{ justifyContent: "space-between" }}>
              <button className="btn" disabled={current <= 1} onClick={() => setPage(current - 1)}>← Previous</button>
              <span className="small muted">Page {current} of {pages}</span>
              <button className="btn primary" disabled={current >= pages} onClick={() => setPage(current + 1)}>Next 10 →</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
