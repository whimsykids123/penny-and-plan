import { one } from "@/lib/db";
import { requireUser, handle, HttpError, decrypt } from "@/lib/auth";
import { categories } from "@/lib/budget";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Uses the household's own AI key (optional feature) to understand a clarification about statement lines
export const POST = handle(async (req) => {
  const user = await requireUser();
  const { text, rows } = await req.json();
  const row = await one(`SELECT ai_key FROM households WHERE id=$1`, [user.household_id]);
  if (!row?.ai_key) throw new HttpError(400, "Add an AI key in Settings to use free-form clarifying.");
  const cats = (await categories(user.household_id)).map((c) => c.name).join(", ");
  const system = `You help someone review lines read from a bank statement before saving them to their budget.
Categories: ${cats}.
Lines (i = index): ${JSON.stringify(rows).slice(0, 12000)}
Reply ONLY with JSON: {"reply":"short friendly confirmation","actions":[...]}
Actions: {"type":"category","rows":[i,...],"category":"<one of the categories>"} | {"type":"skip","rows":[i]} | {"type":"note","rows":[i],"note":"..."} | {"type":"income","rows":[i]} | {"type":"rename","rows":[i],"name":"..."} | {"type":"split","row":i,"parts":[{"amount":40,"category":"Groceries"},{"amount":25,"category":"Clothing"}]}
If the message is only extra information about a line, add it as a note. If you can't tell which line, ask in "reply" with no actions.`;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": decrypt(row.ai_key), "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: process.env.AI_MODEL || "claude-haiku-5-5", max_tokens: 700, system, messages: [{ role: "user", content: String(text).slice(0, 1000) }] }),
  });
  if (!res.ok) throw new HttpError(400, `AI error (${res.status}). Check the AI key in Settings.`);
  const data = await res.json();
  const raw = (data.content || []).map((b) => b.text || "").join("");
  try { return JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); }
  catch { return { reply: raw.trim(), actions: [] }; }
});
