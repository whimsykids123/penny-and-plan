"use client";
import { useState } from "react";
import { api, Icon, Sheet } from "./ui";

// Tell the app the category list changed (App reloads it)
export const catsChanged = () => { try { window.dispatchEvent(new Event("pp:cats")); } catch {} };

export function CatOptions({ categories }) {
  const groups = [...new Set(categories.map((c) => c.grp))];
  return groups.map((g) => (
    <optgroup key={g} label={g}>{categories.filter((c) => c.grp === g).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
  ));
}

// ▲ ▼ buttons for one line; moveLine swaps it with its neighbor inside its main category and saves the new order
export function MoveArrows({ name, first, last, onMove }) {
  const b = (dis) => ({ opacity: dis ? 0.3 : 1, width: 34, height: 34 });
  return (
    <span className="row" style={{ gap: 6 }}>
      <button className="icon-btn" aria-label={`Move ${name} up`} disabled={first} style={b(first)} onClick={() => onMove(-1)}>▲</button>
      <button className="icon-btn" aria-label={`Move ${name} down`} disabled={last} style={b(last)} onClick={() => onMove(1)}>▼</button>
    </span>
  );
}
export function moveLine(all, id, d) {
  const c = all.find((x) => x.id === id);
  const ids = all.filter((x) => x.grp === c.grp).map((x) => x.id);
  const i = ids.indexOf(id), j = i + d;
  if (j < 0 || j >= ids.length) return null;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  api("/api/categories", { method: "PATCH", body: { order: ids } }).then(catsChanged).catch(() => {});
  // the whole list in its new order
  const others = all.filter((x) => x.grp !== c.grp);
  const firstAt = all.findIndex((x) => x.grp === c.grp);
  const moved = ids.map((k) => all.find((x) => x.id === k));
  const out = [...others]; out.splice(all.slice(0, firstAt).filter((x) => x.grp !== c.grp).length, 0, ...moved);
  return out;
}

// A category picker with "+ New category…" at the bottom
export function CatSelect({ value, onChange, categories, empty = "Choose category…", style, filter }) {
  const [adding, setAdding] = useState(false);
  const list = filter ? categories.filter(filter) : categories;
  return (
    <>
      <select style={style} value={value ?? ""} onChange={(e) => (e.target.value === "__new" ? setAdding(true) : onChange(e.target.value))}>
        <option value="">{empty}</option>
        <CatOptions categories={list} />
        <option value="__new">＋ New category…</option>
      </select>
      {adding && <CategoryEditor categories={categories} onClose={() => setAdding(false)} onSaved={(c) => { setAdding(false); if (c) onChange(String(c.id)); }} />}
    </>
  );
}

// Add or edit one category: name, group, money in/out, remove
export function CategoryEditor({ cat, categories, defaultGroup, onClose, onSaved }) {
  const groups = [...new Set(categories.map((c) => c.grp))];
  const [name, setName] = useState(cat?.name || "");
  const [grp, setGrp] = useState(cat?.grp || defaultGroup || groups.find((g) => g !== "Income" && g !== "Transfers") || "Everyday");
  const [newGrp, setNewGrp] = useState("");
  const [kind, setKind] = useState(cat?.kind || (defaultGroup === "Income" ? "income" : "expense"));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const group = grp === "__new" ? newGrp.trim() : grp;

  async function save() {
    if (!name.trim()) return setErr("Give it a name");
    if (!group) return setErr("Pick or type a main category");
    setBusy(true); setErr("");
    try {
      let c;
      if (cat) { await api("/api/categories", { method: "PATCH", body: { id: cat.id, name: name.trim(), grp: group, kind } }); c = { ...cat, name: name.trim(), grp: group, kind }; }
      else c = await api("/api/categories", { body: { name: name.trim(), grp: group, kind } });
      catsChanged();
      onSaved(c);
    } catch (e) { setErr(e.message); setBusy(false); }
  }
  async function remove() {
    if (!confirm(`Remove ${cat.name}? Its past transactions are kept.`)) return;
    try { await api("/api/categories", { method: "PATCH", body: { id: cat.id, archived: true } }); catsChanged(); onSaved(null); }
    catch (e) { setErr(e.message); }
  }
  return (
    <Sheet title={cat ? "Edit category" : "New category"} onClose={onClose}>
      <div className="stack">
        <div className="field"><label>Name</label><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Kids Activities" /></div>
        <div className="field"><label>Main category</label>
          <select value={grp} onChange={(e) => { setGrp(e.target.value); if (e.target.value === "Income") setKind("income"); }}>
            {groups.map((g) => <option key={g} value={g}>{g}</option>)}
            <option value="__new">＋ New main category…</option>
          </select>
        </div>
        {grp === "__new" && <div className="field"><label>New main category name</label><input value={newGrp} onChange={(e) => setNewGrp(e.target.value)} placeholder="e.g. Family" /></div>}
        <div className="seg">
          <button className={kind === "expense" ? "on" : ""} onClick={() => setKind("expense")}>Money out</button>
          <button className={kind === "income" ? "on" : ""} onClick={() => setKind("income")}>Money in</button>
        </div>
        {err && <div className="error">{err}</div>}
        <button className="btn" onClick={save} disabled={busy}>{busy ? <span className="spin" /> : cat ? "Save changes" : "Add category"}</button>
        {cat && <button className="btn danger" onClick={remove}><Icon name="trash" size={18} /> Remove category</button>}
      </div>
    </Sheet>
  );
}

// Rename a whole group
export function GroupEditor({ group, onClose, onSaved }) {
  const [name, setName] = useState(group);
  const [err, setErr] = useState("");
  async function save() {
    if (!name.trim()) return setErr("Give it a name");
    try { await api("/api/categories", { method: "PATCH", body: { renameGroup: { from: group, to: name.trim() } } }); catsChanged(); onSaved(); }
    catch (e) { setErr(e.message); }
  }
  return (
    <Sheet title="Rename main category" onClose={onClose}>
      <div className="stack">
        <div className="field"><label>Main category name</label><input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} /></div>
        {err && <div className="error">{err}</div>}
        <button className="btn" onClick={save}>Save</button>
      </div>
    </Sheet>
  );
}

// Add a main category (a group) with its first budget line
export function MainCategoryEditor({ onClose, onSaved }) {
  const [group, setGroup] = useState("");
  const [lines, setLines] = useState("");
  const [kind, setKind] = useState("expense");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    const g = group.trim();
    if (!g) return setErr("Give the main category a name");
    const names = lines.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    if (!names.length) names.push(g);
    setBusy(true); setErr("");
    try {
      for (const n of names) await api("/api/categories", { body: { name: n, grp: g, kind } });
      catsChanged(); onSaved();
    } catch (e) { setErr(e.message); setBusy(false); }
  }
  return (
    <Sheet title="New main category" onClose={onClose}>
      <div className="stack">
        <div className="field"><label>Main category name</label><input autoFocus value={group} onChange={(e) => setGroup(e.target.value)} placeholder="e.g. Family, Pets, Business" /></div>
        <div className="field"><label>Categories inside it (optional)</label>
          <textarea rows={3} value={lines} onChange={(e) => setLines(e.target.value)} placeholder="Separate with commas, e.g. Childcare, School, Activities" />
          <span className="small muted">Leave blank to start with one line named the same as the main category. You can add more anytime.</span></div>
        <div className="seg">
          <button className={kind === "expense" ? "on" : ""} onClick={() => setKind("expense")}>Money out</button>
          <button className={kind === "income" ? "on" : ""} onClick={() => setKind("income")}>Money in</button>
        </div>
        {err && <div className="error">{err}</div>}
        <button className="btn" onClick={save} disabled={busy}>{busy ? <span className="spin" /> : "Add main category"}</button>
      </div>
    </Sheet>
  );
}

// Move one line into a different main category
export function MoveToSheet({ cat, categories, onClose, onSaved }) {
  const groups = [...new Set(categories.filter((c) => c.kind !== "transfer").map((c) => c.grp))];
  const [newGrp, setNewGrp] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function go(g) {
    g = g.trim(); if (!g) return setErr("Type a name for the new main category");
    // moving into Income makes it money in; moving out of Income makes it money out
    const into = categories.find((c) => c.grp === g);
    const kind = into ? into.kind : g.toLowerCase() === "income" ? "income" : "expense";
    setBusy(true); setErr("");
    try { await api("/api/categories", { method: "PATCH", body: { id: cat.id, grp: g, kind } }); catsChanged(); onSaved({ ...cat, grp: g, kind }); }
    catch (e) { setErr(e.message); setBusy(false); }
  }
  return (
    <Sheet title={`Move ${cat.name} to…`} onClose={onClose}>
      <div className="stack">
        {groups.map((g) => (
          <button key={g} className="btn secondary" disabled={busy || g === cat.grp} style={{ justifyContent: "space-between" }} onClick={() => go(g)}>
            <span>{g}</span>{g === cat.grp && <span className="small muted">Here now</span>}
          </button>
        ))}
        <div className="field"><label>Or a new main category</label>
          <input value={newGrp} onChange={(e) => setNewGrp(e.target.value)} placeholder="e.g. Family" onKeyDown={(e) => e.key === "Enter" && go(newGrp)} />
        </div>
        {newGrp.trim() && <button className="btn" disabled={busy} onClick={() => go(newGrp)}>Move to {newGrp.trim()}</button>}
        {err && <div className="error">{err}</div>}
      </div>
    </Sheet>
  );
}
