import { q, one } from "@/lib/db";
import { requireUser, handle, HttpError } from "@/lib/auth";
import { monthStatus, setPlanned } from "@/lib/budget";
export const dynamic = "force-dynamic";

// Budget lines from another app: make any missing categories, then fill the month's amounts
// (an open month gets them right away; a month not started yet gets them on its Start screen)
export const POST = handle(async (req) => {
  const user = await requireUser();
  const hh = user.household_id;
  const { ym, lines } = await req.json();
  if (!/^\d{4}-\d{2}$/.test(ym || "") || !Array.isArray(lines) || !lines.length) throw new HttpError(400, "Nothing to bring in");
  const cats = await q(`SELECT id, name, grp, kind FROM categories WHERE household_id=$1 AND NOT archived`, [hh]);
  let made = 0; const amounts = {};
  for (const l of lines.slice(0, 300)) {
    const name = String(l.name || "").trim().slice(0, 80); if (!name) continue;
    let c = cats.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!c) {
      c = await one(`INSERT INTO categories (household_id, name, grp, kind, sort) VALUES ($1,$2,$3,$4,$5) RETURNING id, name, grp, kind`,
        [hh, name, String(l.grp || "Everyday").trim().slice(0, 60), l.kind === "income" ? "income" : "expense", 500 + made]);
      cats.push(c); made++;
    }
    amounts[c.id] = Math.round(((amounts[c.id] || 0) + (Number(l.planned) || 0)) * 100) / 100;
  }
  const st = await monthStatus(hh, ym);
  if (st === "closed") throw new HttpError(400, "That month is closed. Reopen it first, or pick another month.");
  if (st === "open") { for (const [id, v] of Object.entries(amounts)) await setPlanned(hh, ym, Number(id), v); return { made, filled: Object.keys(amounts).length, where: "budget" }; }
  // not started: put them on the Start screen
  const d = await one(`SELECT data FROM start_drafts WHERE household_id=$1 AND ym=$2`, [hh, ym]);
  const data = d?.data || { vals: {}, parts: {}, reps: {} };
  for (const [id, v] of Object.entries(amounts)) { data.vals[id] = String(v); if (data.parts) delete data.parts[id]; }
  await q(`INSERT INTO start_drafts (household_id, ym, data, updated_at) VALUES ($1,$2,$3,now()) ON CONFLICT (household_id, ym) DO UPDATE SET data=EXCLUDED.data, updated_at=now()`, [hh, ym, JSON.stringify(data)]);
  return { made, filled: Object.keys(amounts).length, where: "start" };
});
