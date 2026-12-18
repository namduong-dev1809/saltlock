"""Pick stations where a 700 uS/cm limit is actually crossed, then split them by seed.

Usage: python3 tools/select_stations.py data/sites-candidates.tsv data/raw data/split.json
A station qualifies if it has >= 60 days of 15-min readings in 2024 and 10-90% of them
are under the limit. Train stations tune the watchdog; held-out stations are reported.
"""
import json, random, sys
from pathlib import Path

LIMIT, SEED = 700.0, 2612

def slots(path):
    """Mean reading per 15-min slot (keyed by 'YYYY-MM-DDTHH:Q', time zone as served)."""
    acc = {}
    for line in Path(path).read_text().splitlines():
        t, v = line.split("\t")
        key = t[:14] + str(int(t[14:16]) // 15)
        a = acc.setdefault(key, [0.0, 0])
        a[0] += float(v); a[1] += 1
    return [s / n for s, n in acc.values()]

def main(sites_file, raw_dir, out):
    names = {l.split("\t")[1]: l.split("\t")[2] for l in Path(sites_file).read_text().splitlines()}
    rows = []
    for site, name in names.items():
        p = Path(raw_dir) / f"{site}.tsv"
        if not p.exists() or p.stat().st_size == 0:
            continue
        v = slots(p)
        fresh = sum(x < LIMIT for x in v) / len(v)
        rows.append({"site": site, "name": name, "slots": len(v), "freshFrac": round(fresh, 4)})
    ok = sorted([r for r in rows if r["slots"] >= 60 * 96 and 0.1 <= r["freshFrac"] <= 0.9],
                key=lambda r: r["site"])
    random.Random(SEED).shuffle(ok)
    half = len(ok) // 2
    split = {"limitUs": LIMIT, "seed": SEED, "downloaded": len(names), "withData": len(rows),
             "train": sorted(r["site"] for r in ok[:half]), "heldout": sorted(r["site"] for r in ok[half:]),
             "stations": {r["site"]: r for r in rows}}
    Path(out).write_text(json.dumps(split, indent=1))
    print(f"{len(names)} candidates, {len(rows)} with data, {len(ok)} qualify: "
          f"{half} train, {len(ok) - half} held-out")

if __name__ == "__main__":
    main(*sys.argv[1:4])
