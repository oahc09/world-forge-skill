#!/usr/bin/env node
// 独立 WebGL2 实测。仅使用一次性浏览器实例，默认单测和 verify 不启动浏览器。
// 两种模式: 默认单 pass 泡沫探针 (空白页, 不读宿主场景); --scene
// 整场景测量 (任务 20-24, spec/eval-freeze-four-arm-mechanisms.md
// §4): 场景页注册合作式钩子 window.__worldforgeProbe = {gl,
// render(tMs), claimedRenderer?, stageTimings?, resources?,
// params?}, render 画一帧 (可返回 Promise)。渲染器身份强制从
// 真 WebGL2 上下文实测 (UNMASKED_RENDERER), 场景自报只作
// claimedRenderer 诊断, 不一致记 rendererMismatch; 软件对照、
// 软件/未知后端、缺钩子、非 WebGL2 判 BLOCKED, 判定口径在
// detail/scene-gpu-account。--scene 可传本地文件或 http(s) URL
// (示例场景经 serve.mjs 起服务后用 URL 测, 可带探针参数)。
// 本机无真 GPU 时 --scene 只会如实 BLOCKED, 不产出帧时数字
// 冒充实测。
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';
import * as ocean from '../adapters/threejs/systems/ocean-gpu.js';
import { classifyRenderer, sceneGpuVerdict, abaCompare,
  summarizeRenderStages, resourceLifecycleVerdict, soakVerdict }
  from '../adapters/threejs/detail/scene-gpu-account.js';

// 渲染器口径单源在 detail/scene-gpu-account, 此处保留旧名兼容。
export const rendererKind = classifyRenderer;

// 单 pass 报告由本工具在空白页自测生成 (非场景自报), 旧字段
// renderer 即实测名; 新报告显式带 measuredRenderer 时以它为准,
// claimed 与实测种类不一致判 BLOCKED。整场景报告走
// sceneGpuVerdict, 那里旧字段 renderer 只按 claimed 处理。
export function verdict(r) {
  if (r.failure || r.pixels?.mismatches > 0) return 'FAIL';
  const measured = r.measuredRenderer ?? r.renderer ?? '';
  const claimed = r.claimedRenderer ?? '';
  if (r.control || r.softwareControl || r.webgl2 !== true
      || rendererKind(measured) !== 'hardware'
      || (claimed && rendererKind(claimed) !== rendererKind(measured)))
    return 'BLOCKED';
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
  const measuredRenderer = debug
    ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : '';
  const r = { webgl2: true, browser: navigator.userAgent, size: [n, n],
    measuredRenderer, renderer: measuredRenderer, claimedRenderer: '',
    measuredVendor: debug
      ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : '',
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
// 钩子契约 window.__worldforgeProbe = {gl, render(tMs),
// claimedRenderer?, stageTimings?, resources?, params?}。
// 身份口径: measuredRenderer 强制从真上下文读, 自报永不覆盖
// 实测; hook.gl 可以是 WebGL2 上下文, 也可以是带 getContext()
// 的渲染器对象 (如 Three WebGLRenderer), hook.renderer 若是
// 对象同理、若是字符串按旧自报处理。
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
      webgl2: false, timerQuery: false, measuredRenderer: '',
      claimedRenderer: '', rendererMismatch: false,
      reason: 'window.__worldforgeProbe 缺失或 render 非函数' };
  const asContext = v => !v || typeof v !== 'object' ? null
    : typeof v.getContext === 'function' ? v.getContext()
    : typeof v.getParameter === 'function' ? v : null;
  const gl = asContext(hook.gl) ?? asContext(hook.renderer) ?? null;
  const claimedRenderer = typeof hook.claimedRenderer === 'string'
    ? hook.claimedRenderer
    : typeof hook.renderer === 'string' ? hook.renderer : '';
  let measuredRenderer = '', measuredVendor = '', glVersion = '';
  let webgl2 = false;
  if (gl && typeof gl.getParameter === 'function') {
    try {
      glVersion = String(gl.getParameter(gl.VERSION) ?? '');
      webgl2 = (typeof WebGL2RenderingContext !== 'undefined'
        && gl instanceof WebGL2RenderingContext)
        || /WebGL 2\.0/.test(glVersion);
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      measuredRenderer = String((debug
        ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
        : gl.getParameter(gl.RENDERER)) ?? '');
      measuredVendor = String((debug
        ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL)
        : gl.getParameter(gl.VENDOR)) ?? '');
    } catch { webgl2 = false; }
  }
  // 不一致启发式: 自报与实测互不包含 (归一化后)。判定端还会按
  // 种类复核; 自报写全名或实测名的子串不算不一致, 省略自报
  // 最稳妥。实测为空而有自报同样记不一致。
  const norm = v => v.toLowerCase().replace(/\s+/g, ' ').trim();
  const rendererMismatch = !!claimedRenderer
    && !norm(measuredRenderer).includes(norm(claimedRenderer))
    && !norm(claimedRenderer).includes(norm(measuredRenderer));
  const report = { hookPresent: true, browser: navigator.userAgent,
    measuredRenderer, claimedRenderer, renderer: measuredRenderer,
    measuredVendor, glVersion, rendererMismatch,
    webgl2, timerQuery: false, warmupFrames: opts.warmup,
    sceneParams: hook.params ?? null };
  try {
    for (let i = 0; i < opts.warmup; i++) await hook.render(i * 16.7);
    const ext = webgl2
      ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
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
    // 可选诊断钩子: 分阶段计时与资源计数, 失败不影响整帧判定,
    // 但如实记录缺失, 不编造。
    try {
      const stages = typeof hook.stageTimings === 'function'
        ? await hook.stageTimings()
        : typeof hook.renderStages === 'function'
          ? await hook.renderStages() : null;
      if (stages && typeof stages === 'object')
        report.stageTimings = stages;
    } catch (e) { report.stageTimingsError = e.message; }
    try {
      if (typeof hook.resources === 'function')
        report.resources = await hook.resources();
    } catch (e) { report.resourcesError = e.message; }
    // 计时段结束再做耐久测试，资源采样、释放不混入 GPU 帧时。
    if (opts.soakSeconds && webgl2 && !opts.control
        && typeof hook.resources === 'function' && typeof hook.dispose === 'function') {
      const snapshot = async () => {
        const r = await hook.resources();
        return r.lifecycle ?? r;
      };
      const initial = await snapshot();
      const windowSamples = [initial.current];
      const started = performance.now(), duration = opts.soakSeconds * 1000;
      let frames = 0, nextSample = 1000;
      // 保留约每秒一个快照，避免只见钩子最后一段滑动窗口。
      while (performance.now() - started < duration) {
        const now = performance.now();
        await hook.render((opts.warmup + size + frames++) * 16.7);
        if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR)
          throw Error('WebGL context lost or GL error during soak');
        if (now - started >= nextSample) {
          windowSamples.push((await snapshot()).current);
          nextSample += 1000;
        }
        await sleep(Math.max(0, 1000 / 60 - (performance.now() - now)));
      }
      gl.finish();
      windowSamples.push((await snapshot()).current);
      const elapsedMs = Math.round(performance.now() - started);
      await hook.dispose();
      const end = await snapshot();
      report.soak = { elapsedMs, frames, windowSamples,
        baseline: initial.coldBaseline, current: end.current,
        disposed: end.disposed - initial.disposed };
    }
  } catch (e) { report.failure = e.message; }
  return report;
}

export function findBrowser(){
  return process.env.WORLDFORGE_BROWSER || [
    ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
      .filter(Boolean).flatMap(base => ['Google/Chrome/Application/chrome.exe',
        'Microsoft/Edge/Application/msedge.exe'].map(file => join(base, file))),
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].find(p => existsSync(p));
}
export {run as evaluatePage};
async function run(browser, control,
  { url = 'about:blank', expression = null, timeoutMs = 30000 } = {}) {
  const base = resolve(tmpdir());
  const profile = mkdtempSync(join(base, 'wf-gpu-'));
  // 容器/CI 里以 root 跑 Chrome 需 --no-sandbox 等额外参数,
  // 经 WORLDFORGE_CHROME_ARGS 显式传入 (空格分隔), 不默认放宽。
  const extraArgs = (process.env.WORLDFORGE_CHROME_ARGS ?? '')
    .split(/\s+/).filter(Boolean);
  const child = spawn(browser, ['--headless=new', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + profile, '--remote-debugging-port=0', '--enable-gpu',
    ...extraArgs,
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
    let nextId = 1;
    const evaluate = async expr => {
      const id = nextId++;
      socket.send(JSON.stringify({ id, method: 'Runtime.evaluate',
        params: { expression: expr, awaitPromise: true,
          returnByValue: true } }));
      for (;;) {
        const [event] = await once(socket, 'message');
        const msg = JSON.parse(event.data);
        if (msg.id !== id) continue;
        if (msg.error || msg.result.exceptionDetails)
          throw Error(msg.error?.message
            ?? msg.result.result.description);
        return msg.result.result.value;
      }
    };
    // 等导航落到目标页再注入: http 场景页若在 about:blank
    // 上下文里先求值, 导航完成会销毁上下文 (Execution context
    // was destroyed)。轮询 href+readyState, 导航中异常重试。
    if (url !== 'about:blank') {
      const navDeadline = Date.now() + 30000;
      for (;;) {
        try {
          const state = await evaluate(
            'location.href + "|" + document.readyState');
          if (state === url + '|complete'
              || state === url + '|interactive') break;
        } catch { /* 导航中上下文销毁, 继续等 */ }
        if (Date.now() > navDeadline)
          throw Error('scene page did not finish navigating: ' + url);
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }
    let expr = expression;
    if (!expr) {
      const shaders = Object.fromEntries(Object.entries(ocean)
        .filter(([k]) => /^OCEAN_GPU_.*_(VERT|FRAG)$/.test(k))
        .map(([k,v]) => [k.slice('OCEAN_GPU_'.length), v]));
      expr = '(' + probe.toString() + ')(' + JSON.stringify(shaders) + ')';
    }
    return evaluate(expr);
  }
  try {
    return await Promise.race([execute(), stopped]);
  } finally {
    clearTimeout(timer);
    if (socket?.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify({ id: 999999, method: 'Browser.close' }));
    const kill = setTimeout(() => child.kill(), 2000);
    await closed;
    clearTimeout(kill);
    socket?.close();
    if (dirname(profile) !== base) throw Error('Unexpected profile directory');
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  }
}

const USAGE = 'Usage: node tools/gpu-verify.mjs [--software-control] '
  + '| --scene <scene.html|http(s)://...> [--scene-b <scene.html|url>] '
  + '[--target-p95 <ms>] [--samples <n>] [--warmup <n>] [--soak-seconds <n>] '
  + '[--software-control]';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const control = args.includes('--software-control');
  const opt = k => {
    const i = args.indexOf(k);
    return i >= 0 ? args[i + 1] : null;
  };
  const browser = findBrowser();
  let result;
  try {
    const scene = opt('--scene'), sceneB = opt('--scene-b');
    const known = new Set(['--software-control', '--scene', '--scene-b',
      '--target-p95', '--samples', '--warmup', '--soak-seconds']);
    for (let i = 0; i < args.length; i++) {
      if (!known.has(args[i])) throw Error(USAGE);
      if (args[i] !== '--software-control' && ++i >= args.length) throw Error(USAGE);
    }
    if (!browser) throw Error('Set WORLDFORGE_BROWSER to Chrome/Edge executable');
    if (!scene) {
      if (args.includes('--soak-seconds') || sceneB || opt('--target-p95') || opt('--samples') || opt('--warmup'))
        throw Error(USAGE);
      result = await run(browser, control);
      result.backend = rendererKind(
        result.measuredRenderer ?? result.renderer ?? '');
      result.verdict = verdict(result);
    } else {
      const soakSeconds = Number(opt('--soak-seconds') ?? 0);
      if (args.includes('--soak-seconds')
          && (!Number.isInteger(soakSeconds) || soakSeconds < 1 || soakSeconds > 3600))
        throw Error(USAGE);
      const samples = Number(opt('--samples') ?? 120);
      const warmup = Number(opt('--warmup') ?? 30);
      const targetP95Ms = opt('--target-p95') === null
        ? null : Number(opt('--target-p95'));
      if (!Number.isInteger(samples) || samples <= 0
          || !Number.isInteger(warmup) || warmup < 0
          || (targetP95Ms !== null && !(targetP95Ms > 0)))
        throw Error(USAGE);
      const measure = async target => {
        const isUrl = /^https?:\/\//.test(target);
        if (!isUrl && !existsSync(target))
          throw Error('scene file not found: ' + target);
        const opts = { samples, warmup, soakSeconds, control, hookTimeoutMs: 15000,
          sampleTimeoutMs: 60000 };
        const report = await run(browser, control, {
          url: isUrl ? target : pathToFileURL(resolve(target)).href,
          expression: '(' + sceneProbe.toString() + ')('
            + JSON.stringify(opts) + ')',
          timeoutMs: 120000 + soakSeconds * 1000 });
        const judged = sceneGpuVerdict(report,
          { targetP95Ms, control });
        const lifecycle = soakSeconds ? soakVerdict(report.soak, soakSeconds)
          : report.resources ? resourceLifecycleVerdict(report.resources.lifecycle ?? report.resources) : null;
        const requireSoak = soakSeconds && judged.verdict !== 'BLOCKED'
          && judged.verdict !== 'FAIL' && lifecycle.verdict !== 'PASS';
        return { file: target, ...report, ...judged, control,
          ...(soakSeconds ? { timingVerdict: judged.verdict, soakSeconds } : {}),
          ...(requireSoak ? { verdict: lifecycle.verdict, reason: lifecycle.reason } : {}),
          ...(report.stageTimings
            ? { stageSummary: summarizeRenderStages(report.stageTimings) }
            : {}),
          ...(lifecycle ? { resourceLifecycle: lifecycle } : {}) };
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
            : [a, b, a2].some(r => r.verdict === 'FAIL')
              || aba.verdict === 'FAIL' ? 'FAIL'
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
