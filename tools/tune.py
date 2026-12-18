"""Grid-search watchdog thresholds on the TRAIN stations only.

Usage: python3 tools/tune.py data/split.json > data/tuning-train.tsv
Score per setting: false trips on clean train data, and sudden-fault detection.
"""
import itertools, json, subprocess, sys

split = json.load(open(sys.argv[1]))
files = [f"data/raw/{s}.tsv" for s in split["train"]]
print("dropFrom\tdropRatio\tfalseTrips\tkinds\tstuckDet\tbucketDet\tsaltyStuck\tsaltyBucket")
for frm, ratio in itertools.product([1.5, 2, 3], [3, 4, 6, 10]):
    out = subprocess.run(["sim/replay", str(split["limitUs"]), "--dropout-from", str(frm),
                          "--dropout-ratio", str(ratio), *files], capture_output=True, text=True, check=True).stdout
    st = json.loads(out)["stations"]
    trips = sum(len(s["falseTrips"]) for s in st)
    kinds = {}
    for s in st:
        for k, v in s["falseTripKinds"].items():
            kinds[k] = kinds.get(k, 0) + v
    f = lambda kind, key: sum(s["faults"][kind][key] for s in st)
    print(f"{frm}\t{ratio}\t{trips}\t{json.dumps(kinds)}\t{f('stuck','detected')}/{f('stuck','n')}\t"
          f"{f('bucket','detected')}/{f('bucket','n')}\t{f('stuck','saltyLWith')}\t{f('bucket','saltyLWith')}", flush=True)
