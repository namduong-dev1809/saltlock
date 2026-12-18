// Copies the data the video draws from into rec/ (the Remotion public dir) so no number is typed into TSX.
//   results.json <- web/data/results.json (copied as is)
//   facts.json   <- {tests: from `make -C firmware test`, ramBytes: from web/index.html}
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const ROOT = new URL('../../', import.meta.url).pathname;
const REC = new URL('./rec/', import.meta.url).pathname;
copyFileSync(`${ROOT}web/data/results.json`, `${REC}results.json`);
const out = execFileSync('make', ['-C', `${ROOT}firmware`, 'test'], { encoding: 'utf8' });
const tests = +out.match(/all (\d+) checks passed/)[1];
const ramBytes = +readFileSync(`${ROOT}web/index.html`, 'utf8').match(/(\d+) bytes of RAM/)[1];
writeFileSync(`${REC}facts.json`, JSON.stringify({ tests, ramBytes, source: { tests: 'make -C firmware test', ramBytes: 'web/index.html' } }));
console.log({ tests, ramBytes });
