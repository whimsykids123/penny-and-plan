"use client";
import { useEffect, useRef, useState } from "react";

// Drag and drop by a ≡ handle, for touch and mouse.
// Rows are marked data-line-id="…" data-line-grp="…"; main categories are marked data-grp="…".
// onDrop({ kind: "line", id, grp, beforeId })  → move a line into grp, before beforeId (null = at the end)
// onDrop({ kind: "group", grp, beforeGrp })    → move a main category before beforeGrp (null = at the end)
export function useDrag(onDrop) {
  const [drag, setDrag] = useState(null); // { kind, id, label, x, y, dy, w }
  const [over, setOver] = useState(null); // where it would land
  const st = useRef({});
  st.current.onDrop = onDrop;

  useEffect(() => {
    if (!drag) return;
    let raf = 0;
    const scroller = st.current.scroller;
    function target(x, y) {
      const els = document.elementsFromPoint(x, y);
      if (drag.kind === "line") {
        const row = els.map((e) => e.closest?.("[data-line-id]")).find((e) => e && e.dataset.lineId !== String(drag.id));
        if (row) {
          const r = row.getBoundingClientRect(), grp = row.dataset.lineGrp;
          if (y < r.top + r.height / 2) return { grp, beforeId: Number(row.dataset.lineId) };
          // after this row = before the next row in the same group
          const rows = [...document.querySelectorAll(`[data-line-grp="${CSS.escape(grp)}"]`)].filter((e) => e.dataset.lineId !== String(drag.id));
          const nxt = rows[rows.indexOf(row) + 1];
          return { grp, beforeId: nxt ? Number(nxt.dataset.lineId) : null };
        }
        const card = els.map((e) => e.closest?.("[data-grp]")).find(Boolean);
        if (card && card.dataset.grp !== "Transfers") return { grp: card.dataset.grp, beforeId: null };
        return null;
      }
      const cards = [...document.querySelectorAll("[data-grp][data-movable]")].filter((e) => e.dataset.grp !== drag.id);
      for (const c of cards) { const r = c.getBoundingClientRect(); if (y < r.top + r.height / 2) return { beforeGrp: c.dataset.grp }; }
      return cards.length ? { beforeGrp: null } : null;
    }
    function move(e) {
      e.preventDefault();
      st.current.x = e.clientX; st.current.y = e.clientY;
      setDrag((d) => d && { ...d, x: e.clientX, y: e.clientY });
      const o = target(e.clientX, e.clientY); st.current.over = o; setOver(o);
    }
    // scroll while holding near the top or bottom edge
    function tick() {
      const y = st.current.y, h = window.innerHeight;
      const sp = y < 110 ? -12 : y > h - 110 ? 12 : 0;
      if (sp) { if (scroller) scroller.scrollTop += sp; else window.scrollBy(0, sp); const o = target(st.current.x, y); st.current.over = o; setOver(o); }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    function up() {
      const o = st.current.over; st.current.over = null;
      setOver(null); setDrag(null);
      if (o) st.current.onDrop(drag.kind === "line" ? { kind: "line", id: drag.id, ...o } : { kind: "group", grp: drag.id, ...o });
    }
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  }, [drag?.kind, drag?.id]);

  // props for a ≡ handle
  function handle(kind, id, label) {
    return {
      className: "drag-handle", "aria-label": `Drag ${label}`, role: "button",
      onPointerDown: (e) => {
        e.preventDefault();
        const row = e.currentTarget.closest(kind === "line" ? "[data-line-id]" : "[data-grp]");
        const r = row.getBoundingClientRect();
        let s = row.parentElement; while (s && s !== document.body && !(s.scrollHeight > s.clientHeight && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
        st.current.scroller = s && s !== document.body ? s : null;
        st.current.x = e.clientX; st.current.y = e.clientY;
        setDrag({ kind, id, label, x: e.clientX, y: e.clientY, dy: e.clientY - r.top, w: r.width, left: r.left });
        setOver(null); st.current.over = null;
      },
    };
  }
  // the floating copy that follows the finger
  const ghost = drag && (
    <div className="drag-ghost" style={{ top: drag.y - drag.dy, left: drag.left, width: drag.w }}>
      <span className="drag-handle">≡</span><b>{drag.label}</b>
    </div>
  );
  // class names for rows/cards: dim the one being dragged, line where it will land
  const lineCls = (id, grp) => (drag?.kind === "line" && drag.id === id ? " dragging" : "") + (over && drag?.kind === "line" && over.beforeId === id ? " drop-before" : "");
  const endCls = (grp) => (over && drag?.kind === "line" && over.grp === grp && over.beforeId == null ? " drop-end" : "");
  const grpCls = (grp) => (drag?.kind === "group" && drag.id === grp ? " dragging" : "") + (over && drag?.kind === "group" && over.beforeGrp === grp ? " drop-before-card" : "");
  const grpEndCls = over && drag?.kind === "group" && over.beforeGrp == null ? " drop-end-card" : "";
  return { handle, ghost, lineCls, endCls, grpCls, grpEndCls, dragging: !!drag };
}

// Apply a drop to a flat list of lines (grouped in order). Returns { list, changedGrp, order, kind }
export function applyLineDrop(list, { id, grp, beforeId }) {
  const it = list.find((x) => x.id === id);
  if (!it) return null;
  const into = list.find((x) => x.grp === grp && x.id !== id);
  const kind = into ? into.kind : it.kind;
  const moved = { ...it, grp, kind };
  const rest = list.filter((x) => x.id !== id);
  let at = beforeId != null ? rest.findIndex((x) => x.id === beforeId) : -1;
  if (at < 0) { const last = rest.map((x) => x.grp).lastIndexOf(grp); at = last < 0 ? rest.length : last + 1; }
  rest.splice(at, 0, moved);
  return { list: rest, changedGrp: it.grp !== grp || it.kind !== kind, kind, order: rest.filter((x) => x.grp === grp).map((x) => x.id) };
}

// Save a line drop: its new main category (if changed), then the order inside it
export async function saveLineDrop(api, id, r, grp) {
  if (r.changedGrp) await api("/api/categories", { method: "PATCH", body: { id, grp, kind: r.kind } });
  await api("/api/categories", { method: "PATCH", body: { order: r.order } });
}

export function applyGroupDrop(groups, { grp, beforeGrp }) {
  const rest = groups.filter((g) => g !== grp);
  const at = beforeGrp == null ? rest.length : rest.indexOf(beforeGrp);
  rest.splice(at < 0 ? rest.length : at, 0, grp);
  return rest;
}
