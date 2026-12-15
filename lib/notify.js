// Sends the owner a phone alert (free, through the ntfy app) — AT&T no longer turns emails into texts.
// The topic lives in the NTFY_TOPIC setting on Vercel. Subscribe to it in the ntfy app. Anyone with it can read the alerts.
export const NTFY_TOPIC = process.env.NTFY_TOPIC || ""; // set privately in Vercel (the code is public)
export async function alertOwner(title, message) {
  if (!NTFY_TOPIC) return false;
  try {
    await fetch(`https://ntfy.sh/${NTFY_TOPIC}`, { method: "POST", body: String(message).slice(0, 3500), headers: { Title: String(title).replace(/[^\x20-\x7E]/g, "").slice(0, 200), Tags: "speech_balloon" } });
    return true;
  } catch { return false; }
}
