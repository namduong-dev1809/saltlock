// Runs the real firmware.hex on the emulator in Node and checks the serial protocol.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Uno } from '../js/uno.js';
import { usToVolts, parseStatus } from '../js/river.js';

const hex = readFileSync(new URL('../firmware.hex', import.meta.url), 'utf8');

function boot(riverUs) {
  const uno = new Uno(hex);
  const lines = [];
  uno.onLine = (l) => lines.push(l);
  uno.setAnalog(0, usToVolts(riverUs));
  uno.setAnalog(1, 2.5);  // half-full tank
  return { uno, lines };
}

test('parses a status line with a two-word fault', () => {
  const s = parseStatus('step=3 ec=-1 tank=50 pump=0 fault=PROBE DROPOUT next=-1 fresh24=-1 ration=0 cal=0');
  assert.equal(s.fault, 'PROBE DROPOUT');
  assert.equal(s.step, 3);
  assert.equal(s.pump, false);
});

test('fresh river: firmware pumps and drives the relay pin', () => {
  const { uno, lines } = boot(300);
  uno.run(150);
  const st = lines.map(parseStatus).filter(Boolean);
  assert.ok(st.length >= 3, lines.join('\n'));
  assert.equal(st.at(-1).pump, true);
  assert.ok(Math.abs(st.at(-1).ec - 300) < 20);
  assert.equal(uno.pin(7), true);
});

test('salty river: no pumping', () => {
  const { uno, lines } = boot(1500);
  uno.run(150);
  assert.equal(lines.map(parseStatus).filter(Boolean).at(-1).pump, false);
  assert.equal(uno.pin(7), false);
});

test('cut cable: LOOP OPEN fault, red LED on', () => {
  const { uno, lines } = boot(300);
  uno.run(150);
  uno.setAnalog(0, 0);
  uno.run(200);
  const s = lines.map(parseStatus).filter(Boolean).at(-1);
  assert.equal(s.fault, 'LOOP OPEN');
  assert.equal(s.pump, false);
  assert.equal(uno.pin(4), true);
});
