"use client";
import { useState } from "react";
import { Icon, Sheet } from "./ui";
import { OWNER } from "@/lib/owner";

const SECTIONS = ["Budget", "Activity / transactions", "Plan (goals, bills, debts, cash)", "Reports", "Bank linking", "Statements / photos", "Chat", "Colors & look", "Something else"];
const KINDS = [["idea", "Feature idea"], ["problem", "Something's not working"], ["question", "Question"]];

// Lets someone send the app owner a request by text or email (opens their own Messages / Mail app)
export default function RequestSheet({ user, onClose }) {
  const [section, setSection] = useState("");
  const [kind, setKind] = useState("idea");
  const [text, setText] = useState("");
  const kindLabel = Object.fromEntries(KINDS)[kind];
  const body = `Penny Pinchers request\n${kindLabel}${section ? ` — ${section}` : ""}\n\n${text.trim()}\n\nFrom: ${user.name} (${user.email})`;
  const ready = text.trim().length > 0;
  const subject = `Penny Pinchers: ${kindLabel}${section ? ` (${section})` : ""}`;
  const sms = `sms:${OWNER.phone}?&body=${encodeURIComponent(body)}`;
  const mail = `mailto:${OWNER.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const chip = (on) => (on ? { background: "var(--primary)", color: "var(--surface)", borderColor: "var(--primary)" } : {});

  return (
    <Sheet title="Send a request" onClose={onClose}>
      <div className="stack">
        <div className="small muted">Goes to {OWNER.name}, who runs Penny Pinchers.</div>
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
        <div className="grid2">
          <a className={"btn" + (ready ? "" : " disabled")} href={ready ? sms : undefined} aria-disabled={!ready} style={ready ? {} : { opacity: 0.5, pointerEvents: "none" }} onClick={() => setTimeout(onClose, 500)}><Icon name="chat" size={18} /> Text</a>
          <a className="btn secondary" href={ready ? mail : undefined} aria-disabled={!ready} style={ready ? {} : { opacity: 0.5, pointerEvents: "none" }} onClick={() => setTimeout(onClose, 500)}>✉ Email</a>
        </div>
        <div className="small muted">This opens your own Messages or Mail app with everything filled in — just tap send.</div>
      </div>
    </Sheet>
  );
}
