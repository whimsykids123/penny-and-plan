"use client";
import { useState } from "react";
import { api, Icon } from "./ui";
import { TABS, PLAN_PARTS, HOME_PARTS, tabLabel, isHidden } from "@/lib/prefs";
import { ord } from "@/lib/schedule";

// Settings → Customize: each person chooses what they see
export default function Customize({ user, refreshMe, toast }) {
  const prefs = user.prefs || {};
  const [labels, setLabels] = useState(prefs.labels || {});
  const [start, setStart] = useState(String(user.month_start || 1));

  async function savePrefs(p, msg) {
    try { await api("/api/settings", { method: "PATCH", body: { prefs: p } }); await refreshMe(); if (msg) toast(msg); } catch (e) { toast(e.message); }
  }
  const toggle = (list, key) => {
    const cur = new Set(prefs[list] || []);
    cur.has(key) ? cur.delete(key) : cur.add(key);
    savePrefs({ [list]: [...cur] });
  };
  async function saveStart() {
    const d = Math.min(28, Math.max(1, Number(start) || 1));
    if (d === (user.month_start || 1)) return;
    if (!confirm(`Start your budget month on the ${ord(d)}? Transactions in open months will move to match. This is shared with everyone in your household.`)) return;
    try { await api("/api/settings", { method: "PATCH", body: { month_start: d } }); await refreshMe(); toast(`Months now start on the ${ord(d)}`); } catch (e) { toast(e.message); }
  }
  const Row = ({ label, on, onClick }) => (
    <button className="row" style={{ width: "100%", padding: "9px 0", borderTop: "1px solid var(--line)" }} onClick={onClick}>
      <span>{label}</span>
      <span className="pill" style={on ? {} : { background: "transparent", border: "1px solid var(--line)", color: "var(--muted)" }}>{on ? "Showing" : "Hidden"}</span>
    </button>
  );

  return (
    <div className="card stack">
      <h3>Customize (just for you)</h3>

      <div className="small muted" style={{ fontWeight: 700 }}>Tabs</div>
      <div>
        {TABS.filter(([k]) => k !== "budget" && k !== "settings").map(([k, l]) => (
          <Row key={k} label={tabLabel(prefs, k)} on={!isHidden(prefs, "hideTabs", k)} onClick={() => toggle("hideTabs", k)} />
        ))}
      </div>

      <div className="small muted" style={{ fontWeight: 700, marginTop: 6 }}>Budget screen</div>
      <div>{HOME_PARTS.map(([k, l]) => <Row key={k} label={l} on={!isHidden(prefs, "hideHome", k)} onClick={() => toggle("hideHome", k)} />)}</div>

      <div className="small muted" style={{ fontWeight: 700, marginTop: 6 }}>Plan sections</div>
      <div>{PLAN_PARTS.map(([k, l]) => <Row key={k} label={l} on={!isHidden(prefs, "hidePlan", k)} onClick={() => toggle("hidePlan", k)} />)}</div>
      <div className="small muted" style={{ fontWeight: 700, marginTop: 10 }}>Cash</div>
      <div><Row label="Show “Paid in cash” labels and the Cash filter" on={prefs.showCash !== false} onClick={() => savePrefs({ showCash: prefs.showCash === false })} /></div>

      <div className="small muted" style={{ fontWeight: 700, marginTop: 6 }}>Tab names</div>
      {TABS.map(([k, l]) => (
        <div key={k} className="row">
          <span className="small" style={{ width: 80 }}>{l}</span>
          <input style={{ flex: 1, padding: "8px 10px" }} maxLength={14} placeholder={l} value={labels[k] || ""} onChange={(e) => setLabels({ ...labels, [k]: e.target.value })}
            onBlur={() => savePrefs({ labels })} />
        </div>
      ))}

      <div className="small muted" style={{ fontWeight: 700, marginTop: 6 }}>Text size</div>
      <div className="seg">
        {[["normal", "Normal"], ["large", "Large"], ["xl", "Extra large"]].map(([k, l]) => (
          <button key={k} className={(prefs.textSize || "normal") === k ? "on" : ""} onClick={() => savePrefs({ textSize: k })}>{l}</button>
        ))}
      </div>

      <div className="small muted" style={{ fontWeight: 700, marginTop: 6 }}>My month starts on</div>
      <div className="row">
        <select style={{ flex: 1 }} value={start} onChange={(e) => setStart(e.target.value)}>
          {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>the {ord(d)}{d === 1 ? " (calendar month)" : ""}</option>)}
        </select>
        <button className="btn sm" onClick={saveStart}>Save</button>
      </div>
      <div className="small muted">Handy if you get paid mid-month. Shared with your household.</div>
      <div className="small muted"><Icon name="chat" size={12} /> You can also tell the chat things like "hide debts" or "rename Plan to Goals".</div>
    </div>
  );
}
