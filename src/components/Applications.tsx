"use client";
import { useState } from "react";
import {
  type AppStage,
  needsAttention,
  remove,
  setStage,
  STAGE_LABEL,
  STAGES,
  summarise,
  type TrackedApplication,
  update,
} from "@/lib/applications";
import { since } from "@/components/store";

interface Props {
  list: TrackedApplication[];
  setList: (v: TrackedApplication[] | ((p: TrackedApplication[]) => TrackedApplication[])) => void;
}

const pct = (r: number | null) => (r === null ? "—" : `${Math.round(r * 100)}%`);
const today = () => new Date().toISOString().slice(0, 10);

export function Applications({ list, setList }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const attention = needsAttention(list);
  const s = summarise(list);

  if (!list.length) {
    return (
      <section className="card stack">
        <strong>Nothing tracked yet</strong>
        <p className="small muted" style={{ margin: 0 }}>
          Pick a job from Find jobs or Job link, then use <em>Track this job</em>. Everything here stays in this browser — it is never sent to the server.
        </p>
      </section>
    );
  }

  return (
    <div className="stack">
      {attention.length > 0 && (
        <section className="card stack">
          <div><strong>Do these today</strong> <span className="small muted">({attention.length})</span></div>
          {attention.slice(0, 8).map(({ app, reason }) => (
            <div key={app.id} className="row" style={{ justifyContent: "space-between", gap: 10 }}>
              <div>
                <div style={{ fontWeight: 650 }}>{app.company} — {app.title}</div>
                <div className="small muted">{reason}</div>
              </div>
              <button className="btn" onClick={() => setOpen(app.id)}>Open</button>
            </div>
          ))}
        </section>
      )}

      <section className="card stack">
        <div className="row" style={{ gap: 24 }}>
          <div><div className="small muted">Tracked</div><div style={{ fontSize: 22, fontWeight: 750 }}>{s.total}</div></div>
          <div><div className="small muted">Still open</div><div style={{ fontSize: 22, fontWeight: 750 }}>{s.open}</div></div>
          <div><div className="small muted">Got a reply</div><div style={{ fontSize: 22, fontWeight: 750, color: "var(--good)" }}>{pct(s.responseRate)}</div></div>
          <div><div className="small muted">Reached interview</div><div style={{ fontSize: 22, fontWeight: 750, color: "var(--good)" }}>{pct(s.interviewRate)}</div></div>
        </div>
        <div className="kw">
          {s.funnel.map((f) => (
            <span key={f.stage} className="pill" title={f.rate === null ? "nothing applied to yet" : `${pct(f.rate)} of the stage before`}>
              {STAGE_LABEL[f.stage]}: {f.reached}
            </span>
          ))}
        </div>
        <div className="small muted">Rates count every application that ever reached a stage, so a rejection still counts the interview it earned.</div>
      </section>

      <section className="card stack">
        <strong>All applications</strong>
        {list.map((a) => (
          <div key={a.id} className="stack" style={{ gap: 6, borderTop: "1px solid var(--line)", paddingTop: 10 }}>
            <div className="row" style={{ justifyContent: "space-between", gap: 10 }}>
              <div>
                <div style={{ fontWeight: 650 }}>
                  {a.url ? <a href={a.url} target="_blank" rel="noopener noreferrer">{a.title} ↗</a> : a.title}
                </div>
                <div className="small muted">
                  {a.company}{a.location ? ` · ${a.location}` : ""}{a.score !== null ? ` · match ${a.score}` : ""} · updated {since(a.updatedAt)}
                </div>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <select value={a.stage} onChange={(e) => setList(setStage(list, a.id, e.target.value as AppStage))} style={{ width: "auto" }} aria-label={`Stage for ${a.title}`}>
                  {STAGES.map((st) => <option key={st} value={st}>{STAGE_LABEL[st]}</option>)}
                </select>
                <button className="btn" onClick={() => setOpen(open === a.id ? null : a.id)}>{open === a.id ? "Close" : "Notes"}</button>
              </div>
            </div>
            {open === a.id && (
              <div className="stack" style={{ gap: 8 }}>
                <label className="f">
                  Notes
                  <textarea value={a.notes} placeholder="Who you spoke to, what they asked, what you promised to send…" onChange={(e) => setList(update(list, a.id, { notes: e.target.value }))} style={{ minHeight: 80 }} />
                </label>
                <div className="row">
                  <label className="f" style={{ flex: 1, minWidth: 200 }}>
                    Next step
                    <input type="text" value={a.nextStep?.what || ""} placeholder="Follow up with the recruiter" onChange={(e) => setList(update(list, a.id, { nextStep: e.target.value ? { what: e.target.value, due: a.nextStep?.due || today() } : null }))} />
                  </label>
                  <label className="f">
                    Due
                    <input type="date" value={(a.nextStep?.due || "").slice(0, 10)} disabled={!a.nextStep} onChange={(e) => a.nextStep && setList(update(list, a.id, { nextStep: { what: a.nextStep.what, due: e.target.value } }))} />
                  </label>
                </div>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <span className="small muted">{a.history.map((h) => STAGE_LABEL[h.stage]).join(" → ")}</span>
                  <button className="btn" onClick={() => { setList(remove(list, a.id)); setOpen(null); }}>Remove</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
