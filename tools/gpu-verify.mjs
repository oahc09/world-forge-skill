#!/usr/bin/env node
// 独立 WebGL2 实测。仅使用一次性浏览器实例，默认单测和 verify 不启动浏览器。
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';
import * as ocean from '../adapters/threejs/systems/ocean-gpu.js';

export function rendererKind(renderer = '') {
  if (/swiftshader|llvmpipe|softpipe|swrast|lavapipe|software|basic render|warp\b|virtualbox|vmware|virgl|virtual gpu|microsoft remote|mesa offscreen|cpu renderer/i.test(renderer))
    return 'software-or-virtual';
  return /\b(GeForce|Quadro|RTX|GTX|Radeon|Adreno|Mali|PowerVR)\b|Intel.*(Graphics|Iris|Arc)|Apple (M\d+|A\d+|GPU)|NVIDIA.*(Tesla|T\d{3,4}|[AH]\d{2,3})/i.test(renderer)
    ? 'hardware' : 'unknown';
}

export function verdict(r) {
  if (r.failure || r.pixels?.mismatches > 0) return 'FAIL';
  if (r.control || !r.webgl2 || rendererKind(r.renderer) !== 'hardware') return 'BLOCKED';
  if (!['EVOLVE', 'BUTTERFLY', 'COMBINE', 'SURFACE', 'FOAM'].every(k => r.programs?.includes(k))
      || r.pixels?.count !== 512 * 512 || r.pixels.mismatches !== 0)
    return 'BLOCKED';
  return r.timing?.samplesMs?.length === 12 &&
    r.timing.samplesMs.every(t => Number.isFinite(t) && t > 0) ? 'PASS' : 'PARTIAL';
}

// 在空白页执行，不读取页面或宿主场景。计时范围只含一次全屏泡沫 pass。
async function probe(shaders) {
  const n = 512, canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
  if (!gl) return { webgl2: false, reason: 'WebGL2 unavailable' };
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const r = { webgl2: true, browser: navigator.userAgent, size: [n, n],
    renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : '',
    version: gl.getParameter(gl.VERSION), programs: [] };
  function check() {
    const error = gl.getError();
    if (gl.isContextLost() || error) throw Error('WebGL error/context loss: ' + error);
  }
  function compile(type, key) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, '#version 300 es\n' + shaders[key]);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw Error(key + ': ' + gl.getShaderInfoLog(shader));
    return shader;
  }
  try {
    let foam;
    for (const name of ['EVOLVE', 'BUTTERFLY', 'COMBINE', 'SURFACE', 'FOAM']) {
      const p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, name === 'SURFACE' ? 'SURFACE_VERT' : 'PASS_VERT'));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, name + '_FRAG'));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS))
        throw Error(name + ': ' + gl.getProgramInfoLog(p));
      r.programs.push(name);
      if (name === 'FOAM') foam = p;
    }
    gl.useProgram(foam);
    gl.disable(gl.DITHER);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    const pos = gl.getAttribLocation(foam, 'position');
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    const loc = k => gl.getUniformLocation(foam, k);
    gl.uniform1i(loc('uN'), n);
    gl.uniform1f(loc('uDt'), 1 / 60);
    gl.uniform1f(loc('uTau'), 1);
    gl.uniform1f(loc('uLengthScale'), 1);
    // 上一帧全零，导数 G 通道为非对称斜坡，解析值只由注入项决定。
    const data = new Uint8Array(n * n * 4);
    for (const [unit, key] of ['uFoamPrev', 'uDeriv'].entries()) {
      if (unit) for (let i = 0; i < n * n; i++)
        data[4*i+1] = (i % n + 3 * Math.floor(i / n)) & 255;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.uniform1i(loc(key), unit);
    }
    const draw = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (let i = 0; i < 5; i++) draw();
    const rgba = new Uint8Array(data.length);
    gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    check();
    r.pixels = { count: n * n, mismatches: 0, maxError: 0 };
    for (let i = 0; i < rgba.length; i += 4) {
      const expected = Math.min(255, Math.round((255 - data[i+1]) * 1.03));
      const error = Math.max(Math.abs(expected - rgba[i]), rgba[i+1], rgba[i+2], 255 - rgba[i+3]);
      r.pixels.maxError = Math.max(error, r.pixels.maxError);
      if (error > 1) r.pixels.mismatches++;
    }
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const samplesMs = [];
    r.timing = { pass: 'FOAM', samplesMs, discarded: 0 };
    if (!ext || !gl.getQuery(ext.TIME_ELAPSED_EXT, ext.QUERY_COUNTER_BITS_EXT)) {
      r.timing.reason = 'TIME_ELAPSED unavailable';
      return r;
    }
    gl.getParameter(ext.GPU_DISJOINT_EXT);
    const deadline = performance.now() + 8000;
    for (let i = 0; i < 24 && samplesMs.length < 12 && performance.now() < deadline; i++) {
      const q = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      draw();
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      gl.flush();
      while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && performance.now() < deadline)
        await new Promise(resolve => setTimeout(resolve, 5));
      check();
      const valid = gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)
        && !gl.getParameter(ext.GPU_DISJOINT_EXT);
      const ns = valid ? gl.getQueryParameter(q, gl.QUERY_RESULT) : 0;
      gl.deleteQuery(q);
      if (Number.isFinite(ns) && ns > 0) samplesMs.push(ns / 1e6);
      else r.timing.discarded++;
    }
    check();
    if (samplesMs.length === 12) {
      const sorted = [...samplesMs].sort((a, b) => a - b);
      r.timing.medianMs = (sorted[5] + sorted[6]) / 2;
      r.timing.p95Ms = sorted[11];
    } else r.timing.reason = 'Insufficient valid GPU queries';
  } catch (e) { r.failure = e.message; }
  return r;
}

async function run(browser, control) {
  const base = resolve(tmpdir());
  const profile = mkdtempSync(join(base, 'wf-gpu-'));
  const child = spawn(browser, ['--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + profile, '--remote-debugging-port=0', '--enable-gpu',
    ...(control ? ['--use-angle=swiftshader'] : []), 'about:blank'],
    { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let socket, timer;
  const closed = new Promise(resolve => child.once('close', resolve));
  const stopped = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('Browser timeout')), 30000);
    child.once('error', reject);
    child.once('exit', code => reject(Error('Browser exited: ' + code)));
  });
  async function execute() {
    const endpoint = await new Promise(resolve => {
      let log = '';
      child.stderr.on('data', chunk => {
        log = (log + chunk).slice(-4096);
        const m = log.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
        if (m) resolve('http://127.0.0.1:' + m[1]);
      });
    });
    let page;
    while (!page) {
      const pages = await (await fetch(endpoint + '/json/list')).json();
      page = pages.find(p => p.type === 'page' && p.url === 'about:blank');
      if (!page) await new Promise(resolve => setTimeout(resolve, 100));
    }
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await once(socket, 'open');
    const shaders = Object.fromEntries(Object.entries(ocean)
      .filter(([k]) => /^OCEAN_GPU_.*_(VERT|FRAG)$/.test(k))
      .map(([k,v]) => [k.slice('OCEAN_GPU_'.length), v]));
    const expression = '(' + probe.toString() + ')(' + JSON.stringify(shaders) + ')';
    socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate',
      params: { expression, awaitPromise: true, returnByValue: true } }));
    for (;;) {
      const [event] = await once(socket, 'message');
      const msg = JSON.parse(event.data);
      if (msg.id !== 1) continue;
      if (msg.error || msg.result.exceptionDetails)
        throw Error(msg.error?.message ?? msg.result.result.description);
      return msg.result.result.value;
    }
  }
  try {
    return await Promise.race([execute(), stopped]);
  } finally {
    clearTimeout(timer);
    if (socket?.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify({ id: 2, method: 'Browser.close' }));
    const kill = setTimeout(() => child.kill(), 2000);
    await closed;
    clearTimeout(kill);
    socket?.close();
    if (dirname(profile) !== base) throw Error('Unexpected profile directory');
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const control = args.includes('--software-control');
  const browser = process.env.WORLDFORGE_BROWSER || [
    ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
      .filter(Boolean).flatMap(base => ['Google/Chrome/Application/chrome.exe',
        'Microsoft/Edge/Application/msedge.exe'].map(file => join(base, file))),
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].find(p => existsSync(p));
  let result;
  try {
    if (args.some(a => a !== '--software-control'))
      throw Error('Usage: node tools/gpu-verify.mjs [--software-control]');
    if (!browser) throw Error('Set WORLDFORGE_BROWSER to Chrome/Edge executable');
    result = await run(browser, control);
  } catch (e) { result = { reason: e.message }; }
  result.measuredAt = new Date().toISOString();
  result.control = control;
  result.backend = rendererKind(result.renderer);
  result.verdict = verdict(result);
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.verdict === 'PASS' ? 0 : result.verdict === 'BLOCKED' ? 2 : 1;
}
