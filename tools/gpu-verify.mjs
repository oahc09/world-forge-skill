#!/usr/bin/env node
// 独立 WebGL2 实测。仅使用一次性浏览器实例，默认单测和 verify 不启动浏览器。
// 两种模式: 默认单 pass 泡沫探针 (空白页, 不读宿主场景); --scene
// 整场景测量 (任务 20, spec/eval-freeze-four-arm-mechanisms.md §4):
// 场景页注册合作式钩子 window.__worldforgeProbe = {gl, render(tMs),
// renderer?}, render 画一帧 (可返回 Promise)。工具做预热+采样,
// 计时环形池保留样本, 软件/未知后端与缺钩子判 BLOCKED, 判定口径
// 在 detail/scene-gpu-account。本机无真 GPU 时 --scene 只会如实
// BLOCKED, 不产出帧时数字冒充实测。
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';
import * as ocean from '../adapters/threejs/systems/ocean-gpu.js';
import { classifyRenderer, sceneGpuVerdict, abaCompare }
  from '../adapters/threejs/detail/scene-gpu-account.js';

// 渲染器口径单源在 detail/scene-gpu-account, 此处保留旧名兼容。
export const rendererKind = classifyRenderer;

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

// 整场景探针: 在场景页内执行 (序列化注入, 不依赖外部作用域)。
// 钩子契约 window.__worldforgeProbe = {gl, render(tMs), renderer?}。
async function sceneProbe(opts) {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const deadline = Date.now() + opts.hookTimeoutMs;
  let hook = window.__worldforgeProbe;
  while ((!hook || typeof hook.render !== 'function') && Date.now() < deadline) {
    await sleep(100);
    hook = window.__worldforgeProbe;
  }
  if (!hook || typeof hook.render !== 'function')
    return { hookPresent: false, browser: navigator.userAgent,
      reason: 'window.__worldforgeProbe 缺失或 render 非函数' };
  const gl = hook.gl ?? null;
  let renderer = hook.renderer ?? '';
  if (gl && !renderer) {
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    if (debug) renderer = gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
  }
  const report = { hookPresent: true, browser: navigator.userAgent,
    renderer, webgl2: !!gl, warmupFrames: opts.warmup };
  try {
    for (let i = 0; i < opts.warmup; i++) await hook.render(i * 16.7);
    const ext = gl?.getExtension('EXT_disjoint_timer_query_webgl2');
    report.timerQuery = !!(ext
      && gl.getQuery(ext.TIME_ELAPSED_EXT, ext.QUERY_COUNTER_BITS_EXT));
    // 计时环形池: 容量封顶, 覆盖最旧计数 (语义同 detail 纯核)。
    const capacity = opts.samples * 2 + 20;
    const ring = new Array(capacity);
    let head = 0, size = 0, overwritten = 0, valid = 0;
    const push = v => {
      if (size === capacity) overwritten++;
      ring[head] = v; head = (head + 1) % capacity;
      size = Math.min(size + 1, capacity);
    };
    if (report.timerQuery) gl.getParameter(ext.GPU_DISJOINT_EXT);
    const sampleDeadline = performance.now() + opts.sampleTimeoutMs;
    for (let attempt = 0; attempt < capacity && valid < opts.samples
        && performance.now() < sampleDeadline; attempt++) {
      const t = (opts.warmup + attempt) * 16.7;
      if (report.timerQuery) {
        const q = gl.createQuery();
        gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
        await hook.render(t);
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        gl.flush();
        while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)
            && performance.now() < sampleDeadline) await sleep(2);
        const disjoint = !!gl.getParameter(ext.GPU_DISJOINT_EXT);
        const ns = gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)
          ? gl.getQueryParameter(q, gl.QUERY_RESULT) : 0;
        gl.deleteQuery(q);
        if (disjoint) push({ ms: 0, disjoint: true });
        else if (Number.isFinite(ns) && ns > 0) { push(ns / 1e6); valid++; }
        else push({ ms: 0 });
      } else {
        // 无计时扩展: CPU 墙钟只作 PARTIAL 证据, 判定端降级。
        const t0 = performance.now();
        await hook.render(t);
        const ms = performance.now() - t0;
        if (ms > 0) { push(ms); valid++; } else push({ ms: 0 });
      }
    }
    const start = size === capacity ? head : 0;
    report.samples = Array.from({ length: size },
      (_, i) => ring[(start + i) % capacity]);
    report.ringOverwritten = overwritten;
  } catch (e) { report.failure = e.message; }
  return report;
}

async function run(browser, control,
  { url = 'about:blank', expression = null, timeoutMs = 30000 } = {}) {
  const base = resolve(tmpdir());
  const profile = mkdtempSync(join(base, 'wf-gpu-'));
  const child = spawn(browser, ['--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + profile, '--remote-debugging-port=0', '--enable-gpu',
    ...(control ? ['--use-angle=swiftshader'] : []), url],
    { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let socket, timer;
  const closed = new Promise(resolve => child.once('close', resolve));
  const stopped = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('Browser timeout')), timeoutMs);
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
      page = pages.find(p => p.type === 'page'
        && (url === 'about:blank' ? p.url === 'about:blank' : true));
      if (!page) await new Promise(resolve => setTimeout(resolve, 100));
    }
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await once(socket, 'open');
    let expr = expression;
    if (!expr) {
      const shaders = Object.fromEntries(Object.entries(ocean)
        .filter(([k]) => /^OCEAN_GPU_.*_(VERT|FRAG)$/.test(k))
        .map(([k,v]) => [k.slice('OCEAN_GPU_'.length), v]));
      expr = '(' + probe.toString() + ')(' + JSON.stringify(shaders) + ')';
    }
    socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate',
      params: { expression: expr, awaitPromise: true, returnByValue: true } }));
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

const USAGE = 'Usage: node tools/gpu-verify.mjs [--software-control] '
  + '| --scene <scene.html> [--scene-b <scene.html>] '
  + '[--target-p95 <ms>] [--samples <n>] [--warmup <n>] '
  + '[--software-control]';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const control = args.includes('--software-control');
  const opt = k => {
    const i = args.indexOf(k);
    return i >= 0 ? args[i + 1] : null;
  };
  const browser = process.env.WORLDFORGE_BROWSER || [
    ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
      .filter(Boolean).flatMap(base => ['Google/Chrome/Application/chrome.exe',
        'Microsoft/Edge/Application/msedge.exe'].map(file => join(base, file))),
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].find(p => existsSync(p));
  let result;
  try {
    const scene = opt('--scene'), sceneB = opt('--scene-b');
    const known = new Set(['--software-control', '--scene', '--scene-b',
      '--target-p95', '--samples', '--warmup']);
    for (let i = 0; i < args.length; i++) {
      if (!known.has(args[i])) throw Error(USAGE);
      if (args[i] !== '--software-control') i++;
    }
    if (!browser) throw Error('Set WORLDFORGE_BROWSER to Chrome/Edge executable');
    if (!scene) {
      if (sceneB || opt('--target-p95') || opt('--samples') || opt('--warmup'))
        throw Error(USAGE);
      result = await run(browser, control);
      result.backend = rendererKind(result.renderer);
      result.verdict = verdict(result);
    } else {
      const samples = Number(opt('--samples') ?? 120);
      const warmup = Number(opt('--warmup') ?? 30);
      const targetP95Ms = opt('--target-p95') === null
        ? null : Number(opt('--target-p95'));
      if (!Number.isInteger(samples) || samples <= 0
          || !Number.isInteger(warmup) || warmup < 0
          || (targetP95Ms !== null && !(targetP95Ms > 0)))
        throw Error(USAGE);
      const measure = async file => {
        if (!existsSync(file)) throw Error('scene file not found: ' + file);
        const opts = { samples, warmup, hookTimeoutMs: 15000,
          sampleTimeoutMs: 60000 };
        const report = await run(browser, control, {
          url: pathToFileURL(resolve(file)).href,
          expression: '(' + sceneProbe.toString() + ')('
            + JSON.stringify(opts) + ')',
          timeoutMs: 120000 });
        return { file, ...report,
          ...sceneGpuVerdict(report, { targetP95Ms }) };
      };
      const a = await measure(scene);
      result = { mode: 'scene', a, verdict: a.verdict };
      if (sceneB) {
        const b = await measure(sceneB);
        const a2 = await measure(scene);
        const aba = abaCompare(a, b, a2);
        result = { mode: 'scene-aba', a, b, a2, aba,
          verdict: [a, b, a2].some(r => r.verdict === 'BLOCKED')
            || aba.verdict === 'BLOCKED' ? 'BLOCKED'
            : [a, b, a2].some(r => r.verdict === 'FAIL') ? 'FAIL'
            : aba.verdict === 'PARTIAL'
              || [a, b, a2].some(r => r.verdict === 'PARTIAL')
              ? 'PARTIAL' : 'PASS' };
      }
    }
  } catch (e) { result = { reason: e.message, verdict: 'BLOCKED' }; }
  result.measuredAt = new Date().toISOString();
  result.control = control;
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.verdict === 'PASS' ? 0
    : result.verdict === 'BLOCKED' ? 2 : 1;
}
