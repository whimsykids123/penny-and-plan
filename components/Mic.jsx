"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./ui";

// Talk instead of type (uses the phone/browser's own speech recognition — free)
export function speechSupported() {
  return typeof window !== "undefined" && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export default function Mic({ onText, onFinal, size = 48 }) {
  const [on, setOn] = useState(false);
  const [ok, setOk] = useState(false);
  const rec = useRef(null);
  useEffect(() => { setOk(speechSupported()); return () => rec.current?.abort?.(); }, []);
  if (!ok) return null;

  function toggle() {
    if (on) { rec.current?.stop(); return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const r = new SR();
    r.lang = navigator.language || "en-US";
    r.interimResults = true;
    r.continuous = false;
    let finalText = "";
    r.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) {
        text += e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText = text;
      }
      onText(text);
    };
    r.onend = () => { setOn(false); if (finalText && onFinal) onFinal(finalText.trim()); };
    r.onerror = () => setOn(false);
    rec.current = r;
    r.start();
    setOn(true);
  }
  return (
    <button type="button" className={"icon-btn" + (on ? " primary" : "")} onClick={toggle}
      aria-label={on ? "Stop listening" : "Talk"} style={{ width: size, height: size, flex: "none", ...(on ? { background: "var(--accent)", borderColor: "var(--accent)" } : {}) }}>
      {on ? <span className="spin" style={{ color: "#fff" }} /> : <Icon name="mic" size={20} />}
    </button>
  );
}

export function speak(text) {
  try {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text).replace(/[•]/g, "").slice(0, 600));
    u.rate = 1.05;
    window.speechSynthesis.speak(u);
  } catch {}
}
