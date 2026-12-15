import { q, one } from "./db";
import { categories, setPlanned, monthView, addTransaction, currentYm, GRP_SORT_SQL } from "./budget";
import { THEMES, findTheme } from "./themes";
import { decrypt } from "./auth";
import { findFeature, findTab, tabLabel } from "./prefs";

const money = (n) => { const v = Number(n || 0); const c = Math.round(v * 100) % 100 !== 0; return (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: c ? 2 : 0, maximumFractionDigits: c ? 2 : 0 }); };
const amt = (s) => Number(String(s).replace(/[$,]/g, ""));

function matchCategory(cats, name) {
  if (!name) return null;
  const n = name.toLowerCase().replace(/\b(category|the|my|budget|line)\b/g, "").trim();
  if (!n) return null;
  return (
    cats.find((c) => c.name.toLowerCase() === n) ||
    cats.find((c) => c.name.toLowerCase().startsWith(n)) ||
    cats.find((c) => c.name.toLowerCase().includes(n)) ||
    cats.find((c) => n.includes(c.name.toLowerCase())) ||
    cats.find((c) => c.name.toLowerCase().split(/\W+/).some((w) => w.length > 2 && n.split(/\W+/).includes(w))) ||
    null
  );
}

// ---------- simple command parser (free, no AI) ----------
export function parseCommand(text) {
  const t = text.trim().replace(/[.!?]+$/, "");
  let m;
  if ((m = t.match(/^(?:move|shift|transfer)\s+\$?([\d,.]+)\s+from\s+(.+?)\s+(?:to|into)\s+(.+)$/i)))
    return [{ type: "move", amount: amt(m[1]), from: m[2], to: m[3] }];
  if ((m = t.match(/^(?:set|change|make)\s+(.+?)\s+(?:budget\s+)?(?:to|=)\s+\$?([\d,.]+)$/i)) && !/theme|color|colour/i.test(m[1]))
    return [{ type: "set_planned", category: m[1], amount: amt(m[2]) }];
  if ((m = t.match(/^add\s+(?:a\s+)?(?:new\s+)?(income\s+)?category\s+(?:called\s+)?(.+?)(?:\s+(?:in|under)\s+(?:the\s+)?(.+?)(?:\s+group)?)?(?:\s+(?:for|with|at)\s+\$?([\d,.]+))?$/i)))
    return [{ type: "add_category", name: m[2], group: m[3], kind: m[1] ? "income" : "expense", amount: m[4] ? amt(m[4]) : 0 }];
  if ((m = t.match(/^(hide|show|turn off|turn on|remove|bring back)\s+(?:the\s+)?(.+?)(?:\s+tab|\s+section)?$/i)) && findFeature(m[2]))
    return [{ type: /hide|off|remove/i.test(m[1]) ? "hide" : "show", feature: m[2] }];
  if ((m = t.match(/^rename\s+(?:the\s+)?(.+?)\s+(?:tab\s+)?to\s+(.+)$/i)) && findTab(m[1].replace(/\s+tab$/i, "")))
    return [{ type: "rename_tab", tab: m[1].replace(/\s+tab$/i, ""), to: m[2] }];
  if ((m = t.match(/^(?:start|begin)\s+(?:my\s+|the\s+)?months?\s+on\s+(?:the\s+)?(\d{1,2})/i))) return [{ type: "month_start", day: Number(m[1]) }];
  if ((m = t.match(/^rename\s+(.+?)\s+to\s+(.+)$/i))) return [{ type: "rename_category", from: m[1], to: m[2] }];
  if ((m = t.match(/^(?:delete|remove|hide)\s+(?:the\s+)?(?:category\s+)?(.+?)(?:\s+category)?$/i))) return [{ type: "delete_category", name: m[1] }];
  if (/theme|colou?r|dark mode|light mode/i.test(t)) return [{ type: "theme", name: t }];
  if ((m = t.match(/^(?:i\s+)?(?:spent|paid|add(?:ed)?\s+(?:an?\s+)?(?:expense|purchase)\s+(?:of\s+)?)\s*\$?([\d,.]+)\s+(?:on|at|for)\s+(.+?)(?:\s+(?:for|in|under)\s+(.+?))?(\s+(?:in|with|using)\s+cash)?$/i)))
    return [{ type: "add_transaction", amount: -amt(m[1]), description: m[2], category: m[3] || m[2], cash: !!m[4] || /cash/i.test(t) }];
  if ((m = t.match(/^(?:i\s+)?(?:got|received|earned)\s+\$?([\d,.]+)(?:\s+(?:from|for)\s+(.+?))?(\s+in\s+cash)?$/i)))
    return [{ type: "add_transaction", amount: amt(m[1]), description: m[2] || "Income", category: null, cash: !!m[3] }];
  if ((m = t.match(/^(?:add|new)\s+(?:a\s+)?(?:savings\s+)?goal\s+(?:called\s+|for\s+)?(.+?)\s+(?:for|of)\s+\$?([\d,.]+)$/i)))
    return [{ type: "add_goal", name: m[1], target: amt(m[2]) }];
  if ((m = t.match(/^(?:add|new)\s+(?:a\s+)?bill\s+(?:called\s+|for\s+)?(.+?)\s+(?:for\s+)?\$?([\d,.]+)(?:.*?(?:on|due)\s+(?:the\s+)?(\d{1,2}))?/i)))
    return [{ type: "add_bill", name: m[1], amount: amt(m[2]), due_day: m[3] ? Number(m[3]) : 1 }];
  if ((m = t.match(/how much(?:\s+(?:is|do i have))?\s+(?:left|remaining)(?:\s+(?:in|for)\s+(.+))?/i)) || /left to spend|left to budget/i.test(t))
    return [{ type: "ask_left", category: m?.[1] || null }];
  if (/^(help|what can you do|\?)/i.test(t)) return [{ type: "help" }];
  if (/\b(every ?dollar|ynab|import|bring in|past budget|old budget|spreadsheet)\b/i.test(t))
    return [{ type: "reply", text: "Go to Settings → Bring in a past budget. Upload the CSV you downloaded from EveryDollar (or any spreadsheet), or paste a Google Sheets link." }];
  if (/\b(duplicates?|dupes?|double[ds]?|twice)\b/i.test(t))
    return [{ type: "reply", text: "Go to Settings → Find duplicates (or tap the duplicates banner on Activity). Check the list and tap Remove — we keep the bank-feed copy." }];
  if (/\b(send (a )?request|contact|feedback|feature request|report a (bug|problem)|talk to (the )?owner)\b/i.test(t))
    return [{ type: "reply", text: "Go to Settings → Send a request. Pick what it's about, type your message, and tap Send." }];
  return null;
}

export const HELP = [
  "Here's what you can tell me:",
  "• move $50 from Dining Out to Groceries",
  "• set Groceries to $600",
  "• add category Kids Activities in Personal for $100",
  "• rename Fun Money to Spending",
  "• delete Car Payment",
  "• I spent $24 at Starbucks for Dining Out",
  "• I spent $40 on babysitter in cash",
  "• add goal Vacation for $3000",
  "• add bill Netflix $15 due on the 5th",
  "• how much is left in Groceries",
  "• change theme to lavender",
  "• hide debts / show reports",
  "• rename Plan to Goals",
  "• start my month on the 15th",
].join("\n");

// ---------- run actions ----------
export async function runActions(user, actions, ym) {
  const hh = user.household_id;
  const out = [];
  let themeChanged = null;
  let prefsChanged = false;
  for (const a of actions) {
    const cats = await categories(hh);
    try {
      switch (a.type) {
        case "move": {
          const from = matchCategory(cats, a.from), to = matchCategory(cats, a.to);
          if (!from || !to) { out.push(`I couldn't find ${!from ? `"${a.from}"` : `"${a.to}"`}.`); break; }
          const v = await monthView(hh, ym);
          const f = v.categories.find((c) => c.id === from.id), tt = v.categories.find((c) => c.id === to.id);
          await setPlanned(hh, ym, from.id, Math.max(0, f.planned - a.amount));
          await setPlanned(hh, ym, to.id, tt.planned + a.amount);
          out.push(`Moved ${money(a.amount)} from ${from.name} to ${to.name}.`);
          break;
        }
        case "set_planned": {
          const c = matchCategory(cats, a.category);
          if (!c) { out.push(`I couldn't find "${a.category}".`); break; }
          await setPlanned(hh, ym, c.id, a.amount);
          out.push(`${c.name} is now ${money(a.amount)} for this month.`);
          break;
        }
        case "add_category": {
          const name = a.name.trim().replace(/\b\w/g, (x) => x.toUpperCase());
          let grp = a.group ? a.group.trim().replace(/\b\w/g, (x) => x.toUpperCase()) : (a.kind === "income" ? "Income" : "Everyday");
          const existingGrp = cats.find((c) => c.grp.toLowerCase() === grp.toLowerCase());
          if (existingGrp) grp = existingGrp.grp;
          const c = await one(`INSERT INTO categories (household_id, grp, name, kind, sort, grp_sort) VALUES ($1,$2,$3,$4,999,${GRP_SORT_SQL}) RETURNING id`, [hh, grp, name, a.kind || "expense"]);
          if (a.amount) { try { await setPlanned(hh, ym, c.id, a.amount); } catch {} }
          out.push(`Added ${name} under ${grp}${a.amount ? ` with ${money(a.amount)}` : ""}.`);
          break;
        }
        case "rename_category": {
          const c = matchCategory(cats, a.from);
          if (!c) { out.push(`I couldn't find "${a.from}".`); break; }
          await q(`UPDATE categories SET name=$1 WHERE id=$2 AND household_id=$3`, [a.to.trim(), c.id, hh]);
          out.push(`Renamed ${c.name} to ${a.to.trim()}.`);
          break;
        }
        case "delete_category": {
          const c = matchCategory(cats, a.name);
          if (!c) { out.push(`I couldn't find "${a.name}".`); break; }
          await q(`UPDATE categories SET archived=true WHERE id=$1 AND household_id=$2`, [c.id, hh]);
          out.push(`Removed ${c.name}. Its past transactions are kept.`);
          break;
        }
        case "theme": {
          const k = THEMES[a.name] ? a.name : findTheme(a.name);
          if (!k) { out.push(`Themes: ${Object.values(THEMES).map((t) => t.label).join(", ")}.`); break; }
          await q(`UPDATE users SET theme=$1 WHERE id=$2`, [k, user.id]);
          themeChanged = k;
          out.push(`Switched to ${THEMES[k].label}.`);
          break;
        }
        case "add_transaction": {
          const c = a.category ? matchCategory(cats, a.category) : (a.amount > 0 ? cats.find((x) => x.kind === "income") : null);
          const today = new Date().toISOString().slice(0, 10);
          const r = await addTransaction(hh, {
            date: a.date || today, description: a.description, amount: a.amount,
            category_id: c ? c.id : undefined, source: a.cash ? "cash" : "manual",
          });
          out.push(`Added ${money(Math.abs(a.amount))} ${a.amount < 0 ? "for" : "from"} ${a.description}${c ? ` in ${c.name}` : " (uncategorized)"}${a.cash ? ", paid in cash" : ""}.${r?.needsReview ? " That month is closed, so it's waiting in Review." : ""}`);
          break;
        }
        case "add_goal":
          await q(`INSERT INTO goals (household_id, name, target) VALUES ($1,$2,$3)`, [hh, a.name, a.target]);
          out.push(`Added goal ${a.name} for ${money(a.target)}.`);
          break;
        case "add_bill":
          await q(`INSERT INTO bills (household_id, name, amount, due_day) VALUES ($1,$2,$3,$4)`, [hh, a.name, a.amount, Math.min(31, Math.max(1, a.due_day || 1))]);
          out.push(`Added bill ${a.name}, ${money(a.amount)} due on day ${a.due_day || 1}.`);
          break;
        case "ask_left": {
          const v = await monthView(hh, ym);
          if (a.category) {
            const c = matchCategory(v.categories, a.category);
            if (!c) { out.push(`I couldn't find "${a.category}".`); break; }
            out.push(`${c.name}: ${money(c.planned - c.actual)} left of ${money(c.planned)}.`);
          } else {
            out.push(`Left to spend this month: ${money(v.totals.leftToSpend)}. Left to budget: ${money(v.totals.leftToBudget)}.`);
          }
          break;
        }
        case "hide":
        case "show": {
          const f = findFeature(a.feature);
          if (!f) { out.push(`I'm not sure which part "${a.feature}" is.`); break; }
          const u = await one(`SELECT prefs FROM users WHERE id=$1`, [user.id]);
          const list = new Set((u?.prefs || {})[f.list] || []);
          a.type === "hide" ? list.add(f.key) : list.delete(f.key);
          await q(`UPDATE users SET prefs = prefs || $1::jsonb WHERE id=$2`, [JSON.stringify({ [f.list]: [...list] }), user.id]);
          out.push(`${a.type === "hide" ? "Hid" : "Showing"} ${f.label}. You can change this in Settings → Customize.`);
          prefsChanged = true;
          break;
        }
        case "rename_tab": {
          const k = findTab(a.tab);
          if (!k) { out.push(`I couldn't find a tab called "${a.tab}".`); break; }
          const u = await one(`SELECT prefs FROM users WHERE id=$1`, [user.id]);
          const labels = { ...((u?.prefs || {}).labels || {}), [k]: a.to.trim().slice(0, 14) };
          await q(`UPDATE users SET prefs = prefs || $1::jsonb WHERE id=$2`, [JSON.stringify({ labels }), user.id]);
          out.push(`Renamed the ${tabLabel({}, k)} tab to ${a.to.trim()}.`);
          prefsChanged = true;
          break;
        }
        case "month_start":
          out.push(`To start your month on the ${a.day}, go to Settings → Customize → "My month starts on". It moves this month's transactions, so I'd rather you confirm it there.`);
          break;
        case "reply":
          if (a.text) out.push(a.text);
          break;
        case "help":
          out.push(HELP);
          break;
        default:
          break;
      }
    } catch (e) {
      out.push(e.message);
    }
  }
  return { reply: out.join("\n"), themeChanged, prefsChanged };
}

// ---------- optional AI (user's own Anthropic key) ----------
export async function aiToActions(user, text, ym) {
  const row = await one(`SELECT ai_key FROM households WHERE id=$1`, [user.household_id]);
  if (!row?.ai_key) return null;
  const key = decrypt(row.ai_key);
  const v = await monthView(user.household_id, ym);
  const context = v.categories.map((c) => `${c.name} (${c.grp}, ${c.kind}) planned ${c.planned} spent ${c.actual}`).join("\n");
  const system = `You are the assistant inside the Penny & Plan budgeting app. Month: ${ym}. Today: ${new Date().toISOString().slice(0, 10)}.
Categories:\n${context}
Themes: ${Object.entries(THEMES).map(([k, t]) => `${k} (${t.label})`).join(", ")}.
Reply ONLY with JSON: {"actions":[...]} using these action shapes:
{"type":"move","amount":50,"from":"Dining Out","to":"Groceries"}
{"type":"set_planned","category":"Groceries","amount":600}
{"type":"add_category","name":"Kids","group":"Personal","kind":"expense","amount":100}
{"type":"rename_category","from":"Fun Money","to":"Spending"}
{"type":"delete_category","name":"Car Payment"}
{"type":"theme","name":"lavender"}
{"type":"add_transaction","amount":-24.5,"description":"Starbucks","category":"Dining Out","date":"YYYY-MM-DD","cash":false}  (negative = money spent)
{"type":"add_goal","name":"Vacation","target":3000}
{"type":"add_bill","name":"Netflix","amount":15,"due_day":5}
{"type":"reply","text":"answer to a question, short and friendly"}
Use "reply" to answer questions using the numbers above. Never invent categories that don't exist unless asked to add one.`;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: process.env.AI_MODEL || "claude-haiku-5-5", max_tokens: 800, system, messages: [{ role: "user", content: text }] }),
  });
  if (!res.ok) throw new Error(`AI error (${res.status}). Check the AI key in Settings.`);
  const data = await res.json();
  const raw = (data.content || []).map((b) => b.text || "").join("");
  const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  try { return JSON.parse(json).actions || []; } catch { return [{ type: "reply", text: raw.trim() }]; }
}

export async function handleChat(user, text, ym) {
  ym = ym || currentYm();
  let actions = parseCommand(text);
  let usedAi = false;
  if (!actions && user.has_ai) {
    actions = await aiToActions(user, text, ym);
    usedAi = true;
  }
  if (!actions) {
    return { reply: `I didn't catch that. ${HELP}`, themeChanged: null, usedAi };
  }
  const r = await runActions(user, actions, ym);
  return { ...r, usedAi };
}
