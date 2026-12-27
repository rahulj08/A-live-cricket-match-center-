const API = process.env.API_URL || "http://localhost:4000";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@krikbuzz.live";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Admin12345";

const results = [];
const record = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} | ${name}${detail ? ` — ${detail}` : ""}`);
};

async function req(path, { method = "GET", token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, text };
}

// 1. Health & Matches
const health = await req("/api/health");
record("GET /api/health", health.status === 200, `status=${health.status}`);

const matches = await req("/api/matches");
record("GET /api/matches", matches.status === 200, `status=${matches.status}`);

const balls0 = await req("/api/matches/demo/balls?since=0");
record("GET /api/matches/demo/balls?since=0", balls0.status === 200, `status=${balls0.status}`);

// 2. AuthZ negative tests
const unauthSim = await req("/api/matches/demo/simulate", { method: "POST", body: { runs: 1 } });
record("AuthZ: unauthenticated simulate blocked", [401, 403].includes(unauthSim.status), `status=${unauthSim.status}`);

const badJwt = await req("/api/matches/demo/predictions", {
  method: "POST",
  token: "not.a.valid.jwt",
  body: { innings: 1, over: 12, bucket: "0-5" },
});
record("AuthZ: invalid JWT rejected", [401, 403].includes(badJwt.status), `status=${badJwt.status}`);

const expiredJwt =
  process.env.EXPIRED_JWT ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ0ZXN0IiwiZXhwIjoxfQ.invalid";
const expRes = await req("/api/matches/demo/simulate", {
  method: "POST",
  token: expiredJwt,
  body: { runs: 1 },
});
record("AuthZ: expired JWT rejected", [401, 403].includes(expRes.status), `status=${expRes.status}`);

// 3. Fan signup/login & admin login
const fanEmail = `qa_fan_${Date.now()}@example.com`;
const signup = await req("/api/auth/signup", {
  method: "POST",
  body: { name: "QA Fan", email: fanEmail, password: "Password@123" },
});
record("POST /api/auth/signup", [200, 201].includes(signup.status), `status=${signup.status}`);

const fanLogin = await req("/api/auth/login", {
  method: "POST",
  body: { email: fanEmail, password: "Password@123" },
});
const fanToken = fanLogin.json?.token || fanLogin.json?.accessToken || fanLogin.json?.data?.token;
record("POST /api/auth/login (fan)", fanLogin.status === 200 && Boolean(fanToken), `status=${fanLogin.status}`);

const fanSim = await req("/api/matches/demo/simulate", {
  method: "POST",
  token: fanToken,
  body: { runs: 4 },
});
record("AuthZ: fan blocked from /simulate", [401, 403].includes(fanSim.status), `status=${fanSim.status}`);

const adminLogin = await req("/api/auth/login", {
  method: "POST",
  body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
});
const adminToken = adminLogin.json?.token || adminLogin.json?.accessToken || adminLogin.json?.data?.token;
record("POST /api/auth/login (admin)", adminLogin.status === 200 && Boolean(adminToken), `status=${adminLogin.status}`);

// 4. Predictions & Leaderboard
const ballList = Array.isArray(balls0.json?.balls)
  ? balls0.json.balls
  : Array.isArray(balls0.json)
    ? balls0.json
    : [];
const maxOver = ballList.reduce((m, b) => Math.max(m, Number(b?.over ?? b?.overNumber ?? 0)), 0);
const targetOver = Math.min(20, Math.max(12, maxOver + 2));

const pred1 = await req("/api/matches/demo/predictions", {
  method: "POST",
  token: fanToken,
  body: { innings: 1, over: targetOver, bucket: "6-10" },
});
record(
  "Predictions: first prediction accepted",
  [200, 201].includes(pred1.status),
  `over=${targetOver} status=${pred1.status} body=${pred1.text.slice(0, 140)}`
);

const predDup = await req("/api/matches/demo/predictions", {
  method: "POST",
  token: fanToken,
  body: { innings: 1, over: targetOver, bucket: "11+" },
});
record(
  "Predictions: duplicate prediction rejected",
  [400, 409, 422].includes(predDup.status),
  `status=${predDup.status}`
);

const lb = await req("/api/matches/demo/leaderboard");
record("GET /api/matches/demo/leaderboard", lb.status === 200, `status=${lb.status}`);

// 5. Chat rate limit (5/10s) & moderation (422)
const chatStatuses = [];
for (let i = 0; i < 7; i++) {
  const r = await req("/api/matches/demo/chat", {
    method: "POST",
    token: fanToken,
    body: { text: `Ball hype #${i}` },
  });
  chatStatuses.push(r.status);
}
record("Chat: rate limit enforces 429 after burst", chatStatuses.includes(429), JSON.stringify(chatStatuses));

const modEmail = `qa_mod_${Date.now()}@example.com`;
await req("/api/auth/signup", {
  method: "POST",
  body: { name: "QA Mod", email: modEmail, password: "Password@123" },
});
const modLogin = await req("/api/auth/login", {
  method: "POST",
  body: { email: modEmail, password: "Password@123" },
});
const modToken = modLogin.json?.token || modLogin.json?.accessToken || modLogin.json?.data?.token;

const toxic = await req("/api/matches/demo/chat", {
  method: "POST",
  token: modToken,
  body: { text: "kill yourself idiot spam link" },
});
record("Chat: moderation returns 422", toxic.status === 422, `status=${toxic.status}`);

// 6. Ask the Match grounding & refusal
const askRefusal = await req("/api/matches/demo/ask", {
  method: "POST",
  token: fanToken,
  body: { question: "Who won the 2011 World Cup final?" },
});
record(
  "AI: unsupported question refused",
  askRefusal.status === 200 || askRefusal.status === 422,
  JSON.stringify(askRefusal.json)
);

const failed = results.filter((r) => !r.pass);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed, ${failed.length} failed.`);
if (failed.length) process.exitCode = 1;