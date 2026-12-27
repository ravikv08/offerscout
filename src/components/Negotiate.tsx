"use client";
import { useState } from "react";
import type { NegotiateResult, OfferInput } from "@/lib/agents/negotiate";
import type { Job, Resume } from "@/lib/types";

interface Props {
  job: Job;
  resume: Resume | null;
  goToResume: () => void;
}

const BASIS_NOTE: Record<NegotiateResult["basis"], string> = {
  posting: "Anchored on the range in the posting.",
  "your-numbers": "Anchored on the numbers you entered.",
  both: "Anchored on the posted range and the numbers you entered.",
  none: "No numbers yet: enter the offer above to get a target.",
};

export function Negotiate({ job, resume, goToResume }: Props) {
  const [offer, setOffer] = useState<OfferInput>({ base: "", bonus: "", equity: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [r, setR] = useState<NegotiateResult | null>(null);

  const field = (k: keyof OfferInput, label: string, placeholder: string) => (
    <label className="f">
      {label}
      <input type="text" value={offer[k] || ""} placeholder={placeholder} onChange={(e) => setOffer({ ...offer, [k]: e.target.value })} />
    </label>
  );

  async function run() {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/negotiate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ resume, job, offer }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setR(j);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <section className="card stack">
        <div>
          <strong>Counter the offer</strong>
          <div className="muted small">{job.title} · {job.company}{job.salary ? ` · posting says ${job.salary}` : ""}</div>
        </div>
        {!resume ? (
          <div className="notice">Add your resume first. <button className="btn" onClick={goToResume}>Go to Resume</button></div>
        ) : (
          <>
            <div className="grid2">
              {field("base", "Base salary offered", "$250,000")}
              {field("bonus", "Bonus / target", "15%")}
              {field("equity", "Equity", "40,000 RSUs over 4 years")}
            </div>
            <label className="f">
              Anything else
              <textarea value={offer.notes || ""} placeholder="Competing offer, start date, level, title, deadline they gave you, constraints…" onChange={(e) => setOffer({ ...offer, notes: e.target.value })} />
            </label>
            <div className="row">
              <button className="btn primary" disabled={busy} onClick={run}>{busy ? "Working (about 30 seconds)…" : r ? "Run again" : "Help me counter"}</button>
              <span className="small muted">OfferScout has no salary data. It works from the posted range and what you enter — it will not invent a benchmark.</span>
            </div>
          </>
        )}
        {err && <div className="notice err">{err}</div>}
      </section>

      {r && (
        <>
          {r.fixes.length > 0 && (
            <section className="card stack">
              <strong>Checked before you saw it</strong>
              <ul className="small muted">{r.fixes.map((f, i) => <li key={i}>{f}</li>)}</ul>
            </section>
          )}

          <section className="card stack">
            <div className="row" style={{ gap: 24 }}>
              {r.advice.targets.target ? (
                <>
                  <div><div className="small muted">Open at</div><div style={{ fontSize: 22, fontWeight: 750 }}>{r.advice.targets.anchor}</div></div>
                  <div><div className="small muted">Target</div><div style={{ fontSize: 22, fontWeight: 750, color: "var(--good)" }}>{r.advice.targets.target}</div></div>
                  <div><div className="small muted">Walk away below</div><div style={{ fontSize: 22, fontWeight: 750, color: "var(--muted)" }}>{r.advice.targets.walkAway}</div></div>
                </>
              ) : (
                <div className="notice" style={{ flex: 1 }}>{r.advice.targets.reasoning}</div>
              )}
            </div>
            {r.advice.postedRange && <div className="small muted">Posting states: {r.advice.postedRange}</div>}
            <div className="small muted">{BASIS_NOTE[r.basis]}</div>
            {r.advice.targets.target && <p className="small" style={{ margin: 0 }}>{r.advice.targets.reasoning}</p>}
          </section>

          <section className="card stack">
            <strong>What to push on</strong>
            {r.advice.levers.map((l, i) => (
              <div key={i}>
                <div style={{ fontWeight: 650 }}>{l.lever} <span className={`pill ${l.flexibility === "usually" ? "good" : l.flexibility === "sometimes" ? "mid" : "bad"}`}>{l.flexibility} movable</span></div>
                <div className="small muted">{l.why}</div>
                <div className="small">{l.ask}</div>
              </div>
            ))}
          </section>

          <section className="card stack">
            <strong>What to say</strong>
            <ul className="small">{r.advice.script.map((s, i) => <li key={i}>&ldquo;{s}&rdquo;</li>)}</ul>
            <div>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <strong className="small">Counter email</strong>
                <button className="btn" onClick={() => navigator.clipboard?.writeText(r.advice.email)}>Copy</button>
              </div>
              <textarea readOnly value={r.advice.email} style={{ minHeight: 150 }} />
            </div>
          </section>

          <section className="card stack">
            <strong>Ask about the equity</strong>
            <ul className="small">{r.advice.equityQuestions.map((q, i) => <li key={i}>{q}</li>)}</ul>
            <div><strong className="small">Don&apos;t</strong><ul className="small muted">{r.advice.avoid.map((a, i) => <li key={i}>{a}</li>)}</ul></div>
            <div className="notice">{r.advice.marketNote}</div>
          </section>
        </>
      )}
    </div>
  );
}
