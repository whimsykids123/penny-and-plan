"use client";
import { useEffect, useState } from "react";
import { api, money, Donut, MONTHS, Icon } from "./ui";

export default function Reports({ ym, theme }) {
  const [year, setYear] = useState(Number(ym.slice(0, 4)));
  const [tab, setTab] = useState("trends");
  const [data, setData] = useState(null);
  const [monthSel, setMonthSel] = useState(ym);

  useEffect(() => { setData(null); api(`/api/reports?year=${year}`).then(setData); }, [year]);
  useEffect(() => { if (monthSel.slice(0, 4) !== String(year)) setMonthSel(`${year}-${ym.slice(5)}`); }, [year]);

  return (
    <div className="page">
      <div className="row">
        <button className="icon-btn" onClick={() => setYear(year - 1)} aria-label="Previous year"><Icon name="chevL" /></button>
        <b style={{ fontSize: 20 }}>{year}</b>
        <button className="icon-btn" onClick={() => setYear(year + 1)} aria-label="Next year"><Icon name="chevR" /></button>
      </div>
      <div className="seg">
        <button className={tab === "trends" ? "on" : ""} onClick={() => setTab("trends")}>Trends</button>
        <button className={tab === "category" ? "on" : ""} onClick={() => setTab("category")}>By category</button>
        <button className={tab === "year" ? "on" : ""} onClick={() => setTab("year")}>Year summary</button>
      </div>
      {!data ? <div className="empty"><span className="spin" /></div> :
        tab === "trends" ? <Trends data={data} year={year} /> :
        tab === "category" ? <ByCategory data={data} year={year} monthSel={monthSel} setMonthSel={setMonthSel} theme={theme} /> :
        <YearSummary data={data} year={year} theme={theme} />}
    </div>
  );
}

function Trends({ data, year }) {
  const rows = MONTHS.map((m, i) => {
    const ym = `${year}-${String(i + 1).padStart(2, "0")}`;
    const r = data.byMonth.find((x) => x.ym === ym) || {};
    const p = data.planned.find((x) => x.ym === ym) || {};
    return { label: m.slice(0, 3), income: Number(r.income || 0), spent: Number(r.spent || 0), planned: Number(p.planned || 0) };
  });
  const max = Math.max(1, ...rows.map((r) => Math.max(r.income, r.spent, r.planned)));
  const H = 160;
  const withData = rows.filter((r) => r.spent || r.income);
  const avg = withData.length ? withData.reduce((s, r) => s + r.spent, 0) / withData.length : 0;
  return (
    <>
      <div className="card">
        <h3>Income vs spending</h3>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: H + 22, paddingTop: 6 }}>
          {rows.map((r) => (
            <div key={r.label} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: H }}>
                <div title={`Income ${money(r.income)}`} style={{ width: 8, height: (r.income / max) * H, background: "var(--good)", borderRadius: "4px 4px 0 0", opacity: .85 }} />
                <div title={`Spent ${money(r.spent)}`} style={{ width: 8, height: (r.spent / max) * H, background: "var(--accent)", borderRadius: "4px 4px 0 0" }} />
              </div>
              <span style={{ fontSize: 10, color: "var(--muted)", fontWeight: 700 }}>{r.label}</span>
            </div>
          ))}
        </div>
        <div className="row small" style={{ justifyContent: "flex-start", gap: 14, marginTop: 8 }}>
          <span className="legend-item"><span className="sw" style={{ background: "var(--good)" }} />Income</span>
          <span className="legend-item"><span className="sw" style={{ background: "var(--accent)" }} />Spent</span>
        </div>
      </div>
      <div className="card">
        <h3>Month by month</h3>
        <table className="sum">
          <thead><tr><th>Month</th><th>Planned</th><th>Spent</th><th>Income</th></tr></thead>
          <tbody>{rows.filter((r) => r.spent || r.income || r.planned).map((r) => (
            <tr key={r.label}><td>{r.label}</td><td className="num">{money(r.planned)}</td><td className={"num " + (r.planned && r.spent > r.planned ? "bad" : "")}>{money(r.spent)}</td><td className="num">{money(r.income)}</td></tr>
          ))}</tbody>
        </table>
        {withData.length === 0 && <div className="empty">No data for {year} yet.</div>}
        {withData.length > 0 && <div className="small muted" style={{ marginTop: 10 }}>Average monthly spending: <b className="num">{money(avg)}</b></div>}
      </div>
    </>
  );
}

function ByCategory({ data, year, monthSel, setMonthSel, theme }) {
  const rows = data.byCategory.filter((r) => r.ym === monthSel && r.kind === "expense").map((r) => ({ name: r.name, value: -Number(r.total) })).filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  const total = rows.reduce((s, r) => s + r.value, 0);
  return (
    <>
      <select value={monthSel} onChange={(e) => setMonthSel(e.target.value)}>
        {MONTHS.map((m, i) => { const v = `${year}-${String(i + 1).padStart(2, "0")}`; return <option key={v} value={v}>{m} {year}</option>; })}
      </select>
      <div className="card">
        <div className="donut-wrap" style={{ justifyContent: "center" }}>
          <Donut segments={rows.map((r, i) => ({ value: r.value, color: theme.chart[i % theme.chart.length] }))} size={180} thickness={22}>
            <div><div className="small muted">Spent</div><div className="num" style={{ fontWeight: 800, fontSize: 22 }}>{money(total)}</div></div>
          </Donut>
        </div>
      </div>
      <div className="card">
        {rows.length === 0 && <div className="empty">No spending this month.</div>}
        {rows.map((r, i) => (
          <div key={r.name} className="cat">
            <div className="cat-top"><span className="sw" style={{ width: 10, height: 10, borderRadius: 3, background: theme.chart[i % theme.chart.length] }} /><span className="cat-name">{r.name}</span><b className="num">{money(r.value)}</b></div>
            <div className="bar"><div style={{ width: (r.value / total) * 100 + "%", background: theme.chart[i % theme.chart.length] }} /></div>
            <div className="cat-sub"><span>{Math.round((r.value / total) * 100)}% of spending</span></div>
          </div>
        ))}
      </div>
    </>
  );
}

function YearSummary({ data, year, theme }) {
  const income = data.byMonth.reduce((s, r) => s + Number(r.income), 0);
  const spent = data.byMonth.reduce((s, r) => s + Number(r.spent), 0);
  const cats = {};
  for (const r of data.byCategory) if (r.kind === "expense") cats[r.name] = (cats[r.name] || 0) - Number(r.total);
  const top = Object.entries(cats).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const closed = data.months.filter((m) => m.status === "closed").length;
  const saved = income - spent;
  return (
    <>
      <div className="card" style={{ textAlign: "center" }}>
        <div className="small muted">{year} at a glance</div>
        <div className={"big num " + (saved >= 0 ? "good" : "bad")}>{money(saved)}</div>
        <div className="small muted">{saved >= 0 ? "more came in than went out" : "more went out than came in"}</div>
        <div className="grid2" style={{ marginTop: 14 }}>
          <div><div className="small muted">Income</div><b className="num">{money(income)}</b></div>
          <div><div className="small muted">Spent</div><b className="num">{money(spent)}</b></div>
        </div>
        <div className="small muted" style={{ marginTop: 10 }}>{closed} month{closed === 1 ? "" : "s"} closed{income > 0 ? ` · ${Math.round((saved / income) * 100)}% kept` : ""}</div>
      </div>
      <div className="card">
        <h3>Where it went</h3>
        {top.length === 0 && <div className="empty">No spending in {year} yet.</div>}
        {top.map(([name, v], i) => (
          <div key={name} className="row" style={{ padding: "8px 0", borderTop: i ? "1px solid var(--line)" : 0 }}>
            <span className="legend-item"><span className="sw" style={{ background: theme.chart[i % theme.chart.length] }} />{name}</span>
            <span className="num"><b>{money(v)}</b> <span className="small muted">{money(v / 12)}/mo</span></span>
          </div>
        ))}
      </div>
    </>
  );
}
