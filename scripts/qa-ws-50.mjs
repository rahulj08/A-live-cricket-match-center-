const WS_BASE = process.env.WS_URL || "ws://localhost:4000/ws";
const CLIENT_COUNT = 50;

const sockets = [];
const receivedByClient = Array.from({ length: CLIENT_COUNT }, () => []);
const latenciesMs = [];

await Promise.all(
  Array.from({ length: CLIENT_COUNT }, (_, idx) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_BASE}?matchId=demo&since=0`);
    const timer = setTimeout(() => reject(new Error(`Client ${idx} timeout`)), 8000);
    ws.onopen = () => {
      clearTimeout(timer);
      sockets.push(ws);
      resolve();
    };
    ws.onmessage = (event) => {
      const now = Date.now();
      try {
        const msg = JSON.parse(String(event.data));
        if (msg.type === "ball" || typeof msg.seq === "number") {
          receivedByClient[idx].push(msg.seq);
          if (msg.emittedAt) latenciesMs.push(now - msg.emittedAt);
        }
      } catch {}
    };
    ws.onerror = reject;
  }))
);

// Wait for 1-2 simulator/admin ticks
await new Promise((r) => setTimeout(r, 7000));

// Check duplicates & gaps per client
let dupes = 0;
let gaps = 0;
for (const seqs of receivedByClient) {
  const seen = new Set();
  for (const s of seqs) {
    if (seen.has(s)) dupes++;
    seen.add(s);
  }
  const sorted = [...seen].sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] - sorted[i - 1] !== 1) gaps++;
  }
}

// Reconnect test from last seen seq
const sampleSeq = Math.max(0, ...(receivedByClient[0] || [0]));
const replayed = [];
await new Promise((resolve) => {
  const ws = new WebSocket(`${WS_BASE}?matchId=demo&since=${sampleSeq}`);
  ws.onmessage = (e) => {
    try {
      const m = JSON.parse(String(e.data));
      if (typeof m.seq === "number") replayed.push(m.seq);
    } catch {}
  };
  setTimeout(() => { ws.close(); resolve(); }, 2500);
});

sockets.forEach((s) => s.close());

const p95 = latenciesMs.length
  ? latenciesMs.sort((a, b) => a - b)[Math.floor(latenciesMs.length * 0.95)]
  : null;

console.log({
  connectedClients: sockets.length,
  dupes,
  gaps,
  p95LatencyMs: p95,
  replayAfterSeq: sampleSeq,
  replayedSeqs: replayed,
});