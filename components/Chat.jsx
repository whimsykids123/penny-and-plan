"use client";
import { useEffect, useRef, useState } from "react";
import { api, Icon, Sheet } from "./ui";
import Mic, { speak } from "./Mic";

const CHIPS = ["How much is left in Groceries?", "Move $50 from Dining Out to Groceries", "I spent $20 at Starbucks for Dining Out", "Change theme to lavender", "Add goal Vacation for $2000", "help"];

export default function Chat({ ym, user, onClose, onChanged }) {
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  const [voice, setVoice] = useState(() => { try { return localStorage.getItem("pp_voice") === "1"; } catch { return false; } });
  const toggleVoice = () => { const v = !voice; setVoice(v); try { localStorage.setItem("pp_voice", v ? "1" : "0"); } catch {} if (!v) window.speechSynthesis?.cancel(); };

  useEffect(() => {
    api("/api/chat").then((r) => setMsgs(r.items.length ? r.items : [{ role: "app", text: `Hi ${user.name.split(" ")[0]}! Tell me what to change in your budget, or ask a question. Type "help" to see examples.` }]));
  }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, busy]);

  async function send(t) {
    const m = (t ?? text).trim();
    if (!m || busy) return;
    setText(""); setBusy(true);
    setMsgs((x) => [...x, { role: "user", text: m }]);
    try {
      const r = await api("/api/chat", { body: { text: m, ym } });
      setMsgs((x) => [...x, { role: "app", text: r.reply }]);
      if (voice) speak(r.reply);
      onChanged(r.themeChanged, r.prefsChanged);
    } catch (e) {
      setMsgs((x) => [...x, { role: "app", text: e.message }]);
    }
    setBusy(false);
  }

  return (
    <Sheet title="Chat" onClose={onClose} full right={<>{user.has_ai && <span className="pill"><Icon name="sparkle" size={12} /> AI on</span>}<button className="icon-btn" onClick={toggleVoice} aria-label={voice ? "Stop reading replies aloud" : "Read replies aloud"}><Icon name={voice ? "speaker" : "mute"} size={18} /></button></>}>
      <div className="chat-list">
        {msgs.map((m, i) => <div key={i} className={"msg " + (m.role === "user" ? "user" : "bot")}>{m.text}</div>)}
        {busy && <div className="msg bot"><span className="spin" /></div>}
        <div ref={end} />
      </div>
      <div className="chips">{CHIPS.map((c) => <button key={c} className="chip" onClick={() => send(c)}>{c}</button>)}</div>
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type or tap the mic and talk…" />
        <Mic onText={setText} onFinal={(t) => send(t)} />
        <button className="icon-btn primary" style={{ width: 48, height: 48, flex: "none" }} aria-label="Send" disabled={busy}><Icon name="send" size={18} /></button>
      </form>
    </Sheet>
  );
}
