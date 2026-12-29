"""Flattens results-<stateDb>.jsonl (written by run.sh) into CSV. Usage: python3 to_csv.py results-couchdb.jsonl runs-couchdb.csv"""
import csv, json, sys

src, dst = sys.argv[1], sys.argv[2]
cols = ["runId", "round", "batchSize", "batchTimeout", "total", "concurrency", "success", "failed", "durationS", "tps",
        "rampUpS", "perSecMax", "perSecMin", "blocks", "txPerBlock", "latAvgMs", "latP50Ms", "latP95Ms", "latMaxMs"]
rows = []
for line in open(src):
    r = json.loads(line)
    lat = r["latencyMs"]
    rows.append({
        "runId": f"R{r['round']} {r['batchSize']} / {r['batchTimeout']}",
        "round": r["round"], "batchSize": r["batchSize"], "batchTimeout": r["batchTimeout"],
        "total": r["total"], "concurrency": r["concurrency"], "success": r["success"], "failed": r["failed"],
        "durationS": r["durationS"], "tps": r["tps"], "rampUpS": r["rampUpS"],
        "perSecMax": r["perSecondMax"], "perSecMin": r["perSecondMin"],
        "blocks": r["blocks"], "txPerBlock": r["txPerBlock"],
        "latAvgMs": lat["avg"], "latP50Ms": lat["p50"], "latP95Ms": lat["p95"], "latMaxMs": lat["max"],
    })
with open(dst, "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=cols)
    w.writeheader()
    w.writerows(rows)
print(f"{len(rows)} rows -> {dst}")
