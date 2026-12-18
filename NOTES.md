# Notes (facts for the write-up; every number here was measured)

## Forecast spike (18/12/2026)
- Question: can an on-device tidal harmonic model (M2, S2, K1, O1, M4 fitted to log conductance by exponentially weighted least squares, half-life 3/7/14 days) forecast which future 15-min steps are fresh better than simple baselines?
- Data: first 10 USGS stations downloaded (2024, 15-min grid), stations where 10-90% of readings are under the limit; limits 700/1500/3000 uS/cm.
- 0-24 h ahead: "same as one tidal day ago" (24 h 50 min, 99 steps) persistence 0.964-0.988 accuracy; 7-day majority 0.893-0.970; harmonic alone 0.849-0.975 (always worse than persistence); harmonic + residual 0.927-0.986; persistence + harmonic delta = persistence within 0.001.
- 48-72 h ahead: persistence 0.920-0.976; persistence + harmonic delta 0.917-0.977 (gain at most 0.005).
- Decision: drop the harmonic model. The device forecasts with tidal-day persistence (a 25-hour ring buffer). Code kept in research/spikes/ for the record.

## Stations (18/12/2026)
- 181 active USGS tidal sites (stream-tidal or estuary) with 15-min specific conductance; 149 returned 2024 data; 40 qualify (>= 60 days, 10-90% of readings under 700 uS/cm). Seed 2612 split: 20 train, 20 held-out (data/split.json).
- A preliminary split (on a partial download, 39 stations) was run once with untuned defaults while debugging the harness; the final split differs because the station list grew.

## Watchdog tuning (train stations only, data/tuning-train.tsv)
- Saturation: salty stations exceed the 10,000 uS/cm transmitter range; a saturated reading is legitimately flat.
- Stuck-probe detector (frozen 4 h while the same 4 h one tidal day earlier moved): on train data 135-280 false alarms per 20 station-years even when restricted to fresh readings, catching 18% of injected frozen probes. Cause (looked at the raw data): a calm fresh river varies 10-20 uS/cm over 4 h, under one ADC count (14 uS/cm), so it is exactly as flat as a dead probe. Removed. A frozen probe fails the weekly 1413 uS/cm check instead: 393/400 injected on train.
- Dropout (previous >= 2x limit, new < limit and 6x lower): 5 false trips on train; 161/400 bucket injections caught within 48 h. Ratio 4 gave 13 trips for +3 detections; chosen 2/6 and frozen before running held-out.
