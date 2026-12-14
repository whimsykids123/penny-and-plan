"use client";
import { useState } from "react";
import { api } from "./ui";

export default function Auth({ onDone }) {
  const [mode, setMode] = useState("login"); // login | signup
  const [join, setJoin] = useState(false);
  const [f, setF] = useState({ name: "", email: "", password: "", inviteCode: "", householdName: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      if (mode === "login") await api("/api/auth/login", { body: { email: f.email, password: f.password } });
      else await api("/api/auth/signup", { body: { ...f, inviteCode: join ? f.inviteCode : "" } });
      onDone();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <div className="auth">
      <div className="logo-big">P&</div>
      <div>
        <div className="big" style={{ fontSize: 32 }}>Penny Pinchers</div>
        <div className="muted">Give every month a plan.</div>
      </div>
      <div className="seg">
        <button className={mode === "login" ? "on" : ""} onClick={() => setMode("login")}>Sign in</button>
        <button className={mode === "signup" ? "on" : ""} onClick={() => setMode("signup")}>Create account</button>
      </div>
      <form className="stack" onSubmit={submit}>
        {mode === "signup" && (
          <div className="field"><label>Your name</label><input value={f.name} onChange={set("name")} autoComplete="name" required /></div>
        )}
        <div className="field"><label>Email</label><input type="email" value={f.email} onChange={set("email")} autoComplete="email" required /></div>
        <div className="field"><label>Password</label><input type="password" value={f.password} onChange={set("password")} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "signup" ? 8 : undefined} required />
          {mode === "signup" && <span className="small muted">At least 8 characters</span>}
        </div>
        {mode === "signup" && (
          <>
            <div className="seg">
              <button type="button" className={!join ? "on" : ""} onClick={() => setJoin(false)}>New household</button>
              <button type="button" className={join ? "on" : ""} onClick={() => setJoin(true)}>Join a household</button>
            </div>
            {join ? (
              <div className="field"><label>Invite code</label><input value={f.inviteCode} onChange={set("inviteCode")} placeholder="e.g. 4F9A2C" style={{ textTransform: "uppercase" }} required />
                <span className="small muted">Ask the person who set up your household for their code (in Settings).</span></div>
            ) : (
              <div className="field"><label>Household name (optional)</label><input value={f.householdName} onChange={set("householdName")} placeholder="The Smith Family" /></div>
            )}
          </>
        )}
        {err && <div className="error">{err}</div>}
        <button className="btn" disabled={busy}>{busy ? <span className="spin" /> : mode === "login" ? "Sign in" : "Create account"}</button>
      </form>
      <p className="small muted" style={{ textAlign: "center" }}>Your budget is private to your household.</p>
    </div>
  );
}
