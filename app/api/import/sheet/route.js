import { requireUser, handle, HttpError } from "@/lib/auth";
export const dynamic = "force-dynamic";

// Read a Google Sheet that's shared "Anyone with the link" (as CSV)
export const POST = handle(async (req) => {
  await requireUser();
  const { url } = await req.json();
  const m = String(url || "").match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/);
  if (!m) throw new HttpError(400, "Paste a Google Sheets link (docs.google.com/spreadsheets/…)");
  const gid = (String(url).match(/[#&?]gid=(\d+)/) || [])[1];
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ""}`, { redirect: "follow" });
  const text = await res.text();
  if (!res.ok || /<html/i.test(text.slice(0, 200))) throw new HttpError(400, "We couldn't open that sheet. In Google Sheets tap Share → General access → \"Anyone with the link\", then try again.");
  return { text: text.slice(0, 3000000) };
});
