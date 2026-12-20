"use client";
import { money } from "./ui";

// One transaction (the date circle stays dashed until you've reviewed it yourself, even if we guessed the category): round date badge · merchant + account · amount with its category pill
export default function TxRow({ t, categories, onOpen, showCash = true, indent }) {
  const d = new Date(String(t.date).slice(0, 10) + "T12:00:00");
  const cat = categories.find((c) => c.id === t.category_id);
  const where = t.source === "cash" ? "Cash" : t.account_name || (t.source === "photo" ? "Statement" : t.source === "import" ? "Imported" : "Added by hand");
  const income = Number(t.amount) > 0;
  return (
    <button className={"txr" + (indent ? " indent" : "")} onClick={() => onOpen(t)}>
      <span className={"txr-date" + (cat && !t.cat_auto ? " done" : "")} aria-hidden="true">
        <b>{d.toLocaleDateString("en-US", { month: "short" })}</b><span>{d.getDate()}</span>
      </span>
      <span className="txr-main">
        <span className="txr-name">{t.description}</span>
        <span className="txr-acct">{where}{t.note ? ` · ${t.note}` : ""}</span>
      </span>
      <span className="txr-right">
        <span className={"txr-amt num" + (income ? " good" : "")}>{income ? "+" : "-"}{money(Math.abs(t.amount), true).replace("-", "")}</span>
        <span className={"txr-pill" + (cat ? "" : " empty") + (t.source === "cash" && showCash ? " cash" : "")}>{cat ? cat.name : "+ Category"}</span>
      </span>
    </button>
  );
}
