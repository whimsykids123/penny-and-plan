"use client";
import { useState } from "react";
import { api, Icon } from "./ui";

const DEFAULTS = [
  { name: "Paycheck", grp: "Income", kind: "income" },
  { name: "Other Income", grp: "Income", kind: "income" },
  { name: "Rent / Mortgage", grp: "Home" }, { name: "Utilities", grp: "Home" }, { name: "Phone & Internet", grp: "Home" },
  { name: "Groceries", grp: "Food" }, { name: "Dining Out", grp: "Food" },
  { name: "Gas", grp: "Transportation" }, { name: "Car Payment", grp: "Transportation" }, { name: "Car Insurance", grp: "Transportation" },
  { name: "Clothing", grp: "Personal" }, { name: "Health", grp: "Personal" }, { name: "Fun Money", grp: "Personal" },
  { name: "Childcare", grp: "Family" }, { name: "School & Tuition", grp: "Family" }, { name: "Kids Activities", grp: "Family" },
  { name: "Giving", grp: "Giving & Saving" }, { name: "Savings", grp: "Giving & Saving" },
  { name: "Subscriptions", grp: "Lifestyle" }, { name: "Gifts", grp: "Lifestyle" },
];
const PRESELECT = new Set(["Paycheck", "Other Income", "Rent / Mortgage", "Utilities", "Phone & Internet", "Groceries", "Dining Out", "Gas", "Car Insurance", "Clothing", "Health", "Fun Money", "Giving", "Savings"]);

export default function Onboarding({ user, onDone }) {
  const [step, setStep] = useState(0);
  const [style, setStyle] = useState("zero");
  const [cats, setCats] = useState(DEFAULTS.map((c) => ({ ...c, kind: c.kind || "expense", on: PRESELECT.has(c.name) })));
  const [custom, setCustom] = useState({ name: "", grp: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const groups = [...new Set(cats.map((c) => c.grp))];

  function addCustom() {
    if (!custom.name.trim()) return;
    const grp = custom.grp.trim() || "Everyday";
    setCats([...cats, { name: custom.name.trim(), grp, kind: grp.toLowerCase() === "income" ? "income" : "expense", on: true }]);
    setCustom({ name: "", grp: "" });
  }

  async function finish(next) {
    setErr(""); setBusy(true);
    try {
      await api("/api/setup", { body: { budget_style: style, categories: cats.filter((c) => c.on) } });
      onDone(next);
    } catch (e) { setErr(e.message); setBusy(false); }
  }

  return (
    <div className="auth" style={{ justifyContent: "flex-start", paddingTop: 40 }}>
      <div className="steps">{[0, 1, 2].map((i) => <span key={i} className={i <= step ? "on" : ""} />)}</div>

      {step === 0 && (
        <>
          <div><div className="big">Welcome, {user.name.split(" ")[0]}!</div><div className="muted">How would you like to budget?</div></div>
          <button className={"option" + (style === "zero" ? " on" : "")} onClick={() => setStyle("zero")}>
            <span className="oi"><Icon name="target" /></span>
            <span><b>Every dollar gets a job</b><span className="small muted">Plan your income until $0 is left to assign (zero-based).</span></span>
          </button>
          <button className={"option" + (style === "limits" ? " on" : "")} onClick={() => setStyle("limits")}>
            <span className="oi"><Icon name="chart" /></span>
            <span><b>Spending limits</b><span className="small muted">Set a limit for each category and track against it.</span></span>
          </button>
          <span className="small muted">You can change this anytime in Settings.</span>
          <button className="btn" onClick={() => setStep(1)}>Continue</button>
        </>
      )}

      {step === 1 && (
        <>
          <div><div className="big">Pick your categories</div><div className="muted">Tap to turn on or off. You can add more later.</div></div>
          {groups.map((g) => (
            <div key={g} className="card flat">
              <h3>{g}</h3>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {cats.map((c, i) => c.grp === g && (
                  <button key={i} className="chip" onClick={() => setCats(cats.map((x, j) => j === i ? { ...x, on: !x.on } : x))}
                    style={c.on ? { background: "var(--primary)", color: "var(--surface)", borderColor: "var(--primary)" } : {}}>
                    {c.on ? "✓ " : ""}{c.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="card flat stack">
            <h3>Add your own</h3>
            <div className="grid2">
              <input placeholder="Category name" value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} />
              <input placeholder="Group (e.g. Home)" value={custom.grp} onChange={(e) => setCustom({ ...custom, grp: e.target.value })} list="grp-list" />
              <datalist id="grp-list">{groups.map((g) => <option key={g} value={g} />)}</datalist>
            </div>
            <button className="btn secondary" onClick={addCustom}><Icon name="plus" size={18} /> Add</button>
          </div>
          <div className="grid2">
            <button className="btn ghost" onClick={() => setStep(0)}>Back</button>
            <button className="btn" onClick={() => setStep(2)} disabled={!cats.some((c) => c.on)}>Continue</button>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <div><div className="big">Add your spending</div><div className="muted">Choose how transactions get into Penny & Plan. You can use both.</div></div>
          <button className="option" onClick={() => finish("history")} disabled={busy}>
            <span className="oi"><Icon name="inbox" /></span>
            <span><b>Upload past statements</b><span className="small muted">Recommended: 1–3 months of PDFs or photos so your first budget is based on real spending.</span></span>
          </button>
          <button className="option" onClick={() => finish("bank")} disabled={busy}>
            <span className="oi"><Icon name="bank" /></span>
            <span><b>Link a bank or credit card</b><span className="small muted">Transactions come in automatically, starting this month.</span></span>
          </button>
          <button className="option" onClick={() => finish("photo")} disabled={busy}>
            <span className="oi"><Icon name="camera" /></span>
            <span><b>Take a picture of a statement</b><span className="small muted">We read the lines; you confirm them.</span></span>
          </button>
          <button className="option" onClick={() => finish(null)} disabled={busy}>
            <span className="oi"><Icon name="pen" /></span>
            <span><b>I'll do this later</b><span className="small muted">Add transactions by hand or by chatting.</span></span>
          </button>
          {err && <div className="error">{err}</div>}
          <button className="btn ghost" onClick={() => setStep(1)}>Back</button>
        </>
      )}
    </div>
  );
}
