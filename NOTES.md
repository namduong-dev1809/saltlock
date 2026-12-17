# Notes (facts for the write-up; every number here was measured)

## Forecast spike (18/12/2026)
- Question: can an on-device tidal harmonic model (M2, S2, K1, O1, M4 fitted to log conductance by exponentially weighted least squares, half-life 3/7/14 days) forecast which future 15-min steps are fresh better than simple baselines?
- Data: first 10 USGS stations downloaded (2024, 15-min grid), stations where 10-90% of readings are under the limit; limits 700/1500/3000 uS/cm.
- 0-24 h ahead: "same as one tidal day ago" (24 h 50 min, 99 steps) persistence 0.964-0.988 accuracy; 7-day majority 0.893-0.970; harmonic alone 0.849-0.975 (always worse than persistence); harmonic + residual 0.927-0.986; persistence + harmonic delta = persistence within 0.001.
- 48-72 h ahead: persistence 0.920-0.976; persistence + harmonic delta 0.917-0.977 (gain at most 0.005).
- Decision: drop the harmonic model. The device forecasts with tidal-day persistence (a 25-hour ring buffer). Code kept in research/spikes/ for the record.
