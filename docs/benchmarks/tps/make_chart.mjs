// Builds images/insert_tps_<stateDb>.svg from runs-<stateDb>.csv. Usage: node make_chart.mjs [--table]
import { readFileSync, writeFileSync } from "fs";

const SIZES = [10, 50, 100, 500];
const TIMEOUTS = ["250ms", "1s", "2s"];
const DBS = { couchdb: "CouchDB", leveldb: "LevelDB" };
const COLORS = ["#6fb1d6", "#f0b45a", "#8fc382"];
// GitHub dark palette: raised panel on the page background
const BG = "#161b22", INK = "#e6edf3", MUTED = "#9da7b3", GRID = "#262c34", LINE = "#30363d";

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
function load(db) {
  const [head, ...lines] = readFileSync(new URL(`./runs-${db}.csv`, import.meta.url), "utf8").trim().split(/\r?\n/);
  const cols = head.split(",");
  const runs = lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], isNaN(v) ? v : Number(v)])));
  const summary = [];
  for (const size of SIZES) {
    for (const timeout of TIMEOUTS) {
      const rs = runs.filter((r) => r.batchSize === size && r.batchTimeout === timeout);
      const warm = rs.filter((r) => r.round > 1);
      summary.push({
        size, timeout,
        avg: mean(rs.map((r) => r.tps)),
        avgWarm: mean(warm.map((r) => r.tps)),
        max: Math.max(...rs.map((r) => r.tps)),
        min: Math.min(...rs.map((r) => r.tps)),
        txPerBlock: mean(rs.map((r) => r.txPerBlock)),
        p50: mean(rs.map((r) => r.latP50Ms)),
        p95: mean(rs.map((r) => r.latP95Ms)),
        failed: rs.reduce((a, r) => a + r.failed, 0),
      });
    }
  }
  const best = summary.reduce((a, b) => (b.avg > a.avg ? b : a));
  return { db, summary, best };
}

const results = Object.keys(DBS).map(load);

if (process.argv.includes("--table")) {
  for (const { db, summary, best } of results) {
    console.log(`\n### ${DBS[db]}\n`);
    console.log("| Batch size | Timeout | Avg TPS | Avg TPS, rounds 2–3 | Max TPS | Min TPS | Tx / block | p50 (ms) | p95 (ms) | Failed |");
    console.log("|---|---|---:|---:|---:|---:|---:|---:|---:|---:|");
    for (const r of summary) {
      const tag = r === best ? " **(best avg)**" : r.size === 10 && r.timeout === "2s" ? " (original)" : "";
      console.log(`| ${r.size} | ${r.timeout}${tag} | ${r.avg.toFixed(1)} | ${r.avgWarm.toFixed(1)} | ${r.max.toFixed(1)} | ${r.min.toFixed(1)} | ${r.txPerBlock.toFixed(1)} | ${Math.round(r.p50)} | ${Math.round(r.p95)} | ${r.failed} |`);
    }
  }
  process.exit(0);
}

const W = 760, H = 420;
const m = { l: 56, r: 16, t: 134, b: 52 };
const niceStep = (x) => {
  const p = 10 ** Math.floor(Math.log10(x));
  return [1, 2, 5, 10].map((k) => k * p).find((s) => s >= x);
};
// one y-axis for every chart so bar heights compare across state DBs
const top = Math.max(...results.flatMap((d) => d.summary.map((r) => r.max))) * 1.12;
const step = niceStep(top / 5);
const yMax = Math.ceil(top / step) * step;
const y = (v) => H - m.b - (v / yMax) * (H - m.b - m.t);
const gw = (W - m.l - m.r) / SIZES.length;
const inner = gw * 0.8;
const slot = inner / TIMEOUTS.length;
const bw = slot * 0.84;
const n = (v) => v.toFixed(1);

for (const { db, summary, best } of results) {
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif">`);
  out.push(`<title id="t">Hyperledger Fabric insert TPS on ${DBS[db]} by batch size and batch timeout</title>`);
  out.push(`<desc id="d">Grouped bars of mean committed insert TPS over 3 runs for 12 batch size and timeout settings, with min to max whiskers. The best average is ${best.size} / ${best.timeout} at ${n(best.avg)} TPS.</desc>`);
  out.push(`<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="8" fill="${BG}" stroke="${LINE}"/>`);
  out.push(`<text x="${m.l}" y="30" font-size="17" font-weight="600" fill="${INK}">Insert TPS by batch size and batch timeout (${DBS[db]})</text>`);
  out.push(`<text x="${m.l}" y="52" font-size="12" fill="${MUTED}">Mean of 3 runs. Whisker = lowest to highest run.</text>`);
  out.push(`<text x="${m.l}" y="69" font-size="12" fill="${MUTED}">1,000 unique inserts via the REST API, 100 in flight. Fabric 2.2.15, 2 peers on ${DBS[db]}, one host.</text>`);

  TIMEOUTS.forEach((t, i) => {
    const x = m.l + i * 130;
    out.push(`<rect x="${x}" y="82" width="10" height="10" rx="2" fill="${COLORS[i]}"/>`);
    out.push(`<text x="${x + 16}" y="91" font-size="12" fill="${MUTED}">Timeout ${t}</text>`);
  });

  for (let v = 0; v <= yMax + 1e-9; v += step) {
    out.push(`<line x1="${m.l}" x2="${W - m.r}" y1="${n(y(v))}" y2="${n(y(v))}" stroke="${v === 0 ? LINE : GRID}"/>`);
    out.push(`<text x="${m.l - 8}" y="${n(y(v) + 4)}" font-size="12" fill="${MUTED}" text-anchor="end">${v}</text>`);
  }
  out.push(`<text x="${m.l}" y="${m.t - 14}" font-size="12" fill="${MUTED}">TPS (committed inserts per second)</text>`);
  SIZES.forEach((s, i) => {
    out.push(`<text x="${n(m.l + gw * i + gw / 2)}" y="${H - m.b + 20}" font-size="12" fill="${MUTED}" text-anchor="middle">${s}</text>`);
  });
  out.push(`<text x="${n((m.l + W - m.r) / 2)}" y="${H - 10}" font-size="12" fill="${MUTED}" text-anchor="middle">MaxMessageCount (batch size)</text>`);

  for (const r of summary) {
    const i = SIZES.indexOf(r.size), j = TIMEOUTS.indexOf(r.timeout);
    const x = m.l + gw * i + (gw - inner) / 2 + slot * j + (slot - bw) / 2;
    const cx = x + bw / 2, cap = bw * 0.25;
    const isDefault = r.size === 10 && r.timeout === "2s";
    const mark = isDefault || r === best;
    out.push(`<rect x="${n(x)}" y="${n(y(r.avg))}" width="${n(bw)}" height="${n(y(0) - y(r.avg))}" rx="2" fill="${COLORS[j]}"${mark ? ` stroke="${INK}" stroke-width="2"` : ""}/>`);
    out.push(`<path d="M${n(cx)} ${n(y(r.min))}V${n(y(r.max))}M${n(cx - cap)} ${n(y(r.max))}H${n(cx + cap)}M${n(cx - cap)} ${n(y(r.min))}H${n(cx + cap)}" stroke="${INK}" stroke-width="1.25" fill="none" opacity="0.9"/>`);
    out.push(`<text x="${n(cx)}" y="${n(y(r.max) - 5)}" font-size="11" fill="${INK}" text-anchor="middle">${Math.round(r.avg)}</text>`);
    if (mark) {
      out.push(`<text x="${n(cx)}" y="${n(y(r.max) - 18)}" font-size="11" font-weight="700" fill="${INK}" text-anchor="middle">${isDefault ? "default" : "best"}</text>`);
    }
  }
  out.push(`</svg>`);

  writeFileSync(new URL(`../../../images/insert_tps_${db}.svg`, import.meta.url), out.join("\n") + "\n");
  console.log(`wrote images/insert_tps_${db}.svg (best ${best.size} / ${best.timeout} at ${n(best.avg)} TPS)`);
}
