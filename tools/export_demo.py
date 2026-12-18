"""Pick demo windows for the browser: gap-free 10-day stretches of held-out stations
with the most fresh/salty crossings, plus 2 days of lead-in so the forecast is warm.

Usage: python3 tools/export_demo.py data/split.json data/raw web/data/demo.json [N]
"""
import json, sys
from datetime import datetime, timezone
from pathlib import Path

LIMIT, DAYS, LEAD = 700.0, 10, 2

def grid(path):
    slots = {}
    for line in Path(path).read_text().splitlines():
        t, v = line.split("\t")
        e = int(datetime.fromisoformat(t).timestamp()) // 900
        a = slots.setdefault(e, [0.0, 0]); a[0] += float(v); a[1] += 1
    if not slots:
        return 0, []
    lo, hi = min(slots), max(slots)
    return lo * 900, [slots[e][0] / slots[e][1] if e in slots else None for e in range(lo, hi + 1)]

def best_window(vals, n):
    best = (-1, None)
    for start in range(0, len(vals) - n, 96):
        w = vals[start:start + n]
        if any(v is None for v in w):
            continue
        crossings = sum((a < LIMIT) != (b < LIMIT) for a, b in zip(w, w[1:]))
        fresh = sum(v < LIMIT for v in w) / n
        if 0.15 < fresh < 0.85 and crossings > best[0]:
            best = (crossings, start)
    return best

def pretty(name):
    """'COOPER RIVER ABOVE GOOSE CREEK, SC' -> 'Cooper River Above Goose Creek, SC'."""
    import re
    t = name.title() if name.isupper() else name
    return re.sub(r"\b(Sc|Ga|Fl|Ct|Ca|Tx|Pa|Nj|De|La|Md|Va|Nc|Ny|Ma|Me|Or|Wa|Usace|Aiw|Us)\b",
                  lambda m: m.group(0).upper(), t)

def main(split_path, raw, out, count="4"):
    split = json.loads(Path(split_path).read_text())
    n = (DAYS + LEAD) * 96
    cands = []
    for site in split["heldout"]:
        t0, vals = grid(Path(raw) / f"{site}.tsv")
        c, start = best_window(vals, n)
        if start is not None:
            cands.append((c, site, t0 + start * 900, [round(v) for v in vals[start:start + n]]))
    cands.sort(reverse=True)
    stations = []
    for c, site, t0, ec in cands[:int(count)]:
        day = datetime.fromtimestamp(t0, timezone.utc).strftime("%b %-d, %Y")
        stations.append({"site": site, "name": pretty(split["stations"][site]["name"]),
                         "label": f"{DAYS + LEAD} days from {day}", "t0": t0, "crossings": c, "ec": ec})
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    Path(out).write_text(json.dumps({"limitUs": LIMIT, "stations": stations}, separators=(",", ":")))
    for s in stations:
        print(s["site"], s["name"], s["label"], s["crossings"], "crossings")

if __name__ == "__main__":
    main(*sys.argv[1:5])
