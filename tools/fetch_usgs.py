"""Download one year of 15-min specific conductance (00095) for candidate USGS tidal sites.

Usage: python3 tools/fetch_usgs.py data/sites-candidates.tsv data/raw 2024
Writes data/raw/<site>.tsv with "iso_time<TAB>uS_cm" rows. Skips sites already downloaded.
"""
import json, sys, time, urllib.request
from pathlib import Path

URL = ("https://nwis.waterservices.usgs.gov/nwis/iv/?format=json&sites={site}"
       "&parameterCd=00095&startDT={y}-01-01&endDT={y}-12-31")

def fetch(site, year):
    req = urllib.request.Request(URL.format(site=site, y=year), headers={"User-Agent": "saltlock-research/0.1"})
    with urllib.request.urlopen(req, timeout=180) as r:
        d = json.load(r)
    rows = []
    for ts in d["value"]["timeSeries"]:
        for block in ts["values"]:
            # A site can have several sensors (method ids); keep the one with most points.
            vals = [(v["dateTime"], v["value"]) for v in block["value"]]
            if len(vals) > len(rows):
                rows = vals
    return [(t, v) for t, v in rows if v not in ("", None) and float(v) > -999]

def main(sites_file, out_dir, year):
    out = Path(out_dir); out.mkdir(parents=True, exist_ok=True)
    for line in Path(sites_file).read_text().splitlines():
        state, site, name = line.split("\t")
        dest = out / f"{site}.tsv"
        if dest.exists():
            continue
        for attempt in range(3):
            try:
                rows = fetch(site, year)
                break
            except Exception as e:  # network hiccups: retry, then record as empty
                print(site, "retry", attempt, e, file=sys.stderr); time.sleep(5)
        else:
            rows = []
        dest.write_text("".join(f"{t}\t{v}\n" for t, v in rows))
        print(site, len(rows), name, flush=True)
        time.sleep(1)

if __name__ == "__main__":
    main(*sys.argv[1:4])
