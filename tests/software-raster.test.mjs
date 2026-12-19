// software-raster 纯函数核单测: node tests/software-raster.test.mjs
// 四类覆盖映射：确定性=同输入逐位一致；步长/帧率无关类比=画序无关(z-buffer)+视口子矩形分块与整帧逐位一致；守卫=非法输入抛错；数学不变量=面积/解析UV/雾端点/双线性纹素中心/广告牌手算混合。
// 约定提醒：正面=屏幕(y向下)有符号面积为正=视觉顺时针，逆时针=背面剔除。
import { perspectiveMatrix } from '../adapters/threejs/detail/render-kernels.js';
import * as R from '../adapters/threejs/detail/software-raster.js';

let pass = 0, fail = 0;
const ok = (n, c) => { c ? pass++ : (fail++, console.log('FAIL', n)); };
const near = (n, a, b, eps) => ok(n, Math.abs(a - b) <= eps);
const eqArr = (n, a, b) => ok(n, a.length === b.length && a.every((v, i) => v === b[i]));
const at = (fb, x, y) => { const o = (y * fb.w + x) * 4; return [fb.color[o], fb.color[o + 1], fb.color[o + 2]]; };
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const persp = () => perspectiveMatrix(Math.PI / 2, 1, 0.1, 100);
// Park–Miller LCG（教科书公式）驱动确定性网格
const lcg = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;

// ---------- 守卫：非法输入必须抛错 ----------
{
  const fb4 = R.createFramebuffer(4, 4);
  const tries = [
    () => R.createFramebuffer(0, 0),
    () => R.createFramebuffer(2.5, 4),
    () => R.createFramebuffer(4, NaN),
    () => R.projectPoint([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0], [0, 0, 1]),
    () => R.rasterizeTriangles(fb4, { positions: [0, 0, 0, 1, 1, 1] }, ID, {}),
    () => R.rasterizeTriangles(fb4, { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 9] }, ID, {}),
    () => R.rasterizeTriangles(fb4, { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0] }, ID, { near: 0 }),
    () => R.fogBlend([0, 0, 0], 0.5, { start: 1, end: 1 }),
    () => R.fogBlend([0, 0, 0], 0.5, { type: 'exp', density: 0 }),
    () => R.drawBillboards(fb4, [], new Array(16).fill(0), {}),
    () => R.drawBillboards(fb4, [{ pos: [0, 0, -1], size: 0 }], persp(), {}),
    () => R.drawBillboards(fb4, [], persp(), { sort: 'newest-first' }),
  ];
  let n = 0;
  for (const f of tries) try { f(); } catch (e) { n++; }
  ok('守卫: 尺寸/w=0/网格长度/索引越界/near/雾参/焦距/size/排序 非法全抛错', n === tries.length);
}
// ---------- 数学不变量：面积≈屏幕×½|det|（|det|=1.29 解析值）+ 背面剔除 + clear/toRGBA8/stats ----------
{
  const fwd = { positions: [-0.6, -0.5, 0, 0.1, 0.6, 0, 0.7, -0.3, 0], colors: [1, 0, 0, 1, 0, 0, 1, 0, 0] };
  const fb = R.createFramebuffer(128, 128);
  R.rasterizeTriangles(fb, fwd, ID, {});
  const expect = 128 * 128 * 1.29 / 8, s = R.stats(fb);
  near('面积: coveredPixels≈屏幕面积×½|det|，5% 容差', s.coveredPixels, expect, expect * 0.05);
  near('面积: meanDepth=0（identity 下 z=0）', s.meanDepth, 0, 1e-9);
  const p = fb.depth.findIndex(d => d < 1) * 4, px = R.toRGBA8(fb);
  eqArr('toRGBA8: 覆盖像素=(255,0,0,255) 线性钳位', [px[p], px[p + 1], px[p + 2], px[p + 3]], [255, 0, 0, 255]);
  const tiny = R.createFramebuffer(1, 1);
  tiny.color[0] = 5;
  ok('toRGBA8: 超界线性值钳 255，gamma 由调用方决定', R.toRGBA8(tiny)[0] === 255);
  const rev = { positions: [-0.6, -0.5, 0, 0.7, -0.3, 0, 0.1, 0.6, 0], colors: fwd.colors };
  const f2 = R.createFramebuffer(64, 64), f3 = R.createFramebuffer(64, 64);
  R.rasterizeTriangles(f2, rev, ID, {});
  R.rasterizeTriangles(f3, rev, ID, { cullBack: false });
  ok('背面: 视觉逆时针（屏幕负面积）剔除 covered=0', R.stats(f2).coveredPixels === 0);
  ok('背面: cullBack=false 时背面也画', R.stats(f3).coveredPixels > 500);
  R.clear(fb, { color: [0.1, 0.2, 0.5], depth: 0.5 });
  const q = R.toRGBA8(fb), s2 = R.stats(fb);
  ok('clear: 覆盖=全图 meanDepth=0.5 颜色 8bit 正确', s2.coveredPixels === 128 * 128 && s2.meanDepth === 0.5 && q[0] === 26 && q[1] === 51 && q[2] === 128);
}
// ---------- z-buffer：近者逐像素胜出 + 画序无关（确定性/顺序不变量） ----------
{
  const mk = (z, rgb) => ({ positions: [-1.5, -1.5, z, 0, 1.5, z, 1.5, -1.5, z], colors: [rgb, rgb, rgb].flat() });
  const f1 = R.createFramebuffer(64, 64), f2 = R.createFramebuffer(64, 64);
  R.rasterizeTriangles(f1, mk(0.4, [1, 0, 0]), ID, {});
  R.rasterizeTriangles(f1, mk(-0.5, [0, 0, 1]), ID, {});
  R.rasterizeTriangles(f2, mk(-0.5, [0, 0, 1]), ID, {});
  R.rasterizeTriangles(f2, mk(0.4, [1, 0, 0]), ID, {});
  eqArr('z-buffer: 不透明+深度写下画序无关，颜色逐位一致', [...f1.color], [...f2.color]);
  eqArr('z-buffer: 深度亦逐位一致', [...f1.depth], [...f2.depth]);
  eqArr('z-buffer: 重叠区近者胜（蓝 0,0,1）', at(f1, 32, 32), [0, 0, 1]);
}
// ---------- 透视校正：四边形拆两三角，接缝连续 + 中心解析 UV + 未校正负对照 ----------
// 几何解析：左近右远四边形(z -1.5..-4)，中心(0,0,-2.75)投影恰在对角线上，双线性真值 UV=0.5；屏幕重心仿射插值给 u≈0.727（偏差 0.227），透视校正精确还原。
{
  const mvp = persp(), W = 96;
  const quad = { positions: [-2, -2, -1.5, 2, -2, -4, 2, 2, -4, -2, 2, -1.5], indices: [0, 2, 1, 0, 3, 2], uvs: [0, 0, 1, 0, 1, 1, 0, 1] };
  const fbC = R.createFramebuffer(W, W), fbA = R.createFramebuffer(W, W);
  R.rasterizeTriangles(fbC, quad, mvp, {});
  R.rasterizeTriangles(fbA, quad, mvp, { perspCorrect: false });
  const half = (p3, uv) => R.rasterizeTriangles(R.createFramebuffer(W, W), { positions: p3, uvs: uv }, mvp, {});
  const b1 = half(quad.positions.slice(0, 3).concat(quad.positions.slice(6, 9), quad.positions.slice(3, 6)), [0, 0, 1, 1, 1, 0]);
  const b2 = half(quad.positions.slice(0, 3).concat(quad.positions.slice(9, 12), quad.positions.slice(6, 9)), [0, 0, 0, 1, 1, 1]);
  let seam = 0, seamA = 0, shared = 0;
  for (let i = 0; i < W * W; i++) {
    if (b1.depth[i] >= 1 || b2.depth[i] >= 1) continue;
    shared++;
    for (let k = 0; k < 3; k++) {
      seam = Math.max(seam, Math.abs(b1.color[i * 4 + k] - b2.color[i * 4 + k]), Math.abs(fbC.color[i * 4 + k] - b1.color[i * 4 + k]));
      seamA = Math.max(seamA, Math.abs(fbA.color[i * 4 + k] - b1.color[i * 4 + k]));
    }
  }
  ok('透视校正: 对角接缝处两三角形与整画一致 <2/255', shared >= 5 && seam < 2 / 255);
  ok('透视校正负对照: 未校正接缝偏差 >8/255 确实更差', seamA > 8 / 255);
  const c = R.projectPoint(mvp, [0, 0, -2.75], { w: W, h: W });
  const o = (Math.floor(c.sy) * W + Math.floor(c.sx)) * 4;
  near('透视校正: 中心像素 UV=解析双线性 0.5 (<0.02)', fbC.color[o], 0.5, 0.02);
  ok('透视校正负对照: 未校正中心偏差 >0.02', Math.abs(fbA.color[o] - 0.5) > 0.02);
}
// ---------- 背面剔除已并入面积块（同一三角形正反绕序对照） ----------
// ---------- 近平面：全 w<=near 整只丢弃；跨越者 Sutherland–Hodgman 裁剪后画出可见部分 ----------
{
  const mvp = persp();
  const f1 = R.createFramebuffer(64, 64), f2 = R.createFramebuffer(64, 64);
  R.rasterizeTriangles(f1, { positions: [2, 2, 2, -2, 2, 2, 0, -2, 2], colors: [1, 1, 0, 1, 1, 0, 1, 1, 0] }, mvp, {});
  ok('近平面: 相机后方（全 w<=near）整只丢弃', R.stats(f1).coveredPixels === 0);
  R.rasterizeTriangles(f2, { positions: [-8, 8, 0.5, 8, 8, 0.5, 0, 0, -3], colors: [0, 1, 0, 0, 1, 0, 0, 1, 0] }, mvp, {});
  const s2 = R.stats(f2).coveredPixels;
  ok('近平面: 跨越 near 裁剪后仍画出可见部分', s2 > 200 && s2 < 64 * 64);
  eqArr('近平面: 可见部分着色正确', at(f2, 32, 10), [0, 1, 0]);
  const vIn = R.projectPoint(mvp, [0.2, 0, -2]);
  const vOutX = R.projectPoint(mvp, [6, 0, -2]);
  const vBehind = R.projectPoint(mvp, [0, 0, 2]);
  ok('视锥: 界内 true / 出界与相机后方 false', R.insideFrustum(vIn) === true && R.insideFrustum(vOutX) === false && R.insideFrustum(vBehind) === false);
}
// ---------- 双线性采样：纹素中心=纹素值；clamp 寻址 ----------
{
  const rng = lcg(48807);
  const data = new Uint8ClampedArray(4 * 3 * 3);
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(rng() * 256);
  const tex = { w: 4, h: 3, data };
  const texel = (x, y) => { const o = (y * 4 + x) * 3; return [data[o] / 255, data[o + 1] / 255, data[o + 2] / 255]; };
  let bad = 0;
  for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) {
    const t = texel(i, j), u = (i + 0.5) / 4, v = (j + 0.5) / 3;
    if (R.sampleTexture(tex, u, v, 'nearest').some((x, k) => x !== t[k])) bad++;
    if (R.sampleTexture(tex, u, v, 'bilinear').some((x, k) => Math.abs(x - t[k]) > 1e-9)) bad++;
  }
  ok('采样: 最近邻与双线性在 12 个纹素中心都精确等于纹素值', bad === 0);
  eqArr('采样: clamp 寻址 nearest(-1,2)->纹素(0,2)', R.sampleTexture(tex, -1, 2, 'nearest'), texel(0, 2));
  eqArr('采样: clamp 寻址 bilinear(2,-1)->纹素(3,0)', R.sampleTexture(tex, 2, -1, 'bilinear'), texel(3, 0));
}
// ---------- rasterizeTextured 端到端：2×2 图案四边形，最近邻/双线性解析值 ----------
// 像素(32,31)中心(32.5,31.5) 恰落在对角线 v0->v2 上，UV=(0.5078125,0.5078125) 为精确 2 进小数
{
  const q = { positions: [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], indices: [0, 2, 1, 0, 3, 2], uvs: [0, 0, 1, 0, 1, 1, 0, 1] };
  const tex = { w: 2, h: 2, data: new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255, 0, 255, 255, 255]) };
  const f1 = R.createFramebuffer(64, 64), f2 = R.createFramebuffer(64, 64);
  R.rasterizeTextured(f1, q, tex, ID, {});
  R.rasterizeTextured(f2, q, tex, ID, { filter: 'bilinear' });
  eqArr('贴图: 最近邻四边形对角线像素=白纹素(1,1)', at(f1, 32, 31), [1, 1, 1]);
  const u = 33 / 64;
  near('贴图: 双线性解析 r=u', at(f2, 32, 31)[0], u, 1e-9);
  near('贴图: 双线性解析 b=u²', at(f2, 32, 31)[2], u * u, 1e-9);
}
// ---------- 广告牌：深度排序（远先画）+ alpha 混合手算一致 + 输入序无关 + depthTest ----------
{
  const far = { pos: [0, 0, -0.3], size: 0.8, color: [1, 0, 0], alpha: 1 };
  const nearB = { pos: [0, 0, -0.2], size: 0.2, color: [0, 0, 1], alpha: 0.5 };
  const f1 = R.createFramebuffer(64, 64), f2 = R.createFramebuffer(64, 64);
  R.drawBillboards(f1, [nearB, far], persp(), {});
  R.drawBillboards(f2, [far, nearB], persp(), {});
  eqArr('广告牌: 输入序无关，back-to-front 排序逐位一致', [...f1.color], [...f2.color]);
  eqArr('广告牌: 中心=0.5·蓝+0.5·红（手算）', at(f1, 32, 32), [0.5, 0, 0.5]);
  eqArr('广告牌: 外圈只剩远者纯红（近者屏幕更小）', at(f1, 52, 32), [1, 0, 0]);
  const f3 = R.createFramebuffer(64, 64);
  R.rasterizeTriangles(f3, { positions: [-1, -1, -0.25, 0, 1, -0.25, 1, -1, -0.25], colors: [0, 1, 0, 0, 1, 0, 0, 1, 0] }, persp(), {});
  R.drawBillboards(f3, [{ pos: [0, 0, -0.5], size: 0.6, color: [1, 0, 0], alpha: 1 }], persp(), { depthTest: true });
  ok('广告牌: depthTest=true 时更远者被近三角形遮挡', at(f3, 32, 32)[1] === 1);
}
// ---------- 雾：端点精确 + 中点线性 + exp 单调 ----------
{
  const c0 = [0.2, 0.4, 0.6], fog = [1, 0.5, 0], opts = { color: fog, start: 2, end: 10 };
  eqArr('雾: depth=start 原色不变', R.fogBlend(c0, 2, opts), c0);
  eqArr('雾: depth=end 全雾色', R.fogBlend(c0, 10, opts), fog);
  ok('雾: 中点=0.5 混合（线性 RGB）', R.fogBlend(c0, 6, opts).every((v, i) => Math.abs(v - (c0[i] + fog[i]) / 2) <= 1e-12));
  let mono = true, prev = -1;
  for (let d = 0; d <= 12; d += 1.5) {
    const f0 = R.fogBlend(c0, d, opts)[0];
    mono = mono && f0 >= prev - 1e-12;
    prev = f0;
  }
  ok('雾: 雾量随深度单调不减（含 clamp 端点）', mono);
  eqArr('雾: exp depth=0 原色', R.fogBlend(c0, 0, { type: 'exp', density: 1 }), c0);
  near('雾: exp 深雾收敛到雾色', R.fogBlend(c0, 50, { type: 'exp', density: 1 })[0], 1, 1e-12);
}
// ---------- 确定性（逐位）+ 性能 sanity + 视口子矩形等价（分块渲染不变量） ----------
{
  const rng = lcg(2026);
  const positions = new Float32Array(2000 * 9), colors = new Float32Array(2000 * 9);
  for (let t = 0; t < 2000; t++) {
    const c = [rng() * 1.6 - 0.8, rng() * 1.6 - 0.8, rng() * 1.8 - 0.9], r = 0.02 + rng() * 0.13;
    for (let k = 0; k < 9; k++) {
      positions[t * 9 + k] = c[k % 3] + (rng() * 2 - 1) * r;
      colors[t * 9 + k] = rng();
    }
  }
  const f1 = R.createFramebuffer(256, 256), f2 = R.createFramebuffer(256, 256);
  const t0 = performance.now();
  R.rasterizeTriangles(f1, { positions, colors }, ID, {});
  const ms = performance.now() - t0;
  if (ms >= 200) console.warn(`PERF WARN: 2000 tris @256² 耗时 ${ms.toFixed(1)}ms（>200ms，仅警告不判 FAIL）`);
  R.rasterizeTriangles(f2, { positions, colors }, ID, {});
  eqArr('确定性: 同输入两次光栅化颜色逐位一致', [...f1.color], [...f2.color]);
  eqArr('确定性: 深度逐位一致', [...f1.depth], [...f2.depth]);
  console.log(`perf: 2000 tris @256² = ${ms.toFixed(1)}ms, covered=${R.stats(f1).coveredPixels}`);
  const tri = { positions: [-0.9, -0.8, 0, 0.05, 0.9, 0, 0.8, -0.4, 0], colors: [1, 0.5, 0, 1, 0.5, 0, 1, 0.5, 0] };
  const full = R.createFramebuffer(64, 64), tile = R.createFramebuffer(64, 64);
  R.rasterizeTriangles(full, tri, ID, {});
  R.rasterizeTriangles(tile, tri, ID, { viewport: { x: 20, y: 12, w: 16, h: 14 } });
  let same = true;
  for (let y = 0; y < 64 && same; y++) for (let x = 0; x < 64; x++) {
    const inRect = x >= 20 && x < 36 && y >= 12 && y < 26;
    if (inRect ? (at(full, x, y).join() !== at(tile, x, y).join()) : (tile.depth[y * 64 + x] !== 1)) { same = false; break; }
  }
  ok('视口: 子矩形分块渲染与整帧该区域逐位一致，矩形外不被触碰', same);
}
console.log(`software-raster: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
