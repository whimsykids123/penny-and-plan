// Recurring schedules for budget lines (paychecks, rent, etc.). Shared by server and browser.
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const FREQS = [
  ["weekly", "Every week"],
  ["biweekly", "Every 2 weeks"],
  ["semimonthly", "Twice a month"],
  ["monthly", "Once a month"],
];

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };
const daysIn = (y, m) => new Date(y, m, 0).getDate();

// All dates in the month (YYYY-MM) when this schedule happens
export function occurrences(s, ym) {
  if (!s || !s.freq) return [];
  const [y, m] = ym.split("-").map(Number);
  const last = daysIn(y, m);
  const out = [];
  if (s.freq === "monthly") {
    out.push(iso(new Date(y, m - 1, Math.min(Number(s.day) || 1, last), 12)));
  } else if (s.freq === "semimonthly") {
    const ds = (s.days && s.days.length ? s.days : [1, 15]).map(Number);
    for (const d of [...new Set(ds)].sort((a, b) => a - b)) out.push(iso(new Date(y, m - 1, Math.min(d, last), 12)));
  } else if (s.freq === "weekly" || s.freq === "biweekly") {
    const wd = Number(s.weekday ?? 5);
    const step = s.freq === "weekly" ? 7 : 14;
    let first = new Date(y, m - 1, 1, 12);
    while (first.getDay() !== wd) first.setDate(first.getDate() + 1);
    if (s.freq === "biweekly" && s.anchor) {
      const diff = Math.round((first - parse(s.anchor)) / 86400000);
      const mod = ((diff % 14) + 14) % 14;
      if (mod !== 0) first.setDate(first.getDate() + (14 - mod));
    }
    for (let d = new Date(first); d.getMonth() === m - 1; d.setDate(d.getDate() + step)) out.push(iso(d));
  }
  return out;
}

export function describe(s) {
  if (!s || !s.freq) return "";
  if (s.freq === "weekly") return `Every ${DAYS[s.weekday ?? 5]}`;
  if (s.freq === "biweekly") return `Every other ${DAYS[s.weekday ?? 5]}`;
  if (s.freq === "semimonthly") return `On the ${(s.days || [1, 15]).map(ord).join(" & ")}`;
  if (s.freq === "monthly") return `Monthly on the ${ord(s.day || 1)}`;
  return "";
}
export function ord(n) {
  n = Number(n);
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// Match expected dates with real transactions (within 4 days)
export function matchExpected(dates, txs, kind) {
  const pool = txs.map((t) => ({ ...t, used: false }));
  const today = iso(new Date());
  return dates.map((d) => {
    const dt = parse(d);
    let best = null, bestGap = 99;
    for (const t of pool) {
      if (t.used) continue;
      if (kind === "income" ? Number(t.amount) <= 0 : Number(t.amount) >= 0) continue;
      const gap = Math.abs(Math.round((parse(String(t.date).slice(0, 10)) - dt) / 86400000));
      if (gap <= 4 && gap < bestGap) { best = t; bestGap = gap; }
    }
    if (best) best.used = true;
    return { date: d, tx: best, status: best ? "done" : d < today ? "missed" : "expected" };
  });
}
