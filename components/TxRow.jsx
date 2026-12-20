"use client";
import { useState } from "react";
import { api, money, Icon } from "./ui";

// One transaction: round date badge · merchant + account · amount with its category pill.
// The date circle stays dashed until you've reviewed it yourself, even if we guessed the category.
// When we guessed, a ✓ sits next to the category: tap it to confirm, or tap the row to change it.
export default function TxRow({ t, categories, onOpen, onConfirmed, showCash = true, indent }) {
  const [ok, setOk] = useState(false);
  const d = new Date(String(t.date).slice(0, 10) + "T12:00:00");
  const cat = categories.find((c) => c.id === t.category_id);
  const where = t.source === "cash" ? "Cash" : t.account_name || (t.source === "photo" ? "Statement" : t.source === "import" ? "Imported" : "Added by hand");
  const income = Number(t.amount) > 0;
  const guessed = cat && t.cat_auto && !ok;
  async function confirm(e) {
    e.stopPropagation();
    setOk(true);
    try { await api(`/api/transactions/${t.id}`, { method: "PATCH", body: { category_id: t.category_id } }); onConfirmed && onConfirmed(); }
    catch { setOk(false); }
  }
  const open = () => onOpen(t);
  return (
    <div className={"txr" + (indent ? " indent" : "")} role="button" tabIndex={0} onClick={open} onKeyDown={(e) => { if (e.key === "Enter") open(); }}>
      <span className={"txr-date" + (cat && !guessed ? " done" : "")} aria-hidden="true">
        <b>{d.toLocaleDateString("en-US", { month: "short" })}</b><span>{d.getDate()}</span>
      </span>
      <span className="txr-main">
        <span className="txr-name">{t.description}</span>
        <span className="txr-acct">{where}{t.note ? ` · ${t.note}` : ""}</span>
      </span>
      <span className="txr-right">
        <span className={"txr-amt num" + (income ? " good" : "")}>{income ? "+" : "-"}{money(Math.abs(t.amount), true).replace("-", "")}</span>
        <span className="txr-cat">
          <span className={"txr-pill" + (cat ? "" : " empty") + (guessed ? " guess" : "") + (t.source === "cash" && showCash ? " cash" : "")}>{cat ? cat.name : "+ Category"}</span>
          {guessed && <button className="txr-ok" onClick={confirm} aria-label={`Confirm ${cat.name}`}><Icon name="check" size={14} /></button>}
        </span>
      </span>
    </div>
  );
}
