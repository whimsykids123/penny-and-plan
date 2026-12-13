import https from "https";

// Teller requires a client certificate (mTLS) for development/production.
// Sandbox works without one.
function agent() {
  const cert = process.env.TELLER_CERT;
  const key = process.env.TELLER_KEY;
  if (!cert || !key) return undefined;
  const fix = (s) => s.replace(/\\n/g, "\n");
  return new https.Agent({ cert: fix(cert), key: fix(key) });
}

export function tellerGet(path, accessToken) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        host: "api.teller.io",
        path,
        method: "GET",
        agent: agent(),
        headers: { Authorization: "Basic " + Buffer.from(accessToken + ":").toString("base64") },
      },
      (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => {
          if (res.statusCode >= 400) return reject(new Error(`Bank error ${res.statusCode}: ${body.slice(0, 200)}`));
          try { resolve(JSON.parse(body)); } catch { reject(new Error("Bad response from bank")); }
        });
      }
    );
    req.on("error", reject);
    req.setTimeout(20000, () => req.destroy(new Error("Bank request timed out")));
    req.end();
  });
}
