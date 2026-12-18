// Screenshots of the local site through headless Chrome's DevTools protocol (no deps).
// Usage: node submission/video/shoot.mjs [base-url]  (default http://localhost:8765/)
// Output: submission/video/frames/<name>.png. Also used as a smoke test: prints page errors.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:8765/';
const OUT = new URL('./frames/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (text) => `[...document.querySelectorAll('button')].find(b => b.textContent.startsWith(${JSON.stringify(text)})).click()`;
const scroll = (sel) => `document.querySelector(${JSON.stringify(sel)}).scrollIntoView()`;

// name, width, height, steps: [js, waitMs]
const SHOTS = [
  ['01-hero', 1600, 1000, [['', 1500]]],
  ['02-device-running', 1600, 1000, [[scroll('.toolbar'), 9000]]],
  ['03-device-later', 1600, 1000, [[scroll('.toolbar'), 20000]]],
  ['04-bucket-fault', 1600, 1000, [[scroll('.toolbar'), 9000], [click('Put probe in a bucket'), 6000]]],
  ['05-cut-cable', 1600, 1000, [[scroll('.toolbar'), 6000], [click('Cut the cable'), 1500]]],
  ['06-results', 1600, 1000, [[scroll('#results'), 1000]]],
  ['07-results-faults', 1600, 1000, [["document.querySelectorAll('#results h3')[1].scrollIntoView()", 1000]]],
  ['08-how', 1600, 1000, [[scroll('#how'), 1000]]],
  ['09-mobile', 390, 844, [[scroll('.toolbar'), 6000]]],
];

const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=9341', '--window-size=1600,1000',
  '--hide-scrollbars', '--user-data-dir=/tmp/claude-1000/s/465999549228/scratchpad/chrome', 'about:blank'], { stdio: 'ignore' });
let targets;
for (let i = 0; i < 50 && !targets; i++) { await sleep(200); targets = await fetch('http://127.0.0.1:9341/json').then((r) => r.json()).catch(() => null); }
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') console.error('PAGE ERROR', m.params.exceptionDetails.exception?.description);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.error('CONSOLE', JSON.stringify(m.params.args.map((a) => a.value)));
});
const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
await send('Runtime.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
for (const [name, w, h, steps] of SHOTS) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
  await send('Page.navigate', { url: BASE + '?v=' + Date.now() });
  await sleep(1500);
  for (const [js, wait] of steps) {
    if (js) { const r = await send('Runtime.evaluate', { expression: js }); if (r.result?.exceptionDetails) console.error(name, r.result.exceptionDetails.text); }
    await sleep(wait);
  }
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}${name}.png`, Buffer.from(shot.result.data, 'base64'));
  console.log('shot', name);
}
ws.close(); chrome.kill();
