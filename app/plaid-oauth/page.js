"use client";
import { useEffect, useState } from "react";
import { openPlaid } from "@/components/AddSheet";

// Some banks (like Chase) send people back here after signing in on the bank's own site
export default function PlaidOAuth() {
  const [msg, setMsg] = useState("Finishing your bank connection…");
  useEffect(() => {
    let token = null;
    try { token = localStorage.getItem("pp_link_token"); } catch {}
    if (!token) { setMsg("Please start linking your bank again from the app."); return; }
    openPlaid({
      token,
      receivedRedirectUri: window.location.href,
      onLinked: () => { location.href = "/"; },
      onError: (e) => setMsg(e.message),
      onExit: () => { location.href = "/"; },
    }).catch((e) => setMsg(e.message));
  }, []);
  return <div className="auth"><div className="logo-big">P&</div><p>{msg}</p></div>;
}
