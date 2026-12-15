"use client";
import { useEffect, useState } from "react";
import { api, Icon, Sheet } from "./ui";
import { OWNER } from "@/lib/owner";

const SECTIONS = ["Budget", "Activity / transactions", "Plan (goals, bills, debts, cash)", "Reports", "Bank linking", "Statements / photos", "Chat", "Colors & look", "Something else"];
const KINDS = [["idea", "Feature idea"], ["problem", "Something's not working"], ["question", "Question"]];

// Emails the owner straight from the app (no Mail app needed) and keeps a copy of every request
async function emailOwner({ subject, kindLabel, section, message, user }) {
  const res = await fetch(`https://formsubmit.co/ajax/${OWNER.email}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ _subject: subject, _template: "table", _captcha: "false", _replyto: user.email,
      Kind: kindLabel, Section: section || "—", Request: message, From: `${user.name} (${user.email})` }),
  });
  const d = await res.json().catch(() => ({}));
  return String(d.success) === "true";
}

export default function RequestSheet({ user, onClose }) {
  const [section, setSection] = useState("");
  const [kind, setKind] = useState("idea");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const [past, setPast] = useState([]);
  useEffect(() => { api("/api/requests").then((r) => setPast(r.items)).catch(() => {}); }, [done]);

  const kindLabel = Object.fromEntries(KINDS)[kind];
  const message = text.trim();
  const ready = message.length > 0;
  const subject = `Penny & Plan: ${kindLabel}${section ? ` (${section})` : ""}`;
  const body = `Penny & Plan request\n${kindLabel}${section ? ` — ${section}` : ""}\n\n${message}\n\nFrom: ${user.name} (${user.email})`;
  const sms = `sms:${OWNER.phone}?&body=${encodeURIComponent(body)}`;
  const chip = (on) => (on ? { background: "var(--primary)", color: "var(--surface)", borderColor: "var(--primary)" } : {});

  async function send() {
    setBusy(true); setErr("");
    try {
      const saved = await api("/api/requests", { body: { kind: kindLabel, section, message } });
      const ok = await emailOwner({ subject, kindLabel, section, message, user }).catch(() => false);
      if (ok) await api("/api/requests", { method: "PATCH", body: { id: saved.id } }).catch(() => {});
      setDone(true); setText("");
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <Sheet title="Send a request" onClose={onClose}>
      <div className="stack">
        {done ? (
          <>
            <div className="banner good"><Icon name="check" /><span className="grow">Sent! {OWNER.name} will get back to you at {user.email}.</span></div>
            <div className="grid2"><button className="btn ghost" onClick={() => setDone(false)}>Send another</button><button className="btn" onClick={onClose}>Done</button></div>
          </>
        ) : (
          <>
            <div className="small muted">Goes to {OWNER.name}, who runs Penny & Plan.</div>
            <div className="field"><label>What kind?</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {KINDS.map(([k, l]) => <button key={k} className="chip" style={chip(kind === k)} onClick={() => setKind(k)}>{l}</button>)}
              </div>
            </div>
            <div className="field"><label>Which part of the app?</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {SECTIONS.map((s) => <button key={s} className="chip" style={chip(section === s)} onClick={() => setSection(section === s ? "" : s)}>{s}</button>)}
              </div>
            </div>
            <div className="field"><label>Your request</label>
              <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={kind === "problem" ? "What happened, and what did you expect?" : "Tell us what you'd like…"} />
            </div>
            {err && <div className="error">{err}</div>}
            <button className="btn" disabled={!ready || busy} onClick={send}>{busy ? <span className="spin" /> : <><Icon name="send" size={18} /> Send request</>}</button>
            <a className="small link" style={{ alignSelf: "center", ...(ready ? {} : { opacity: 0.5, pointerEvents: "none" }) }} href={ready ? sms : undefined}>Or send it as a text message instead</a>
          </>
        )}
        {past.length > 0 && (
          <div className="card">
            <h3>Your requests</h3>
            {past.map((p) => (
              <div key={p.id} className="tx" style={{ alignItems: "flex-start" }}>
                <span className="tx-main"><div className="tx-desc">{p.message}</div><div className="tx-meta">{new Date(p.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })} · {p.kind}{p.section ? ` · ${p.section}` : ""}</div></span>
                <span className="pill open">Sent</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}
