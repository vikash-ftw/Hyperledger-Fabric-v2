// Closed-loop load generator: keeps `concurrency` addProduct requests in flight until `total` are sent.
// Usage: node loadgen.mjs <total> <concurrency> <keyPrefix> <outJson>
import { writeFileSync } from "fs";
import { performance } from "perf_hooks";

const [total, concurrency, prefix, out] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4], process.argv[5]];
const URL = process.env.BENCH_URL ?? "http://127.0.0.1:8000/products/addProduct";

const samples = [];
let next = 0;

async function worker() {
  while (true) {
    const i = next++;
    if (i >= total) return;
    const body = JSON.stringify({
      productNumber: `${prefix}-${i}`,
      productManufacturer: "BenchCorp",
      productName: "bench-item",
      productOwnerName: "bench-owner",
    });
    const start = performance.now();
    let status = 0;
    try {
      const res = await fetch(URL, { method: "POST", headers: { "content-type": "application/json" }, body });
      status = res.status;
      await res.arrayBuffer();
    } catch {
      status = -1;
    }
    samples.push({ start, end: performance.now(), status });
  }
}

const t0 = performance.now();
await Promise.all(Array.from({ length: concurrency }, worker));
const t1 = performance.now();

const ok = samples.filter((s) => s.status === 200);
const durationS = (t1 - t0) / 1000;

// per-second commits start at the first commit so ramp-up doesn't force min=0
const firstCommit = ok.length ? Math.min(...ok.map((s) => s.end)) : t0;
const steadyS = (t1 - firstCommit) / 1000;
const buckets = new Array(Math.max(1, Math.ceil(steadyS))).fill(0);
for (const s of ok) buckets[Math.min(buckets.length - 1, Math.floor((s.end - firstCommit) / 1000))]++;
// the final second is partial, so it's excluded from per-second min/max
const fullSeconds = buckets.length > 1 ? buckets.slice(0, -1) : buckets;

const lat = ok.map((s) => s.end - s.start).sort((a, b) => a - b);
const pct = (p) => (lat.length ? lat[Math.min(lat.length - 1, Math.floor((p / 100) * lat.length))] : null);

const summary = {
  total,
  concurrency,
  success: ok.length,
  failed: samples.length - ok.length,
  failStatuses: [...new Set(samples.filter((s) => s.status !== 200).map((s) => s.status))],
  durationS: +durationS.toFixed(3),
  tps: +(ok.length / durationS).toFixed(2),
  rampUpS: +((firstCommit - t0) / 1000).toFixed(3),
  perSecond: buckets,
  perSecondMax: Math.max(...fullSeconds),
  perSecondMin: Math.min(...fullSeconds),
  latencyMs: {
    avg: lat.length ? +(lat.reduce((a, b) => a + b, 0) / lat.length).toFixed(1) : null,
    p50: pct(50) && +pct(50).toFixed(1),
    p95: pct(95) && +pct(95).toFixed(1),
    max: lat.length ? +lat[lat.length - 1].toFixed(1) : null,
  },
};
writeFileSync(out, JSON.stringify(summary));
console.log(`success=${summary.success}/${total} tps=${summary.tps} dur=${summary.durationS}s p50=${summary.latencyMs.p50}ms`);
