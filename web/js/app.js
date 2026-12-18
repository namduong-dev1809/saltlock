import { Uno } from './uno.js';
import { Probe, Tank, FAULTS, LIMIT_US, STEP_H, parseStatus } from './river.js';
import { drawChart } from './chart.js';
import { renderResults } from './results.js';

const $ = (id) => document.getElementById(id);
const LAG = 99;                // one tidal day in steps
const fmt = (n) => Math.round(n).toLocaleString('en-US');

let hex, stations, sim, speed = 1;

function floatSwitch(on, frac) { return on ? frac < 0.98 : frac < 0.9; }

function newSim(st) {
  const uno = new Uno(hex);
  const s = {
    st, uno, probe: new Probe(), tankS: new Tank(), tankF: new Tank(), floatOn: false,
    seen: [], pump: [], status: null, lines: [],
    tot: { saltS: 0, saltF: 0, useS: 0, useF: 0, emptyS: 0, emptyF: 0 },
    hold: null, // { pin, untilMs, cal }
  };
  uno.setAnalog(0, s.probe.volts(st.ec[0]));
  uno.setAnalog(1, s.tankS.frac * 5);
  uno.onLine = (line) => onLine(s, line);
  return s;
}

// Put the probe back in the river (the sample the firmware reads next is index `status.step`).
function probeToRiver(s) {
  const i = Math.min(s.status ? s.status.step : 0, s.st.ec.length - 1);
  s.uno.setAnalog(0, s.probe.volts(s.st.ec[i]));
}

function onLine(s, line) {
  s.lines.push(line);
  if (s.lines.length > 200) s.lines.shift();
  // The firmware has read the standard: back to the river before the next sample can see 1413.
  if (line.startsWith('cal') && s.hold?.cal) { s.hold.cal = false; probeToRiver(s); }
  const status = parseStatus(line);
  if (!status) return;
  const i = status.step - 1;          // index of the river sample the firmware just read
  if (i >= s.st.ec.length) return;
  const river = s.st.ec[i], nextRiver = s.st.ec[Math.min(i + 1, s.st.ec.length - 1)];
  s.status = status;
  s.seen[i] = status.ec;
  s.pump[i] = status.pump;
  const a = s.tankS.step(status.pump, river, nextRiver);
  s.floatOn = floatSwitch(s.floatOn, s.tankF.frac);
  const b = s.tankF.step(s.floatOn, river, nextRiver);
  const t = s.tot;
  t.saltS += a.saltyL; t.saltF += b.saltyL;
  if (!s.tankS.empty) { if (s.tankS.ec < LIMIT_US) t.useS += STEP_H; } else t.emptyS += STEP_H;
  if (!s.tankF.empty) { if (s.tankF.ec < LIMIT_US) t.useF += STEP_H; } else t.emptyF += STEP_H;
  // Feed the next sample.
  const next = Math.min(i + 1, s.st.ec.length - 1);
  if (!s.hold?.cal) s.uno.setAnalog(0, s.probe.volts(s.st.ec[next]));
  s.uno.setAnalog(1, s.tankS.frac * 5);
  if (i + 1 >= s.st.ec.length) setSpeed(0);
}

function press(pin, cal = false) {
  if (!sim) return;
  const nowMs = sim.uno.cpu.cycles / 16e3;
  if (cal) sim.uno.setAnalog(0, sim.probe.calVolts());
  sim.uno.press(pin, true);
  sim.hold = { pin, untilMs: nowMs + 15, cal };
  if (speed === 0) tick(); // run the press even while paused
}

function tick() {
  if (!sim) return;
  // Play: about real time (one river day in ~4 s). Fast: as much as fits in the frame.
  const target = speed === 0 ? (sim.hold ? 20 : 0) : speed === 1 ? 16 : 1000;
  const t0 = performance.now();
  for (let done = 0; done < target && performance.now() - t0 < 13; done += 2) sim.uno.run(2);
  if (sim.hold && sim.uno.cpu.cycles / 16e3 >= sim.hold.untilMs) {
    sim.uno.press(sim.hold.pin, false);
    if (sim.hold.cal) probeToRiver(sim);
    sim.hold = null;
  }
  render();
}

function loop() { tick(); requestAnimationFrame(loop); }

function hoursText(steps) {
  const h = Math.floor(steps / 4), m = (steps % 4) * 15;
  return h ? `${h} h ${m ? m + ' min' : ''}`.trim() : `${m} min`;
}

function sayText(st) {
  if (!st) return ['Booting the Uno…', ''];
  if (st.fault !== 'OK') {
    const why = {
      'LOOP OPEN': 'the 4–20 mA loop reads under 3.6 mA (cable cut or probe unplugged)',
      'LOOP HIGH': 'the loop reads over 21 mA (short circuit)',
      'PROBE DRY': 'the probe reads less than any real river water: it is in the air',
      'PROBE DROPOUT': 'salty water turned "fresh" in 15 minutes: the probe is probably out of the river',
      'CAL FAILED': 'the probe misread the 1413 µS/cm standard by more than 10%: clean or replace it',
      'CAL OVERDUE': 'the weekly probe check was skipped, and slow fouling is invisible without it',
    }[st.fault] || st.fault;
    const fix = st.fault.startsWith('CAL') ? 'Do the weekly check.' : st.fault.startsWith('LOOP') || st.fault === 'PROBE DRY' ? 'It clears once the signal is back.' : 'Fix the probe, then press RESET.';
    return [`Pump locked: ${why}. ${fix}`, 'fault'];
  }
  const ec = `${fmt(st.ec)} µS/cm`;
  const cal = st.cal ? ' Weekly probe check is due.' : '';
  if (st.pump) return [`Pumping: the river is at ${ec}, under the ${LIMIT_US} limit.${cal}`, 'fresh'];
  if (st.next === 0) return [`River fresh (${ec}), tank full: pump resting.${cal}`, 'fresh'];
  if (st.ec < LIMIT_US) return [`River at ${ec}: under the ${LIMIT_US} limit but not by much. The pump starts only below ${LIMIT_US * 0.9}, so it does not chatter on and off.${cal}`, 'salt'];
  const when = st.next > 0 ? `Fresh water expected in ${hoursText(st.next)}, if today repeats yesterday's tide.` : st.next === -1 && st.fresh24 === 0 ? 'No fresh water expected in the next 24 hours.' : 'Still learning the tide (needs one day).';
  const ration = st.ration ? ' The tank will not last that long: ration water.' : '';
  return [`Waiting: the river is salty (${ec}). ${when}${ration}${cal}`, 'salt'];
}

function render() {
  const s = sim, st = s.status, u = s.uno;
  const [text, cls] = sayText(st);
  const say = $('say');
  if (say.textContent !== text) { say.textContent = text; say.className = 'say ' + cls; }
  const i = st ? st.step - 1 : 0;
  const t = new Date((s.st.t0 + i * 900) * 1000);
  $('clock').textContent = `${t.toISOString().slice(0, 16).replace('T', ' ')} UTC · step ${i + 1} of ${s.st.ec.length}`;
  $('ledFresh').style.fill = u.pin(5) ? '#2ecc71' : '#444';
  $('ledRation').style.fill = u.pin(6) ? '#f5b041' : '#444';
  $('ledFault').style.fill = u.pin(4) ? '#e74c3c' : '#444';
  const pumping = u.pin(7);
  $('relayText').textContent = pumping ? 'relay ON' : 'relay off';
  $('pumpBody').style.fill = pumping ? '#58d68d' : '#ddd';
  $('pipe').style.stroke = pumping ? '#2e86c1' : '#666';
  $('ecText').textContent = st && st.ec >= 0 ? `probe: ${fmt(st.ec)} µS/cm` : 'probe: no signal';
  const river = s.st.ec[i];
  $('river').style.fill = river >= LIMIT_US ? '#c8b68e' : '#9cc9e8';
  const h = 196 * s.tankS.frac;
  const w = $('water');
  w.setAttribute('y', 258 - h); w.setAttribute('height', h);
  w.style.fill = s.tankS.ec >= LIMIT_US ? '#b08d57' : '#7fb8de';
  $('tankText').textContent = `${fmt(s.tankS.liters)} L · ${fmt(s.tankS.ec)} µS/cm`;
  $('tankCaption').textContent = `River now: ${fmt(river)} µS/cm (${river >= LIMIT_US ? 'salty' : 'fresh'}). Tank: ${fmt(s.tankS.liters)} of 1000 L.`;
  const T = s.tot;
  $('cSaltS').textContent = `${fmt(T.saltS)} L`; $('cSaltF').textContent = `${fmt(T.saltF)} L`;
  $('cUseS').textContent = fmt(T.useS); $('cUseF').textContent = fmt(T.useF);
  $('cEmptyS').textContent = fmt(T.emptyS); $('cEmptyF').textContent = fmt(T.emptyF);
  for (const b of document.querySelectorAll('#faults button')) b.classList.toggle('on', b.dataset.fault === s.probe.fault && b.dataset.fault !== 'none');
  drawChart($('chart'), { river: s.st.ec, seen: s.seen, pump: s.pump, now: i, lag: LAG, limit: LIMIT_US });
  const pre = $('serial');
  if (pre.closest('details').open) pre.textContent = s.lines.slice(-60).join('\n');
}

function setSpeed(v) {
  speed = v;
  for (const b of document.querySelectorAll('.speed button')) b.classList.toggle('on', +b.dataset.speed === v);
}

function start(idx) {
  sim = newSim(stations[idx]);
  setSpeed(1);
}

async function main() {
  const [h, demo, results] = await Promise.all([
    fetch('firmware.hex').then((r) => r.text()),
    fetch('data/demo.json').then((r) => r.json()),
    fetch('data/results.json').then((r) => r.json()).catch(() => null),
  ]);
  hex = h;
  stations = demo.stations;
  const sel = $('station');
  stations.forEach((st, i) => sel.add(new Option(`${st.name} · ${st.label}`, i)));
  sel.onchange = () => start(+sel.value);
  for (const [k, f] of Object.entries(FAULTS)) {
    const b = document.createElement('button');
    b.textContent = f.label;
    b.dataset.fault = k;
    b.onclick = () => sim && sim.probe.set(k);
    $('faults').append(b);
  }
  for (const b of document.querySelectorAll('.speed button')) b.onclick = () => setSpeed(+b.dataset.speed);
  $('btnReset').onclick = () => press(2);
  $('btnCal').onclick = () => press(8, true);
  // Phones: a narrower canvas keeps the axis labels readable once it is scaled to the screen.
  if (innerWidth < 700) { $('chart').width = 560; $('chart').height = 300; }
  if (results) renderResults(results);
  const q = new URLSearchParams(location.search);
  start(Math.min(+(q.get('river') || 0), stations.length - 1));
  requestAnimationFrame(loop);
}

main().catch((e) => { $('say').textContent = 'Could not start: ' + e.message; });
