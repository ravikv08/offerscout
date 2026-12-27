"use client";
import { useRef, useState } from "react";
import type { AgentEvent, LocationPref, ScoredJob, SearchPlan, Sector } from "@/lib/types";
import { ago, useLocal } from "./store";

const SECTORS: [Sector, string][] = [["ai", "AI labs & apps"], ["fintech", "Fintech & payments"], ["data", "Data platforms"], ["infra", "Dev & infra tools"], ["bigtech", "Big tech"], ["consumer", "Consumer"], ["health", "Health"]];
const DEFAULT_ROLES = ["Director of Data", "Head of AI", "AI Architect", "Data Architect"];

interface Props {
  resumeText: string;
  onTailor: (job: ScoredJob) => void;
}

export function Scout({ resumeText, onTailor }: Props) {
  const [goal, setGoal] = useLocal("goal", "");
  const [roles, setRoles] = useLocal<string[]>("roles", DEFAULT_ROLES);
  const [loc, setLoc] = useLocal<LocationPref>("loc", "us");
  const [hours, setHours] = useLocal("hours", 168);
  const [sectors, setSectors] = useLocal<Sector[]>("sectors", []);
  const [minScore, setMinScore] = useLocal("minScore", 60);
  const [roleDraft, setRoleDraft] = useState("");

  const [running, setRunning] = useState(false);
  const [plan, setPlan] = useState<SearchPlan | null>(null);
  const [agents, setAgents] = useState<Record<string, { status: string; detail?: string; found?: number }>>({});
  const [result, setResult] = useLocal<Extract<AgentEvent, { type: "result" }> | null>("lastResult", null);
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);

  const addRole = () => {
    const r = roleDraft.trim();
    if (r && !roles.includes(r)) setRoles([...roles, r]);
    setRoleDraft("");
  };

  async function search() {
    setRunning(true);
    setError("");
    setPlan(null);
    setAgents({});
    abort.current = new AbortController();
    try {
      const res = await fetch("/api/scout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ goal, roles, locations: loc, hours, sectors, minScore, resumeText: resumeText || undefined }),
        signal: abort.current.signal,
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `Search failed (${res.status})`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() || "";
        for (const p of parts) {
          const line = p.replace(/^data: /, "");
          if (!line.trim()) continue;
          const e = JSON.parse(line) as AgentEvent;
          if (e.type === "plan") setPlan(e.plan);
          else if (e.type === "agent") setAgents((a) => ({ ...a, [e.agent]: { status: e.status, detail: e.detail, found: e.found } }));
          else if (e.type === "result") setResult(e);
          else if (e.type === "error") setError(e.message);
        }
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  const jobs = result?.jobs || [];
  return (
    <div className="stack">
      <section className="card stack">
        <label className="f">
          What are you looking for? <span className="muted small">(optional, in your own words)</span>
          <input type="text" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. Director of AI or AI Architect roles at Bay Area fintech companies, posted this week" />
        </label>
        <div className="stack" style={{ gap: 6 }}>
          <span className="small muted" style={{ fontWeight: 600 }}>Target roles</span>
          <div className="chips">
            {roles.map((r) => (
              <span className="chip" key={r}>
                {r}
                <button aria-label={`Remove ${r}`} onClick={() => setRoles(roles.filter((x) => x !== r))}>✕</button>
              </span>
            ))}
            <input type="text" style={{ width: 200, padding: "4px 10px", borderRadius: 999 }} value={roleDraft} onChange={(e) => setRoleDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addRole()} placeholder="Add a role + Enter" aria-label="Add a target role" />
          </div>
        </div>
        <div className="grid2">
          <label className="f">
            Location
            <select value={loc} onChange={(e) => setLoc(e.target.value as LocationPref)}>
              <option value="us">Anywhere in the US (incl. remote)</option>
              <option value="bay">Bay Area or remote</option>
              <option value="remote">Remote only</option>
            </select>
          </label>
          <label className="f">
            Posted
            <select value={hours} onChange={(e) => setHours(+e.target.value)}>
              <option value={24}>Last 24 hours</option>
              <option value={48}>Last 48 hours</option>
              <option value={168}>Last 7 days</option>
              <option value={336}>Last 14 days</option>
            </select>
          </label>
          <label className="f">
            Minimum fit score: {minScore}
            <input type="range" min={0} max={90} step={5} value={minScore} onChange={(e) => setMinScore(+e.target.value)} />
          </label>
        </div>
        <div className="chips" role="group" aria-label="Industries">
          {SECTORS.map(([id, label]) => (
            <button key={id} className="chip" aria-pressed={sectors.includes(id)} style={sectors.includes(id) ? { background: "var(--soft)", borderColor: "var(--brand)" } : undefined} onClick={() => setSectors(sectors.includes(id) ? sectors.filter((s) => s !== id) : [...sectors, id])}>
              {label}
            </button>
          ))}
          <span className="small muted">{sectors.length ? "" : "All industries"}</span>
        </div>
        <div className="row">
          <button className="btn primary" onClick={search} disabled={running || (!roles.length && !goal.trim())}>{running ? "Scouting…" : "Find jobs"}</button>
          {running && <button className="btn" onClick={() => abort.current?.abort()}>Stop</button>}
          {!resumeText && <span className="small muted">Tip: add your resume in the Resume tab to score skills fit.</span>}
        </div>
      </section>

      {(plan || running) && (
        <section className="card stack" aria-live="polite">
          <strong>Agents</strong>
          {plan?.note && <div className="notice">{plan.note}</div>}
          {plan && <div className="small muted">Searching for {plan.roles.join(", ")} · {plan.locations === "bay" ? "Bay Area or remote" : plan.locations === "remote" ? "remote" : "US"} · last {plan.hours >= 48 ? plan.hours / 24 + " days" : plan.hours + " hours"}</div>}
          <div className="agents">
            {(plan?.agents || ["Planner"]).map((a) => {
              const s = agents[a];
              return (
                <div className="agent" key={a}>
                  <span className={`dot ${s?.status || (running ? "start" : "")}`} />
                  <span>{a}</span>
                  <span className="small muted">{s ? (s.status === "start" ? s.detail || "working…" : `${s.found !== undefined ? s.found + " matches" : ""}${s.detail ? (s.found !== undefined ? " · " : "") + s.detail : ""}`) : running ? "waiting…" : ""}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {error && <div className="notice err">{error}</div>}

      {result && (
        <section className="stack">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <strong>{jobs.length} roles · best fit first</strong>
            <span className="small muted">
              {result.stats.boardsSearched} careers boards · {result.stats.postingsSeen.toLocaleString()} postings read · {result.stats.duplicatesMerged} duplicates merged · {(result.stats.ms / 1000).toFixed(1)}s
            </span>
          </div>
          {result.stats.boardsFailed.length > 0 && (
            <details>
              <summary>{result.stats.boardsFailed.length} boards didn&apos;t answer</summary>
              <ul className="small muted">{result.stats.boardsFailed.map((f) => <li key={f.name}>{f.name}: {f.error}</li>)}</ul>
            </details>
          )}
          {!jobs.length && <div className="card muted">No roles matched. Widen the posted window, lower the minimum score, or add more roles.</div>}
          {jobs.map((j) => (
            <article className={`card job ${j.score >= 80 ? "good" : j.score >= 65 ? "mid" : "low"}`} key={j.id}>
              {/* The artifact's score ring: the conic-gradient fills to the score, so the
                  number and the arc say the same thing and a weak match reads as weak
                  before you have read anything. */}
              <div
                className={`ring ${j.score >= 80 ? "good" : j.score >= 65 ? "mid" : "low"}`}
                style={{ ["--p" as string]: j.score }}
                role="img"
                aria-label={`Fit score ${j.score} out of 100`}
              >
                <div><b>{j.score}</b><small>FIT</small></div>
              </div>
              <div>
                <h3>{j.title}</h3>
                <div className="meta">{j.company} · {j.location || "Location not listed"} · {ago(j.postedAt)}{j.salary ? ` · ${j.salary}` : ""}</div>
                <ul className="reasons">{j.reasons.slice(0, 4).map((r) => <li key={r}>{r}</li>)}</ul>
                <div className="row" style={{ marginTop: 10 }}>
                  <a className="btn" href={j.url} target="_blank" rel="noopener noreferrer">Open posting ↗</a>
                  <button className="btn primary" onClick={() => onTailor(j)}>Tailor my resume</button>
                  {j.matchedRole ? <span className="pill good">{j.matchedRole}</span> : <span className="pill">Related</span>}
                  <span className="pill">{j.source}</span>
                </div>
              </div>
            </article>
          ))}
          {result.linkedin.length > 0 && (
            <section className="card stack">
              <strong>Also check LinkedIn</strong>
              <span className="small muted">LinkedIn doesn&apos;t allow apps to read its listings, so open these searches yourself (filtered to your roles, level and dates). Paste any job you like into the Job link tab and OfferScout finds it on the company&apos;s own site.</span>
              <div className="chips">{result.linkedin.map((l) => <a className="chip" key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{l.label} ↗</a>)}</div>
            </section>
          )}
        </section>
      )}
    </div>
  );
}
