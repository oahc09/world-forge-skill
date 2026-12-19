// kernels.test.mjs — 解析/性质断言 + 每 kernel 的 check/bypass 数值对照
import assert from 'node:assert';
import { simplifyQEM, buildMipChain, anisoFootprint, bc1EncodeBlock, bc1DecodeBlock,
  psnr, sortDrawItems, countSwitches, analyzeFrameGraph, aliasResources } from '../adapters/threejs/detail/pipeline-kernels.js';

let count = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); count++; };
const near = (a, b, eps, msg) => ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);

// ---------- 1) QEM 保属性 ----------
// 解析真值面：z = 0.15·sin(2πx)·cos(2πy)，uv=(x,y)，法线解析式
function gridMesh(n = 17) {
  const positions = [], uvs = [], normals = [], indices = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i / (n - 1), y = j / (n - 1);
    const z = 0.15 * Math.sin(2 * Math.PI * x) * Math.cos(2 * Math.PI * y);
    const dzdx = 0.15 * 2 * Math.PI * Math.cos(2 * Math.PI * x) * Math.cos(2 * Math.PI * y);
    const dzdy = -0.15 * 2 * Math.PI * Math.sin(2 * Math.PI * x) * Math.sin(2 * Math.PI * y);
    const l = Math.hypot(dzdx, dzdy, 1);
    positions.push([x, y, z]); uvs.push([x, y]); normals.push([-dzdx / l, -dzdy / l, 1 / l]);
  }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    indices.push([a, b, c], [b, d, c]);
  }
  return { positions, uvs, normals, indices };
}
const mesh = gridMesh();
const F0 = mesh.indices.length; // 512
const runs = [0.5, 0.25, 0.125].map(f =>
  simplifyQEM(mesh, { targetFaces: Math.round(F0 * f), weights: { position: 1, uv: 4, normal: 0.5 } }));
runs.forEach((r, k) => {
  ok(r.indices.length <= Math.round(F0 * [0.5, 0.25, 0.125][k]) + 2, `QEM 面数达标档${k}: ${r.indices.length}`);
  // 属性误差有界：uv 与解析真值 uv=(x,y) 的偏差
  let maxUV = 0, maxZ = 0;
  r.positions.forEach((p, i) => {
    maxUV = Math.max(maxUV, Math.hypot(r.uvs[i][0] - p[0], r.uvs[i][1] - p[1]));
    const zt = 0.15 * Math.sin(2 * Math.PI * p[0]) * Math.cos(2 * Math.PI * p[1]);
    maxZ = Math.max(maxZ, Math.abs(p[2] - zt));
  });
  ok(maxUV < 0.03, `QEM UV 偏差有界档${k}: ${maxUV.toFixed(4)}`);
  ok(maxZ < 0.05, `QEM 位置偏差有界档${k}: ${maxZ.toFixed(4)}`);
  ok(r.normals.every(n => Math.abs(Math.hypot(...n) - 1) < 1e-6), 'QEM 法线单位长');
  console.log(`QEM 档${k}: faces=${r.indices.length} cumErr=${r.cumulativeError.toExponential(3)} maxUV=${maxUV.toFixed(4)} maxZ=${maxZ.toFixed(4)}`);
});
// 误差随目标面数减少单调不减（同一贪心序列的前缀）
ok(runs[0].cumulativeError <= runs[1].cumulativeError + 1e-12, 'QEM 误差单调 50%→25%');
ok(runs[1].cumulativeError <= runs[2].cumulativeError + 1e-12, 'QEM 误差单调 25%→12.5%');
// bypass：只保位置（uv/normal 权重 0）→ UV 偏差显著更大
const bypass = simplifyQEM(mesh, { targetFaces: Math.round(F0 * 0.125), weights: { position: 1, uv: 0, normal: 0 } });
const uvDev = r => Math.max(...r.positions.map((p, i) => Math.hypot(r.uvs[i][0] - p[0], r.uvs[i][1] - p[1])));
console.log(`QEM bypass(仅位置) maxUV=${uvDev(bypass).toFixed(4)} vs 保属性 ${uvDev(runs[2]).toFixed(4)}`);
ok(uvDev(bypass) > uvDev(runs[2]) * 1.5, 'QEM bypass: 不保属性 UV 偏差更大');
// 平面退化情形：平坦网格简化误差≈0（二次型在平面上恒零）
const flat = gridMesh(9); flat.positions.forEach(p => p[2] = 0); flat.normals.forEach(n => { n[0] = 0; n[1] = 0; n[2] = 1; });
const flatRun = simplifyQEM(flat, { targetFaces: 32, weights: { position: 1, uv: 4, normal: 0.5 } });
ok(flatRun.cumulativeError < 1e-9, `QEM 平面误差≈0: ${flatRun.cumulativeError}`);

// ---------- 2) mip 链 + 各向异性 ----------
const S = 64, data = new Float32Array(S * S * 3);
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  const o = (y * S + x) * 3, v = ((x + y) % 2) ? 1 : 0; // 棋盘格：最高频
  data[o] = v; data[o + 1] = x / S; data[o + 2] = y / S;
}
const chain = buildMipChain({ width: S, height: S, data });
ok(chain.length === 7, `mip 级数 log2(64)+1=7: ${chain.length}`);
const mean = img => { let s = [0, 0, 0]; for (let i = 0; i < img.data.length; i++) s[i % 3] += img.data[i];
  return s.map(x => x / (img.width * img.height)); };
const m0 = mean(chain[0]);
chain.forEach((img, l) => mean(img).forEach((m, k) => near(m, m0[k], 1e-6, `mip 能量守恒 L${l} ch${k}`)));
// bypass 对照：无 mip 直接点采样棋盘格方差 0.25；mip1 后方差→0（预滤波杀高频）
const variance = (img, ch) => { const m = mean(img)[ch]; let s = 0;
  for (let i = ch; i < img.data.length; i += 3) s += (img.data[i] - m) ** 2;
  return s / (img.width * img.height); };
console.log(`mip bypass: 棋盘方差 L0=${variance(chain[0], 0).toFixed(4)} L1=${variance(chain[1], 0).toFixed(6)}`);
ok(variance(chain[0], 0) > 0.2 && variance(chain[1], 0) < 1e-6, 'mip 预滤波消除棋盘高频');
// 各向异性足迹解析例：dudx=8（长轴）, dvdy=1 → σmax=8, σmin=1, λ=3, ratio=8
const fp = anisoFootprint(8, 0, 0, 1);
near(fp.sigmaMax, 8, 1e-9, 'aniso σmax'); near(fp.sigmaMin, 1, 1e-9, 'aniso σmin');
near(fp.lambda, 3, 1e-9, 'aniso λ=log2(8)'); near(fp.anisoRatio, 8, 1e-9, 'aniso ratio');
ok(fp.taps === 8, 'aniso taps=8');
const fpIso = anisoFootprint(4, 0, 0, 4);
near(fpIso.anisoRatio, 1, 1e-9, '各向同性 ratio=1'); near(fpIso.lambda, 2, 1e-9, '各向同性 λ=2');
ok(anisoFootprint(100, 0, 0, 1, 16).taps === 16, 'aniso taps 上限钳制');

// ---------- 3) BC1 ----------
const pure = Array.from({ length: 16 }, () => [255, 0, 0]);
const pureDec = bc1DecodeBlock(bc1EncodeBlock(pure));
ok(pureDec.every(p => p[0] === 255 && p[1] === 0 && p[2] === 0), 'BC1 纯色(565可表示)无损');
// 平滑渐变块 PSNR
const grad = [];
for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++)
  grad.push([80 + (x + y) * 14, 90 + (x + y) * 10, 100 + (x + y) * 6]); // 沿对角平滑渐变（陡/二维渐变实测 18~28dB，见 notes）
const gradDec = bc1DecodeBlock(bc1EncodeBlock(grad));
const gPsnr = psnr(grad.flat(), gradDec.flatMap(p => p.slice(0, 3)));
console.log(`BC1 渐变块 PSNR=${gPsnr.toFixed(2)} dB`);
ok(gPsnr > 30, `BC1 渐变 PSNR>30dB: ${gPsnr.toFixed(2)}`);
// bypass：色相弯曲块（红→绿→蓝四角）线段模型必差，PSNR 显著低于渐变块
const hue = [];
for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++)
  hue.push(x < 2 && y < 2 ? [255, 0, 0] : x >= 2 && y < 2 ? [0, 255, 0] : x < 2 ? [0, 0, 255] : [255, 255, 0]);
const hueDec = bc1DecodeBlock(bc1EncodeBlock(hue));
const hPsnr = psnr(hue.flat(), hueDec.flatMap(p => p.slice(0, 3)));
console.log(`BC1 bypass 色相弯曲块 PSNR=${hPsnr.toFixed(2)} dB（线段模型失效）`);
ok(hPsnr < gPsnr - 8, 'BC1 bypass: 多色相块误差显著更大');
// 码率不变量
ok(bc1EncodeBlock(grad).length === 8, 'BC1 固定 8B/16px = 0.5B/px');

// ---------- 4) 绘制排序 ----------
let seed = 42; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const items = Array.from({ length: 200 }, (_, i) => ({
  id: i, pipeline: Math.floor(rnd() * 4), material: Math.floor(rnd() * 12),
  mesh: Math.floor(rnd() * 30), depth: rnd() * 100, transparent: i >= 180 }));
const shuffled = items.slice();
for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
const sorted = sortDrawItems(shuffled);
const cRand = countSwitches(shuffled), cSort = countSwitches(sorted);
console.log(`draw bypass: 随机序切换代价=${cRand.cost}(${cRand.switches}次) 排序后=${cSort.cost}(${cSort.switches}次)`);
ok(cSort.cost < cRand.cost * 0.4, '排序后状态切换代价严格且显著小于随机序');
// 透明正确性不变量：透明段严格 back-to-front 且在不透明之后
const tPart = sorted.filter(i => i.transparent);
ok(sorted.slice(-tPart.length).every(i => i.transparent), '透明段在尾部');
ok(tPart.every((v, i) => i === 0 || tPart[i - 1].depth >= v.depth), '透明 back-to-front');

// ---------- 5) frame graph ----------
const passes = [
  { name: 'shadow', reads: [], writes: ['shadowMap'] },
  { name: 'gbuffer', reads: [], writes: ['gAlbedo', 'gNormal', 'gDepth'] },
  { name: 'ssao', reads: ['gNormal', 'gDepth'], writes: ['ao'] },
  { name: 'lighting', reads: ['gAlbedo', 'gNormal', 'gDepth', 'shadowMap', 'ao'], writes: ['hdr'] },
  { name: 'bloom', reads: ['hdr'], writes: ['bloomTex'] },
  { name: 'tonemap', reads: ['hdr', 'bloomTex'], writes: ['ldr'] },
];
const fg = analyzeFrameGraph(passes);
ok(!fg.cyclic, 'frame graph 无环');
const posOf = name => fg.order.indexOf(passes.findIndex(p => p.name === name));
ok(posOf('shadow') < posOf('lighting') && posOf('gbuffer') < posOf('ssao') &&
   posOf('ssao') < posOf('lighting') && posOf('lighting') < posOf('tonemap'), '拓扑序满足依赖');
ok(fg.lifetimes.gDepth.first === posOf('gbuffer') && fg.lifetimes.gDepth.last === posOf('lighting'),
  `gDepth 生命周期区间正确 [${fg.lifetimes.gDepth.first},${fg.lifetimes.gDepth.last}]`);
// 环检测
const cyc = analyzeFrameGraph([
  { name: 'a', reads: ['y'], writes: ['x'] }, { name: 'b', reads: ['x'], writes: ['y'] }]);
ok(cyc.cyclic, 'frame graph 环检测');
// aliasing：ao 与 bloomTex 生命周期不交（ao 死于 lighting，bloom 生于其后）可共槽
const resources = [
  { name: 'shadowMap', size: 16, format: 'D32' }, { name: 'gAlbedo', size: 32, format: 'RGBA8' },
  { name: 'gNormal', size: 32, format: 'RGBA16F' }, { name: 'gDepth', size: 16, format: 'D32' },
  { name: 'ao', size: 8, format: 'R8' }, { name: 'hdr', size: 64, format: 'RGBA16F' },
  { name: 'bloomTex', size: 8, format: 'R8' }, { name: 'ldr', size: 32, format: 'RGBA8' }];
const al = aliasResources(resources, fg.lifetimes);
console.log(`framegraph bypass: 无alias峰值=${al.peakNaive}MB alias后=${al.peakAliased}MB 槽=${al.slots.map(s => s.occupants.join('+')).join(' | ')}`);
ok(al.peakAliased < al.peakNaive, 'aliasing 峰值内存严格小于无 alias');
// aliasing 合法性：同槽资源生命周期两两不交
for (const s of al.slots) for (let i = 0; i < s.occupants.length; i++)
  for (let j = i + 1; j < s.occupants.length; j++) {
    const A = fg.lifetimes[s.occupants[i]], B = fg.lifetimes[s.occupants[j]];
    ok(A.last < B.first || B.last < A.first, `alias 合法 ${s.occupants[i]}⊥${s.occupants[j]}`);
  }

console.log(`\nALL PASS: ${count} assertions`);
