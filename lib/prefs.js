// Per-person app customizations (shared by server chat and browser)
export const TABS = [["budget", "Budget"], ["activity", "Activity"], ["plan", "Plan"], ["reports", "Reports"], ["settings", "Settings"]];
export const PLAN_PARTS = [["goals", "Goals"], ["bills", "Bills"], ["debts", "Debts"], ["cash", "Cash"]];
export const HOME_PARTS = [["chart", "Spending chart"], ["bills", "Bills coming up"], ["banner", "\"Left to budget\" banner"]];

export const tabLabel = (prefs, key) => (prefs?.labels?.[key] || "").trim() || Object.fromEntries(TABS)[key];
export const isHidden = (prefs, list, key) => (prefs?.[list] || []).includes(key);

// match words a person might say to a feature
export function findFeature(text) {
  const t = String(text).toLowerCase();
  for (const [k, l] of PLAN_PARTS) if (t.includes(k) || t.includes(l.toLowerCase().replace(/s$/, ""))) return { list: "hidePlan", key: k, label: l };
  if (/report/.test(t)) return { list: "hideTabs", key: "reports", label: "Reports" };
  if (/activity|transactions tab/.test(t)) return { list: "hideTabs", key: "activity", label: "Activity" };
  if (/plan tab|\bplan\b/.test(t)) return { list: "hideTabs", key: "plan", label: "Plan" };
  if (/chart|donut|graph/.test(t)) return { list: "hideHome", key: "chart", label: "Spending chart" };
  if (/left to budget|banner/.test(t)) return { list: "hideHome", key: "banner", label: "Left to budget banner" };
  if (/coming up|upcoming/.test(t)) return { list: "hideHome", key: "bills", label: "Bills coming up" };
  return null;
}
export function findTab(text) {
  const t = String(text).toLowerCase().trim();
  return TABS.find(([k, l]) => t === k || t === l.toLowerCase())?.[0] || null;
}
