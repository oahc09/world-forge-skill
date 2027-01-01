// Local Chrome/Edge, one Standard candidate. No dependency on a browser driver.
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';
import {studyServer} from './serve.mjs';
import {evaluatePage,findBrowser} from '../../tools/gpu-verify.mjs';
import {produceStatic} from '../../adapters/production.mjs';
import {launch,update} from '../../adapters/trace.mjs';

const [base, three, ...flags] = process.argv.slice(2);
if (!base) throw Error('Usage: node produce.mjs <output-base> [three.module.js] [--negative]');
const browser = findBrowser();
if (!browser) throw Error('Set WORLDFORGE_BROWSER to Chrome or Edge');
const negative = flags.includes('--negative') || three === '--negative';
const server = studyServer(three === '--negative' ? undefined : three);
const adapters = ['forms/stone-piece', 'materials/material-router'];
const declare = {
  id: 'stone-study', assetRoute: 'hybrid', conceptId: 'studio-chips',
  assembly: {
    adaptersUsed: [
      ...adapters, 'detail/density-budget', 'systems/pbr-texture',
      'systems/shadow-system', 'systems/gi-system', 'detail/material-light-runtime',
      'detail/scene-gpu-account', 'detail/uv-pole',
    ],
    handwritten: ['studio-camera', 'fragment-layout'],
  },
  subjectBudget: [50, 20, 15, 10, 5], budgetTier: 'desktop', heroColor: '7a766c',
  subjectBox: [.292, .269, .724, .811],
  heroWidth: negative ? [.05, .1] : [.38, .5],
  targets: {meanLstar: [.38, .67], neutral: [.1, .65], hiSat: [0, .18]},
};

async function render(phase) {
  if (negative && phase === 'candidate') throw Error('gray guard failed');
  const url = 'http://127.0.0.1:' + server.address().port + '/?production=' + phase;
  const frame = await evaluatePage(browser, false, {
    url, timeoutMs: 60000,
    expression: "window.captureStudy ? window.captureStudy() : Promise.reject(Error(document.querySelector('#status').textContent))",
  });
  return {...frame, png: Buffer.from(frame.png, 'base64')};
}

const out = launch('script', 'static', 'Standard', base, false, undefined, 'threejs');
let result;
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  result = await produceStatic({
    out, declare, adapters, render,
    primary: ['spec/geology-assets.md'],
    sceneEntry: fileURLToPath(new URL('./scene.js', import.meta.url)),
  });
} catch (error) {
  update(out, 'end', 'BLOCKED', 'runner-error');
  throw error;
} finally {
  server.close();
}

const {verdict, reason} = result;
update(out, 'end', verdict, verdict === 'PARTIAL' ? 'single-candidate' : 'scene-gates');
console.log(JSON.stringify(result));
const expected = negative ? verdict === 'FAIL' && reason === 'structure' : verdict === 'PARTIAL';
if (!expected) process.exitCode = 1;
