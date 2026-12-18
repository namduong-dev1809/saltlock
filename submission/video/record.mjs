// v3: LIVE scenes only (1, 3, 4). No camera events: the overlay layer places boxes and labels from rects/marks/say events.
// Record the live site, one clip per narration part, with actions timed to the narration's word timings.
// Xvfb 2560x1440 + Chrome --kiosk + ffmpeg x11grab 30 fps. Mouse and keys go through the DevTools protocol.
// Usage (site served on :8765, voice.py run first): node submission/video/record.mjs [part ...]
// Output: submission/video/rec/scene-N.mp4 and events-N.json
//   events: {t (s from first narration word), type: rects|mark|say|click|move}; lag = seconds of video before t=0
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const REC = new URL('./rec/', import.meta.url).pathname;
const BASE = 'http://localhost:8765/';
const W = 2560, H = 1440, VW = +(process.env.VW || 1740), DSF = W / VW, DISPLAY = ':97', PORT = 9233, TAIL = 0.6;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const xvfb = spawn('Xvfb', [DISPLAY, '-screen', '0', `${W}x${H}x24`, '-nolisten', 'tcp'], { stdio: 'ignore' });
await sleep(800);
const chrome = spawn('google-chrome', ['--ozone-platform=x11', '--kiosk', '--hide-scrollbars', `--window-size=${Math.round(W / DSF)},${Math.round(H / DSF)}`, '--window-position=0,0', `--force-device-scale-factor=${DSF}`,
  `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/claude-1000/s/373429925655/scratchpad/genhacks-kiosk', '--no-first-run',
  '--no-default-browser-check', '--disable-infobars', '--hide-crash-restore-bubble', '--password-store=basic',
  '--disable-features=Translate', 'about:blank'], { stdio: 'ignore', env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'WAYLAND_DISPLAY')), DISPLAY } });
let ff = null;
const stop = () => { ff?.kill(); chrome.kill(); xvfb.kill(); };
process.on('exit', stop);

let targets;
for (let i = 0; i < 50 && !targets; i++) { await sleep(200); targets = await fetch(`http://127.0.0.1:${PORT}/json`).then(r => r.json()).catch(() => null); }
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(`${expr}: ${r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text}`);
  return r.result?.result?.value;
};
await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true }); // never record a stale page
await send('Page.addScriptToEvaluateOnNewDocument', { source: "addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='::-webkit-scrollbar{display:none}html{scrollbar-width:none}#say{font-size:28px!important;line-height:1.3!important}';document.head.append(s)})" });

// ---- per-scene state ----
let t0 = 0, words = [], events = [], mouse = [W / 2 / DSF, H / 2 / DSF];
const now = () => (Date.now() - t0) / 1000;
const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const word = (w, k = 0) => {
  const hits = words.filter(x => norm(x.w) === norm(w));
  if (!hits[k]) throw new Error(`word "${w}" #${k} not in narration`);
  return hits[k].t;
};
// Wait until `lead` seconds before the narration says `w`.
const at = async (w, k = 0, lead = 0.4) => { const d = (word(w, k) - lead) * 1000 - (Date.now() - t0); if (d > 0) await sleep(d); };
// Screen rect of the element an expression returns, in screen px.
const rectOf = async el => {
  const r = await js(`(()=>{const e=${el};if(!e)return null;const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height]})()`);
  if (!r) throw new Error(`no element: ${el}`);
  return r;
};
const toScreen = r => r.map(v => Math.round(v * DSF));
// Named element rects (screen px) so the overlay layer can place boxes and labels. Call again after every scroll.
const RECTS = { say: '#say', chart: '#chart', figure: '.chart', board: '.board', side: '.side', compare: '.compare', cSaltS: '#cSaltS', cSaltF: '#cSaltF', cUseS: '#cUseS', cUseF: '#cUseF', station: '#station', faults: '#faults', ledFault: '#ledFault', btnCal: '#btnCal', tank: '#tankText' };
const snap = async () => {
  const rects = {};
  for (const [k, sel] of Object.entries(RECTS)) { const r = await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height]})()`); if (r) rects[k] = toScreen(r); }
  events.push({ t: now(), type: 'rects', rects });
};
const mark = name => events.push({ t: now(), type: 'mark', name });
// Two fixed vantage points, reached by an instant scroll (a hard cut on screen): A = say line + chart + whole board,
// B = board + fault buttons + operator buttons + the two-pump comparison. The overlay crops the clip to its top 1253 rows.
let Y = {};
const vantages = async () => {
  const top = sel => js(`document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect().top`);
  const a = await js('scrollY');
  Y = { A: a + await top('#say') - 20 / DSF, B: a + await top('#faults') - 100 / DSF };
};
const go = async v => { const t1 = now(); await js(`scrollTo({top:${Y[v]},behavior:'instant'})`); await sleep(120); await snap(); mark('view-' + v); events.slice(-2).forEach(e => { e.t = t1 + 0.02; }); }; // events stamped at the scroll, not after it
const moveTo = async (x, y, ms = 450) => {
  const [x0, y0] = mouse, steps = Math.max(8, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    const p = i / steps, e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
    const cx = x0 + (x - x0) * e, cy = y0 + (y - y0) * e;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
    events.push({ t: now(), type: 'move', x: Math.round(cx * DSF), y: Math.round(cy * DSF) });
    await sleep(ms / steps);
  }
  mouse = [x, y];
};
const click = async el => {
  const y = await rectOf(el);
  if (y[1] < 0 || y[1] + y[3] > H / DSF) { await js(`${el}.scrollIntoView({block:'nearest',behavior:'instant'})`); await sleep(120); await snap(); }
  const r = await rectOf(el), x = r[0] + r[2] / 2, yy = r[1] + r[3] / 2;
  await moveTo(x, yy);
  await sleep(120);
  events.push({ t: now(), type: 'click', x: Math.round(x * DSF), y: Math.round(yy * DSF) });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y: yy, button: 'left', clickCount: 1 });
  await sleep(90);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y: yy, button: 'left', clickCount: 1 });
};
const open = async (q = "") => { await send("Page.navigate", { url: `${BASE}?v=${Date.now()}&${q}` }); await sleep(1800); };

const $ = s => `document.querySelector(${JSON.stringify(s)})`;

// ---- SaltLock helpers ----
const btn = text => `[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith(${JSON.stringify(text)}))`;
const riverUs = async () => +((await js(`document.getElementById('tankCaption').textContent`)).match(/River now: ([\d,]+)/)?.[1].replace(/,/g, '') ?? 0);
const until = async (cond, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await js(cond)) return; await sleep(50); } throw new Error(`timeout: ${cond}`); };
const salty = async (min = 2500) => { const end = Date.now() + 20000; while (await riverUs() < min) { if (Date.now() > end) throw new Error('river never salty'); await sleep(40); } };
const sayHas = s => `document.getElementById('say').textContent.includes(${JSON.stringify(s)})`;
const device = async () => { await js(`scrollTo({top: document.querySelector('.toolbar').getBoundingClientRect().top + scrollY - 12, behavior: 'instant'})`); await sleep(200); await vantages(); };
const speed = n => js(`${$(`[data-speed="${n}"]`)}.click()`);

// LIVE scenes only: moments where a real input change produces a real output change. Events are in seconds from the first narration word.
const SCENES = {
  1: { // hook: the pump has just refused (probe in tap water while the river is salty). Recording starts at the lock.
    setup: async () => {
      await open('river=0'); await device(); await salty(); await speed(0);
      await click(btn('Put probe in a bucket of tap water')); await speed(1);
      await until(sayHas('Pump locked'));
      await moveTo(40, 700, 60);
      await js(`scrollTo({top:${Y.A},behavior:'instant'})`); await sleep(150);
    },
    run: async () => { await snap(); mark('view-A'); await at('controller', 0, 0.5); await go('B'); },
  },
  3: {
    setup: async () => { await open('river=0'); await device(); },
    run: async () => {
      await snap(); mark('view-T'); // toolbar view: station name, chart. The board below is masked by the overlay
      await at('Twice', 0, 0.3); await go('A');
      await at('Next', 0, 0.3); await go('B');
    },
  },
  4: {
    setup: async () => { await open('river=0'); await device(); await js(`scrollTo({top:${Y.A},behavior:'instant'})`); await sleep(150); },
    run: async () => {
      await snap(); mark('view-A');
      await at('Cut', 0, 1.6); await go('B');
      await click(btn('Cut the cable')); mark('cut');
      await sleep(1300); await go('A'); await until(sayHas('Pump locked'), 8000); mark('cut-locked');
      await at('unlocks', 0, 1.8); await go('B');
      await click(btn('Probe OK')); mark('ok');
      await sleep(1300); await go('A'); await until(`!${sayHas('Pump locked')}`); mark('unlocked');
      await at('tap', 0, 0.2); await salty(); await speed(0); await go('B');
      await click(btn('Put probe in a bucket of tap water')); mark('bucket');
      await speed(1); await sleep(1300); await go('A'); await until(sayHas('Pump locked')); mark('bucket-locked');
      await at('checks', 0, 1.6); await go('B');
      await click(btn('Probe OK')); mark('ok2');
      await at('reset', 0, 1.0);
      await click(btn('Press RESET')); mark('reset');
      await at('fouling', 0, 0.8);
      await click(btn('Foul the probe')); mark('foul');
      await sleep(1300); await go('A');
      await at('standard', 0, 1.4); await go('B');
      await click(btn('Weekly check')); mark('cal');
      await sleep(1300); await go('A');
      await until(sayHas('CAL FAILED') + `||${sayHas('misread')}`); mark('cal-failed');
    },
  },
};
const shotArg = process.argv.find(a => a.startsWith('--shot='))?.slice(7);
const want = process.argv.slice(2).filter(a => !a.startsWith('--')).map(Number);
for (const [n, scene] of Object.entries(SCENES)) {
  if (want.length && !want.includes(+n)) continue;
  words = JSON.parse(readFileSync(`${REC}words-${n}.json`, 'utf8'));
  const length = words.at(-1).t + words.at(-1).d + TAIL;
  events = [];
  await scene.setup();
  if (shotArg) { await snap(); console.log(JSON.stringify(events.at(-1).rects)); const sh = await js('[document.documentElement.scrollHeight, scrollY]'); console.log(sh); const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(shotArg.replace('.png', `-${n}.png`), Buffer.from(r.result.data, 'base64')); continue; }
  events = [];
  ff = spawn('ffmpeg', ['-hide_banner', '-y', '-f', 'x11grab', '-draw_mouse', '0', '-video_size', `${W}x${H}`, '-framerate', '30',
    '-i', DISPLAY, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', `${REC}scene-${n}.mp4`],
  { stdio: ['pipe', 'ignore', 'pipe'] });
  let log = '';
  ff.stderr.on('data', d => { log += d; });
  // The clip starts at the first captured frame; ffmpeg reports its wallclock time as the input's "start".
  let start;
  for (let i = 0; i < 100 && !start; i++) { await sleep(20); start = +(log.match(/start: (\d+\.\d+)/) || [])[1]; }
  if (!start) throw new Error(`scene ${n}: ffmpeg did not start\n${log}`);
  t0 = Date.now();
  const lag = t0 / 1000 - start; // seconds of video before t0: the overlay trims them
  let watching = true, lastSay = '';
  const watch = (async () => { while (watching) { const s = await js(`document.getElementById('say').textContent`); if (s !== lastSay) { lastSay = s; events.push({ t: now(), type: 'say', text: s }); } await sleep(100); } })();
  await scene.run();
  const left = length * 1000 - (Date.now() - t0);
  if (left > 0) await sleep(left);
  watching = false; await watch;
  ff.stdin.end('q');
  await new Promise(r => ff.on('close', r));
  events.forEach(e => { e.t = +e.t.toFixed(3); });
  writeFileSync(`${REC}events-${n}.json`, JSON.stringify({ lag: +lag.toFixed(3), length: +length.toFixed(3), width: W, height: H, events }));
  console.log(`scene ${n}: ${length.toFixed(1)}s voice, lag ${lag.toFixed(2)}s, ${events.length} events`);
}
ws.close();
stop();
process.exit(0);
