"""Aggregate replay output for the held-out stations into web/data/results.json.

Usage: python3 tools/summarize.py data/split.json data/replay-heldout.json data/replay-train.json web/data/results.json
"""
import json, sys
from pathlib import Path

SUDDEN = ("open", "air", "bucket")

def pretty(name):
    """'COOPER RIVER ABOVE GOOSE CREEK, SC' -> 'Cooper River Above Goose Creek, SC'."""
    import re
    t = name.title() if name.isupper() else name
    return re.sub(r"\b(Sc|Ga|Fl|Ct|Ca|Tx|Pa|Nj|De|La|Md|Va|Nc|Ny|Ma|Me|Or|Wa|Usace|Aiw|Us)\b",
                  lambda m: m.group(0).upper(), t)

def main(split_path, heldout_path, train_path, out):
    split = json.loads(Path(split_path).read_text())
    rep = json.loads(Path(heldout_path).read_text())
    train = json.loads(Path(train_path).read_text())
    # The published numbers must come from the thresholds the shipped firmware uses.
    hdr = Path("firmware/src/saltlock.h").read_text()
    for r in (rep, train):
        assert f"dropoutRatio = {r['dropoutRatio']:g};" in hdr, "replay ran with non-default dropoutRatio"
        assert f"dropoutFromLimits = {r['dropoutFromLimits']:g};" in hdr, "replay ran with non-default dropoutFromLimits"
    st = rep["stations"]
    def tot(ctrl, key):
        return sum(s[ctrl][key] for s in st)
    fc_n = sum(s["forecast"]["n"] for s in st)
    faults = {}
    for k in ("open", "air", "bucket", "stuck", "drift"):
        f = [s["faults"][k] for s in st]
        det = sum(x["detected"] for x in f)
        faults[k] = {
            "n": sum(x["n"] for x in f), "detected": det,
            "meanLatencyH": sum(x["meanLatencyH"] * x["detected"] for x in f) / det if det else 0,
            "saltyLWith": sum(x["saltyLWith"] for x in f), "saltyLWithout": sum(x["saltyLWithout"] for x in f),
            "saltyLNoFault": sum(x["saltyLNoFault"] for x in f),
        }
    ration = {k: sum(s["ration"][k] for s in st) for k in ("episodes", "followedByEmpty", "emptyOnsets", "warnedOnsets")}
    warned = ration["warnedOnsets"]
    ration["meanLeadH"] = sum(s["ration"]["meanLeadH"] * s["ration"]["warnedOnsets"] for s in st) / warned if warned else 0
    known_h = tot("saltlock", "knownH")
    res = {
        "limitUs": rep["limitUs"], "tankL": rep["tankL"], "pumpLph": rep["pumpLph"], "demandLph": rep["demandLph"],
        "seed": split["seed"], "nTrain": len(train["stations"]), "nHeldout": len(st),
        "watchdog": {k: rep[k] for k in ("dropoutRatio", "dropoutFromLimits")},
        "heldout": {
            "saltyL": {c: tot(c, "saltyL") for c in ("saltlock", "floatSwitch")},
            "usableH": {c: tot(c, "usableH") for c in ("saltlock", "floatSwitch")},
            "overLimitH": {c: tot(c, "tankOverLimitH") for c in ("saltlock", "floatSwitch")},
            "emptyH": {c: tot(c, "emptyH") for c in ("saltlock", "floatSwitch")},
            "knownH": known_h,
            "stationMonths": known_h / (24 * 30.44),
            "forecast": {"n": fc_n,
                         "acc": sum(s["forecast"]["acc"] * s["forecast"]["n"] for s in st) / fc_n,
                         "majorityAcc": sum(s["forecast"]["majorityAcc"] * s["forecast"]["n"] for s in st) / fc_n},
            "falseTrips": sum(len(s["falseTrips"]) for s in st),
            "faults": faults,
            "faultsCaught": {"n": sum(faults[k]["n"] for k in SUDDEN), "detected": sum(faults[k]["detected"] for k in SUDDEN)},
            "ration": ration,
        },
        "trainFalseTrips": sum(len(s["falseTrips"]) for s in train["stations"]),
        "perStation": [{
            "site": s["site"], "name": pretty(split["stations"][s["site"]]["name"]), "freshFrac": s["freshFrac"],
            "forecastAcc": s["forecast"]["acc"], "saltyS": s["saltlock"]["saltyL"], "saltyF": s["floatSwitch"]["saltyL"],
            "usableS": s["saltlock"]["usableH"], "usableF": s["floatSwitch"]["usableH"],
            "falseTrips": len(s["falseTrips"]),
        } for s in sorted(st, key=lambda s: s["site"])],
    }
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    Path(out).write_text(json.dumps(res, indent=1))
    h = res["heldout"]
    print(json.dumps({k: h[k] for k in ("saltyL", "usableH", "emptyH", "forecast", "falseTrips", "faultsCaught", "ration")}, indent=1))

if __name__ == "__main__":
    main(*sys.argv[1:5])
