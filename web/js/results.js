// Renders data/results.json (written by tools/summarize.py from the native replay).
const fmt = (n, d = 0) => Number(n).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const pct = (a, b) => (b ? (100 * a) / b : 0);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderResults(r) {
  const h = r.heldout;
  const years = fmt(h.knownH / 8766, 1);
  document.getElementById('nStations').textContent = r.nTrain + r.nHeldout;
  document.getElementById('headline').innerHTML = [
    [`−${fmt(100 - pct(h.saltyL.saltlock, h.saltyL.floatSwitch), 1)}%`, `salty water pumped into the tank vs a float-switch pump: ${fmt(h.saltyL.saltlock)} L vs ${fmt(h.saltyL.floatSwitch)} L over ${years} station-years of 2024 on ${r.nHeldout} held-out rivers`],
    [`+${fmt(pct(h.usableH.saltlock - h.usableH.floatSwitch, h.usableH.floatSwitch))}%`, 'hours with usable water in the tank vs a float-switch pump'],
    [`${fmt(100 * h.forecast.acc, 1)}%`, `of the next 24 hours called fresh or salty correctly (a 7-day majority guess: ${fmt(100 * h.forecast.majorityAcc, 1)}%)`],
    [`${h.faultsCaught.detected}/${h.faultsCaught.n}`, 'sudden probe faults injected into real data that locked the pump'],
  ].map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join('');

  document.getElementById('resultsIntro').textContent =
    `The firmware's own C++ ran over every 15-minute reading of 2024 at ${r.nTrain + r.nHeldout} USGS tidal-river gauges where a ${r.limitUs} µS/cm limit is crossed (10–90% of readings fresh). ` +
    `Watchdog thresholds were tuned on ${r.nTrain} stations (seed ${r.seed}); every number below is from the other ${r.nHeldout}, which were not looked at while tuning. ` +
    `Tank ${r.tankL} L, pump ${r.pumpLph} L/h, household use ${r.demandLph} L/h.`;

  const rows = Object.entries(h.faults).map(([k, f]) => `<tr><td>${FAULT_LABEL[k] || k}</td><td>${f.detected}/${f.n}</td>
    <td>${f.detected ? fmt(f.meanLatencyH, 1) + ' h' : '–'}</td><td>${fmt(f.saltyLWith)} L</td><td>${fmt(f.saltyLWithout)} L</td></tr>`).join('');

  document.getElementById('resultsBody').innerHTML = `
  <h3>Clean year, held-out rivers (totals)</h3>
  <table class="results"><thead><tr><th></th><th>SaltLock</th><th>Float-switch pump</th></tr></thead><tbody>
    <tr><td>Salty water pumped into the tank</td><td>${fmt(h.saltyL.saltlock)} L</td><td>${fmt(h.saltyL.floatSwitch)} L</td></tr>
    <tr><td>Hours the tank held usable water</td><td>${fmt(h.usableH.saltlock)}</td><td>${fmt(h.usableH.floatSwitch)}</td></tr>
    <tr><td>Hours the tank held salty water</td><td>${fmt(h.overLimitH.saltlock)}</td><td>${fmt(h.overLimitH.floatSwitch)}</td></tr>
    <tr><td>Hours the tank was empty</td><td>${fmt(h.emptyH.saltlock)}</td><td>${fmt(h.emptyH.floatSwitch)}</td></tr>
  </tbody></table>
  <p class="note">The pump runs 15 minutes on each reading, so SaltLock's salty liters are the water drawn while the tide turned salty between two readings (the river is scored linearly between them). ${years} station-years in total: some gauges have gaps or end before December. SaltLock cannot make fresh water. In long salty spells (the 2024 autumn drought pushed salt up the Delaware for weeks) it leaves the tank empty instead of filling it with salt, and the amber light warns first: ${h.ration.warnedOnsets} of ${h.ration.emptyOnsets} times the tank ran dry it had said "ration" at least an hour earlier (mean ${fmt(h.ration.meanLeadH, 1)} h).</p>

  <h3>Probe faults injected into real held-out data (20 random moments per station and fault)</h3>
  <table class="results"><thead><tr><th>Fault</th><th>Pump locked</th><th>Mean time to lock</th><th>Salty water pumped, with watchdog</th><th>…with the limit check alone</th></tr></thead><tbody>${rows}</tbody></table>
  <p class="note">"Locked" counts faults caught within 48 h. Frozen and fouled probes run for 14 days and can only be caught by the weekly check, which falls inside that window by design. A probe dropped in tap water is caught at once if the river was clearly salty at that moment (over twice the limit), and not otherwise: then it reads like a fresh river and SaltLock keeps pumping, salty or not, until someone notices. This is the main gap of the watchdog. False alarms on clean held-out data: ${h.falseTrips} in ${fmt(h.stationMonths, 0)} station-months.</p>

  <h3>Per station (held-out)</h3>
  <table class="results"><thead><tr><th>Station</th><th>Fresh</th><th>Forecast</th><th>Salty L: SaltLock / float</th><th>Usable h: SaltLock / float</th></tr></thead><tbody>
  ${r.perStation.map((s) => `<tr><td>${esc(s.name)} (${esc(s.site)})</td><td>${fmt(100 * s.freshFrac)}%</td><td>${fmt(100 * s.forecastAcc, 1)}%</td>
    <td>${fmt(s.saltyS)} / ${fmt(s.saltyF)}</td><td>${fmt(s.usableS)} / ${fmt(s.usableF)}</td></tr>`).join('')}
  </tbody></table>`;
}

const FAULT_LABEL = {
  open: 'Cable cut', air: 'Probe lifted into air', bucket: 'Probe in a bucket of tap water',
  stuck: 'Reading frozen', drift: 'Fouling: reads 50% low after 14 days',
};
