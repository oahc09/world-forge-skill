// coverage-batch-a 直引单测: node tests/coverage-batch-a.test.mjs
// 批次A十件无直引补测(detail/):building-parts/caustics/composition-anchor/
// contact-realism/density-budget/feather-layer/instance-gradient/jellyfish/
// pattern-texture/perf-budget。纯核断言:解析值/不变量/边界/负对照;
// THREE 依赖用最小 stub 只验几何/材质接口契约,不验渲染效果(PARTIAL)。
import { PARTS, completeness, openingRatio, roofPitch, streetVariation }
  from '../adapters/threejs/detail/building-parts.js';
import { causticValue, causticAt, causticRGBA, CAUSTIC_GLSL,
  injectCaustics, setCausticTime }
  from '../adapters/threejs/detail/caustics.js';
import { compareDirections, frameSubject, ANCHORS, anchorError, horizonVerdict, subjectShareVerdict,
  marginVerdict, balanceVerdict, compositionVerdict, clamp }
  from '../adapters/threejs/detail/composition-anchor.js';
import { contactGap, contactShadow, supportCheck, groundBand }
  from '../adapters/threejs/detail/contact-realism.js';
import { detailTier, TIER_BUDGET, partBudget, allocateBudget, densityVerdict, collectDensity }
  from '../adapters/threejs/detail/density-budget.js';
import { featherLayout, bodyFeathers, featherGeometry, overlapRatio }
  from '../adapters/threejs/detail/feather-layer.js';
import { scatterGradient, gradientRatio, fillInstances }
  from '../adapters/threejs/detail/instance-gradient.js';
import { bellGeometry, bellMaterial, organMaterial, ribbonGeometry,
  ribbonMaterial } from '../adapters/threejs/detail/jellyfish.js';
import { PATTERN, patternRGBA, patternTexture }
  from '../adapters/threejs/detail/pattern-texture.js';
import { PERF_TIERS, textureMB, perfVerdict, DEGRADE_LADDER, degradePlan,
  drawCallEstimate } from '../adapters/threejs/detail/perf-budget.js';

let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- 最小 THREE stub(几何/材质接口契约,非渲染) ----
class Float32BufferAttribute {
  constructor(array, itemSize) {
    this.array = array; this.itemSize = itemSize;
    this.count = array.length / itemSize;
  }
}
class BufferGeometry {
  constructor() { this.attributes = {}; this.index = null; this.normalsComputed = false; }
  setAttribute(name, attr) { this.attributes[name] = attr; return this; }
  setIndex(idx) { this.index = idx; return this; }
  computeVertexNormals() { this.normalsComputed = true; }
}
class ShaderMaterial { constructor(opts) { Object.assign(this, opts); } }
class Color {
  constructor(hex) { this.hex = hex; this.mul = 1; }
  clone() { const c = new Color(this.hex); c.mul = this.mul; return c; }
  multiplyScalar(s) { this.mul *= s; return this; }
}
class Vector3 {
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  setScalar(s) { return this.set(s, s, s); }
}
class Euler { set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
class Quaternion { setFromEuler(e) { this.euler = { ...e }; return this; } }
class Matrix4 {
  compose(v, q, s) {
    this.pos = { x: v.x, y: v.y, z: v.z };
    this.rotY = q.euler ? q.euler.y : 0; this.scale = s.x; return this;
  }
}
class CanvasTexture {
  constructor(canvas) {
    this.canvas = canvas;
    this.repeat = { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } };
  }
}
const THREE = {
  Float32BufferAttribute, BufferGeometry, ShaderMaterial, Color, Vector3,
  Euler, Quaternion, Matrix4, CanvasTexture,
  DoubleSide: 'DoubleSide', RepeatWrapping: 'RepeatWrapping',
  SRGBColorSpace: 'srgb',
};

// ================= building-parts =================
{
  ok('PARTS 10 unique', PARTS.length === 10 && new Set(PARTS).size === 10);
  const full = completeness(PARTS);
  ok('completeness full', full.have === 10 && full.of === 10
    && full.missing.length === 0 && full.verdict === 'COMPLETE');
  const none = completeness([]);
  ok('completeness empty=FLAT', none.have === 0 && none.verdict === 'FLAT'
    && eq(none.missing, PARTS));
  // 边界:缺3=THIN,缺4=FLAT
  ok('completeness miss3 THIN', completeness(PARTS.slice(3)).verdict === 'THIN');
  ok('completeness miss4 FLAT', completeness(PARTS.slice(4)).verdict === 'FLAT');
  ok('completeness extra unknown ignored',
    completeness([...PARTS, 'helipad']).verdict === 'COMPLETE');
  // 开洞比边界含端点
  ok('opening house lo/hi OK', openingRatio(15, 100).verdict === 'OK'
    && openingRatio(35, 100).verdict === 'OK');
  ok('opening house bunker/glassbox', openingRatio(14, 100).verdict === 'BUNKER'
    && openingRatio(36, 100).verdict === 'GLASSBOX'
    && openingRatio(0, 100).verdict === 'BUNKER');
  ok('opening shop band', openingRatio(40, 100, 'shop').verdict === 'OK'
    && openingRatio(70, 100, 'shop').verdict === 'OK'
    && openingRatio(25, 100, 'shop').verdict === 'BUNKER');
  ok('opening ratio rounded 3dp', openingRatio(1, 3).ratio === 0.333);
  // 屋面坡度
  ok('roof flat declare (snow too)', roofPitch(0).verdict === 'FLAT_DECLARE'
    && roofPitch(0, true).verdict === 'FLAT_DECLARE');
  ok('roof shallow<20', roofPitch(19.9).verdict === 'TOO_SHALLOW');
  ok('roof 20 ok / snow load', roofPitch(20).verdict === 'OK'
    && roofPitch(20, true).verdict === 'SNOW_LOAD'
    && roofPitch(34.9, true).verdict === 'SNOW_LOAD');
  ok('roof 35 snow ok, 45 ok', roofPitch(35, true).verdict === 'OK'
    && roofPitch(45).verdict === 'OK');
  // 街道变体:负对照全同=复制粘贴
  const same = { h: 3, color: 'a', roof: 'x', openings: 2 };
  ok('street identical COPY_PASTE',
    streetVariation([same, { ...same }, { ...same }]).verdict === 'COPY_PASTE');
  ok('street 2 axes still COPY_PASTE', streetVariation([
    same, { ...same, h: 4, color: 'b' }]).verdict === 'COPY_PASTE');
  const varied = streetVariation([same, { h: 4, color: 'b', roof: 'y', openings: 2 }]);
  ok('street 3 axes OK', varied.verdict === 'OK' && varied.variedAxes.length === 3);
  ok('street empty COPY_PASTE', streetVariation([]).verdict === 'COPY_PASTE');
}

// ================= caustics =================
{
  let mn = 9, mx = -9, sum = 0; const N = 24;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = causticValue(x / N, y / N, 0.3);
    mn = Math.min(mn, v); mx = Math.max(mx, v); sum += v;
  }
  ok('caustic range [0,1.5]', mn >= 0 && mx <= 1.5);
  ok('caustic bright web exists + mean sane', mx > 0.8
    && sum / (N * N) > 0.1 && sum / (N * N) < 0.6);
  ok('caustic deterministic', causticValue(0.3, 0.4, 1) === causticValue(0.3, 0.4, 1));
  ok('caustic time moves pattern', [0.1, 0.3, 0.5, 0.7].some(u =>
    causticValue(u, 0.4, 0) !== causticValue(u, 0.4, 2)));
  // sharp↑亮网变细→均值单调降(负对照:钝化=糊光斑)
  const mean = o => { let s = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++)
      s += causticValue(x / N, y / N, 0.3, o);
    return s / (N * N); };
  ok('caustic sharp thins web', mean({ sharp: 4 }) > mean({ sharp: 14 })
    && mean({ sharp: 14 }) > mean({ sharp: 40 }));
  // 深度衰减解析比 exp(-1.8Δdepth)(同 u/v/t/sun)
  const shallow = causticAt(0.3, 0.4, 1, { depth: 0 });
  const deep = causticAt(0.3, 0.4, 1, { depth: 2 });
  ok('causticAt depth ratio exp(-3.6)', shallow > 0
    && near(deep / shallow, Math.exp(-3.6), 1e-12));
  ok('causticAt abyss ~0', causticAt(0.3, 0.4, 1, { depth: 20 }) < 1e-12);
  // u=0 时 sunElev 的 u 压缩不生效,纯剩 (0.35+0.65e) 因子比
  const sun0 = causticAt(0, 0.4, 1, { depth: 0, sunElev: 0 });
  const sun1 = causticAt(0, 0.4, 1, { depth: 0, sunElev: 1 });
  ok('causticAt sun factor ratio 1/0.35', sun0 > 0 && near(sun1 / sun0, 1 / 0.35, 1e-12));
  // RGBA 贴图
  const rgba = causticRGBA(16, 0);
  ok('causticRGBA size/alpha', rgba.length === 16 * 16 * 4
    && rgba.every((v, i) => i % 4 !== 3 || v === 255));
  ok('causticRGBA warm channel order R>=G>=B, has light',
    rgba.some((v, i) => i % 4 === 0 && v > 50)
    && [...Array(256)].every((_, p) =>
      rgba[p * 4] >= rgba[p * 4 + 1] && rgba[p * 4 + 1] >= rgba[p * 4 + 2]));
  ok('causticRGBA deterministic', eq([...causticRGBA(8, 1)], [...causticRGBA(8, 1)]));
  // GLSL 与 JS 同源常数同步(127.1/311.7 hash,6/14 主层,10.2=6*1.7,16.8=14*1.2)
  ok('CAUSTIC_GLSL constants sync JS', ['127.1', '311.7', '43758.5453',
    'causticEdge(uv,6.0,t)*14.0', '10.2', '16.8', '0.42']
    .every(s => CAUSTIC_GLSL.includes(s)));
  // 注入:stub material + shader 锚点
  const mat = { userData: {} };
  setCausticTime(mat, 5); // 编译前无 shader:不抛
  ok('inject returns material + needsUpdate',
    injectCaustics(mat, { amp: 0.5, scale: 0.1 }) === mat && mat.needsUpdate === true);
  const sh = { uniforms: {},
    vertexShader: '#include <worldpos_vertex>\nvoid main(){}',
    fragmentShader: '#include <emissivemap_fragment>\nvoid main(){}' };
  mat.onBeforeCompile(sh);
  ok('inject uniforms amp/time', sh.uniforms.uCausticAmp.value === 0.5
    && sh.uniforms.uCausticT.value === 0 && mat.userData.causticShader === sh);
  ok('inject vertex world pos varying',
    sh.vertexShader.includes('varying vec3 vCausticW;')
    && sh.vertexShader.includes('vCausticW=(modelMatrix*vec4(transformed,1.0)).xyz;'));
  ok('inject fragment emissive web w/ scale',
    sh.fragmentShader.includes('totalEmissiveRadiance+=')
    && sh.fragmentShader.includes('causticWeb(vCausticW.xz*0.1,uCausticT)*uCausticAmp'));
  setCausticTime(mat, 3.25);
  ok('setCausticTime after compile', sh.uniforms.uCausticT.value === 3.25);
  // 负对照:shader 无锚点→replace 落空,不注入 emissive 行
  const mat2 = { userData: {} }; injectCaustics(mat2);
  const sh2 = { uniforms: {}, vertexShader: 'void main(){}',
    fragmentShader: 'void main(){}' };
  mat2.onBeforeCompile(sh2);
  ok('inject no-anchor no emissive line',
    !sh2.fragmentShader.includes('totalEmissiveRadiance+='));
}

// ================= composition-anchor =================
{
  const a={id:'a',scale:'medium',view:'wide',layout:'line',count:'single',style:'PBR',technique:'sun'};
  const b={...a,id:'b',palette:'blue'};
  ok('换色不算新方向',!compareDirections([a,b]).distinct);
  const c={...b,view:'low',layout:'ring'};
  ok('仅两轴仍同质',!compareDirections([a,c]).distinct);
  ok('三轴差异',compareDirections([a,{...c,count:'group'}]).distinct);
  for(const aspect of [390/844,1,1.6]){
    const p=frameSubject({aspect,radius:1.6,anchor:[.15,.42]});
    ok('保守球投影不裁切 '+aspect,p.margin.margin>=.06&&p.distance>1.6);
  }
}
{
  ok('ANCHORS counts', ANCHORS.thirds.length === 4
    && ANCHORS.golden.length === 4 && ANCHORS.center.length === 1);
  const on = anchorError(1 / 3, 2 / 3);
  ok('anchor exact ON_ANCHOR err0', on.error === 0 && on.verdict === 'ON_ANCHOR'
    && eq(on.anchor, [1 / 3, 2 / 3]));
  // 角落到最近三分点: hypot(1/3,1/3)/√2 = 1/3
  const corner = anchorError(0, 0);
  ok('anchor corner err=1/3 DRIFT', near(corner.error, 1 / 3, 1e-4)
    && corner.verdict === 'DRIFT');
  const nearPt = anchorError(1 / 3 + 0.106, 1 / 3 + 0.106);
  ok('anchor NEAR band', nearPt.verdict === 'NEAR'
    && near(nearPt.error, 0.106, 2e-3));
  ok('anchor golden system', anchorError(0.618, 0.382, 'golden').error === 0);
  ok('anchor unknown system falls back thirds',
    anchorError(1 / 3, 1 / 3, 'bogus').error === 0);
  ok('anchor center system', anchorError(0.5, 0.5, 'center').verdict === 'ON_ANCHOR'
    && anchorError(0, 0, 'center').verdict === 'DRIFT');
  // 地平线
  ok('horizon split band inclusive', horizonVerdict(0.45).verdict === 'SPLIT_HALF'
    && horizonVerdict(0.55).verdict === 'SPLIT_HALF'
    && horizonVerdict(0.449).verdict === 'OK'
    && horizonVerdict(0.551).verdict === 'OK');
  ok('horizon suggest direction', horizonVerdict(0.48).suggest === 0.38
    && horizonVerdict(0.52).suggest === 0.62
    && horizonVerdict(0.35).suggest === 0.35);
  ok('horizon declared center overrides',
    horizonVerdict(0.5, { allowCenter: true }).verdict === 'DECLARED_CENTER');
  // 主体占比边界
  ok('share bands', subjectShareVerdict(0.149).verdict === 'LOST'
    && subjectShareVerdict(0.15).verdict === 'MARGINAL'
    && subjectShareVerdict(0.4).verdict === 'OK'
    && subjectShareVerdict(0.8).verdict === 'OK'
    && subjectShareVerdict(0.92).verdict === 'MARGINAL'
    && subjectShareVerdict(0.921).verdict === 'SUFFOCATED');
  // 安全边距
  ok('margin 4% OK boundary',
    marginVerdict({ x0: 0.04, y0: 0.1, x1: 0.9, y1: 0.9 }).verdict === 'OK');
  ok('margin tight/cropped',
    marginVerdict({ x0: 0, y0: 0.1, x1: 0.9, y1: 0.9 }).verdict === 'TIGHT'
    && marginVerdict({ x0: -0.01, y0: 0.1, x1: 0.9, y1: 0.9 }).verdict === 'CROPPED'
    && marginVerdict({ x0: 0.1, y0: 0.1, x1: 1.02, y1: 0.9 }).margin === -0.02);
  ok('margin bleed declared overrides cropped',
    marginVerdict({ x0: -0.05, y0: 0, x1: 1, y1: 1 }, { bleed: true })
      .verdict === 'DECLARED_BLEED');
  // 视觉重量
  ok('balance empty', balanceVerdict([]).verdict === 'EMPTY'
    && balanceVerdict([{ x: 0.5, y: 0.5, w: 0 }]).verdict === 'EMPTY');
  const sym = balanceVerdict([{ x: 0, y: 0.5, w: 1 }, { x: 1, y: 0.5, w: 1 }]);
  ok('balance symmetric center', sym.cx === 0.5 && sym.offset === 0
    && sym.verdict === 'BALANCED');
  const weighted = balanceVerdict([{ x: 0, y: 0, w: 3 }, { x: 1, y: 1, w: 1 }]);
  ok('balance weighted centroid analytic', weighted.cx === 0.25
    && weighted.cy === 0.25 && near(weighted.offset, Math.SQRT1_2 / 2, 1e-3)
    && weighted.verdict === 'IMBALANCED');
  // 总判:任一硬伤 FAIL,不取平均(逐项负对照)
  const good = { cx: 1 / 3, cy: 1 / 3, share: 0.6, horizonY: 0.35,
    bbox: { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.9 } };
  ok('composition PASS', compositionVerdict(good).verdict === 'PASS');
  ok('composition optional horizon/bbox null PASS',
    compositionVerdict({ cx: 1 / 3, cy: 1 / 3, share: 0.6 }).verdict === 'PASS');
  ok('composition FAIL drift only',
    compositionVerdict({ ...good, cx: 0, cy: 0 }).verdict === 'FAIL');
  ok('composition FAIL split only',
    compositionVerdict({ ...good, horizonY: 0.5 }).verdict === 'FAIL');
  ok('composition FAIL lost only',
    compositionVerdict({ ...good, share: 0.1 }).verdict === 'FAIL');
  ok('composition FAIL cropped only', compositionVerdict(
    { ...good, bbox: { x0: -0.02, y0: 0.1, x1: 0.9, y1: 0.9 } }).verdict === 'FAIL');
  ok('clamp export', clamp(2, 0, 1) === 1 && clamp(-1, 0, 1) === 0
    && clamp(0.5, 0, 1) === 0.5);
}

// ================= contact-realism =================
{
  ok('gap boundaries strict', contactGap(-0.005).verdict === 'CONTACT'
    && contactGap(-0.0051).verdict === 'PENETRATE'
    && contactGap(0.01).verdict === 'CONTACT'
    && contactGap(0.0101).verdict === 'FLOATING'
    && contactGap(0).verdict === 'CONTACT');
  ok('gap scale normalized', contactGap(0.02, 2).verdict === 'CONTACT'
    && contactGap(0.02, 1).verdict === 'FLOATING'
    && contactGap(-0.02, 4).verdict === 'CONTACT');
  ok('gap echo rounded', contactGap(0.123456).gap === 0.1235);
  const s0 = contactShadow(0), s1 = contactShadow(1), sFar = contactShadow(100);
  ok('shadow ground exact', s0.radius === 0.5 && s0.strength === 0.85
    && s0.softness === 0);
  ok('shadow spreads+weakens with height', s1.radius === 1.75
    && s1.strength === 0.121 && s1.softness === 2.5
    && sFar.radius > s1.radius && sFar.strength < s1.strength
    && sFar.strength >= 0);
  ok('shadow radius param scales', contactShadow(0, 2).radius === 2);
  // 支撑
  ok('support <3 unstable', supportCheck([[0, 0], [1, 0]], [0.5, 0]).verdict
    === 'UNSTABLE');
  const square = [[0, 0], [1, 0], [0, 1], [1, 1]];
  ok('support center stable', supportCheck(square, [0.5, 0.5]).verdict === 'STABLE');
  ok('support outside tip', supportCheck(square, [1.5, 0.5]).verdict === 'TIP'
    && supportCheck(square, [0.5, -0.1]).verdict === 'TIP');
  // 内缩 10% 边界:恰在内缩线上 strict 不算内
  ok('support inset boundary strict', supportCheck(square, [0.1, 0.5]).verdict === 'TIP'
    && supportCheck(square, [0.11, 0.5]).verdict === 'STABLE');
  // 接触带
  ok('groundBand ground max', eq(groundBand(0), { darken: 0.35, roughDelta: 0.2 }));
  ok('groundBand half', eq(groundBand(0.125), { darken: 0.175, roughDelta: 0.1 }));
  ok('groundBand above band zero', eq(groundBand(0.25), { darken: 0, roughDelta: 0 })
    && eq(groundBand(2), { darken: 0, roughDelta: 0 }));
  ok('groundBand monotonic in band',
    groundBand(0.05).darken > groundBand(0.15).darken
    && groundBand(0.15).darken > groundBand(0.24).darken);
  ok('groundBand custom height', groundBand(0.5, 1).darken === 0.175);
}

// ================= density-budget =================
{
  ok('tier hero thresholds', detailTier({ screenShare: 0.25, dist: 100 }) === 'hero'
    && detailTier({ screenShare: 0.01, dist: 7.99 }) === 'hero'
    && detailTier({ screenShare: 0.01, dist: 100, hero: true }) === 'hero');
  ok('tier mid thresholds', detailTier({ screenShare: 0.06, dist: 100 }) === 'mid'
    && detailTier({ screenShare: 0.01, dist: 29.9 }) === 'mid'
    && detailTier({ screenShare: 0.24, dist: 8 }) === 'mid');
  ok('tier far', detailTier({ screenShare: 0.059, dist: 30 }) === 'far'
    && detailTier() === 'mid'); // 默认 share.1/dist20
  ok('TIER_BUDGET monotonic hero>mid>far',
    ['tris', 'tex', 'parts', 'smallPerM2', 'detail'].every(k =>
      TIER_BUDGET.hero[k] > TIER_BUDGET.mid[k]
      && TIER_BUDGET.mid[k] > TIER_BUDGET.far[k]));
  // 锚点:share=.25,dist=18 → scale=1,预算原样
  const anchor = partBudget({ screenShare: 0.25, dist: 18 });
  ok('partBudget anchor scale=1 verbatim', anchor.tier === 'hero'
    && anchor.tris === 60000 && anchor.tex === 512 && anchor.parts === 24
    && anchor.smallParts === 40 && anchor.detail === 2);
  const far = partBudget({ screenShare: 0.01, dist: 100 });
  ok('partBudget far floors', far.tier === 'far' && far.tex === 128
    && far.parts >= 2 && far.tris < TIER_BUDGET.far.tris);
  ok('partBudget tris cap 1.25x tier',
    partBudget({ screenShare: 1, dist: 1 }).tris <= 60000 * 1.25);
  ok('partBudget share monotonic', partBudget({ screenShare: 0.3, dist: 20 }).tris
    > partBudget({ screenShare: 0.1, dist: 20 }).tris);
  ok('partBudget surface scales smallParts',
    partBudget({ screenShare: 0.25, dist: 18, surfaceM2: 3 }).smallParts === 120);
  // 全场分配
  const items = [{ name: 'hero1', screenShare: 0.25, dist: 18 },
    { name: 'mid1', screenShare: 0.1, dist: 20 }];
  const sum = items.reduce((s, it) => s + partBudget(it).tris, 0);
  const under = allocateBudget(items, sum * 2);
  ok('allocate under cap unchanged PASS', under.verdict === 'PASS'
    && under.totalTris === sum && under.rows[0].name === 'hero1');
  const squeezed = allocateBudget(items, Math.round(sum * 0.9));
  ok('allocate moderate squeeze fits PASS', squeezed.verdict === 'PASS'
    && squeezed.totalTris <= squeezed.cap * 1.05
    && squeezed.rows.every((r, i) => r.tris < partBudget(items[i]).tris));
  // 负对照:hero 保底 60% 使极端 cap 必超,verdict 如实 OVER 不掩盖
  const extreme = allocateBudget([items[0]], 1000);
  ok('allocate hero floor extreme cap OVER honest', extreme.verdict === 'OVER'
    && extreme.rows[0].tris === Math.round(60000 * 0.6));
  ok('allocate empty PASS zero', allocateBudget([], 100).totalTris === 0
    && allocateBudget([], 100).verdict === 'PASS');
  // 密度自查边界
  const measured=collectDensity({renderer:{info:{render:{triangles:42}}},trisCap:100,
    groups:[{root:{traverseVisible:visit=>visit({isMesh:true,isInstancedMesh:true,count:3,
      userData:{partCount:2}})},name:'fixture',isSmall:()=>true,budgetParts:6,budgetSmall:6}]});
  ok('merged instance counts; no fake UV or scatter',measured.parts[0].smallParts===6
    && measured.tris===42 && !('gradientRatio' in measured) && !('seamRatio' in measured));
  const budget = { parts: 10, smallParts: 10 };
  ok('density boundaries', densityVerdict({ parts: 7, smallParts: 7 }, budget)
      .verdict === 'PASS'
    && densityVerdict({ parts: 6.9, smallParts: 10 }, budget).verdict === 'SPARSE'
    && densityVerdict({ parts: 25, smallParts: 25 }, budget).verdict === 'PASS'
    && densityVerdict({ parts: 26, smallParts: 26 }, budget).verdict === 'NOISY');
  ok('density min ratio governs',
    densityVerdict({ parts: 30, smallParts: 5 }, budget).ratio === 0.5);
  ok('density missing smallParts falls back parts ratio',
    densityVerdict({ parts: 10 }, budget).verdict === 'PASS');
}

// ================= feather-layer =================
{
  const lay = featherLayout();
  ok('featherLayout count rows*cols', lay.length === 5 * 14);
  ok('featherLayout deterministic seed', eq(featherLayout(), lay)
    && !eq(featherLayout({ seed: 2 }), lay));
  ok('featherLayout bounds span/chord', lay.every(f =>
    f.x >= 0 && f.x <= 1.6 && f.y <= 0 && f.y >= -0.55));
  ok('featherLayout width analytic', lay.every(f => f.wid === 0.143));
  // 上行 z 高压下行根
  const rowZ = r => lay.find(f => f.row === r).z;
  ok('featherLayout z stack order', rowZ(0) > rowZ(2) && rowZ(2) > rowZ(4));
  // 后缘飞羽更长 + 后掠角更负(行均值,抖动 ±8% 不翻盘)
  const rowMean = (r, k) => lay.filter(f => f.row === r)
    .reduce((s, f) => s + f[k], 0) / 14;
  ok('featherLayout primaries longer rear', rowMean(4, 'len') > rowMean(0, 'len') * 1.4);
  ok('featherLayout sweep increases rear', rowMean(4, 'rotZ') < rowMean(0, 'rotZ') - 0.2);
  ok('featherLayout custom grid', featherLayout({ rows: 2, cols: 3 }).length === 6);
  // 身羽
  const body = bodyFeathers({ count: 300, seed: 7 });
  ok('bodyFeathers count exact', body.length === 300
    && bodyFeathers({ count: 0 }).length === 0);
  ok('bodyFeathers ranges', body.every(f => f.theta >= 0 && f.theta <= Math.PI * 2
    && f.phi >= 0 && f.phi <= Math.PI && f.len >= 0.05 && f.len <= 0.085
    && f.shade >= 0.9 && f.shade <= 1.08));
  ok('bodyFeathers deterministic', eq(bodyFeathers({ count: 300, seed: 7 }), body));
  // 胸密背疏:breastBoost 抬高前胸占比(固定种子统计)
  const breastFrac = bb => { const b = bodyFeathers(
      { count: 1500, seed: 7, breastBoost: bb });
    const fr = pred => b.filter(pred).length / b.length;
    return [fr(f => Math.sin(f.phi) * Math.cos(f.theta) > 0.3),
      fr(f => Math.sin(f.phi) * Math.cos(f.theta) < -0.3)]; };
  const [bf, bk] = breastFrac(1.6), [bf0] = breastFrac(0);
  ok('bodyFeathers breast denser than back', bf > bk + 0.15 && bf > bf0);
  // 羽片几何 stub 契约
  const g = featherGeometry(THREE, 0.16, 0.045);
  const pos = g.attributes.position.array;
  ok('featherGeometry verts/index/uv', g.attributes.position.count === 21
    && g.index.length === 72 && g.attributes.uv.count === 21
    && g.normalsComputed === true);
  ok('featherGeometry root narrow + spine raised',
    near(pos[0], 0, 1e-12) && near(pos[6], 0, 1e-12)
    && near(pos[5], 0.045 * 0.18, 1e-12));
  const tip = pos.slice(-9);
  ok('featherGeometry tip at len, width closes',
    tip.every((_, i) => i % 3 !== 1 || near(tip[i], 0.16, 1e-12))
    && Math.abs(tip[0]) < 1e-9 && Math.abs(tip[6]) < 1e-9);
  ok('featherGeometry spine ridge descends to tip',
    pos[5] > pos[14] && pos[14] > pos[59]);
  // 叠压审计解析 + 默认布局落目标带 0.3-0.6
  const syn = overlapRatio(Array(5).fill({ len: 0.275 }), 0.55, 5);
  ok('overlapRatio analytic 0.5', syn.avgLen === 0.275 && syn.ratio === 0.5);
  const def = overlapRatio(lay);
  ok('overlapRatio default in 0.3..0.6', def.ratio >= 0.3 && def.ratio <= 0.6);
  ok('overlapRatio short feathers negative (gap)',
    overlapRatio([{ len: 0.05 }], 0.55, 5).ratio < 0);
}

// ================= instance-gradient =================
{
  const pts = scatterGradient();
  ok('scatter count default 500', pts.length === 500);
  ok('scatter deterministic seed', eq(scatterGradient(), pts)
    && !eq(scatterGradient({ seed: 2, count: 50 }),
      scatterGradient({ seed: 1, count: 50 })));
  ok('scatter inside rect', pts.every(p =>
    Math.abs(p.x) <= 20 && Math.abs(p.z) <= 20));
  ok('scatter scale/tint/rot ranges', pts.every(p =>
    p.scale >= 0.8 && p.scale <= 1.25 * 1.25 + 0.001
    && p.tint >= 0.88 && p.tint <= 1.12
    && p.rotY >= 0 && p.rotY <= Math.PI * 2));
  // 最小距下限 minDist*0.6(焦点处最严)
  let md = Infinity;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++)
    md = Math.min(md, Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z));
  ok('scatter min distance floor', md >= 0.4 * 0.6 - 1e-9);
  const grad = gradientRatio(pts);
  ok('gradient ratio >=2.5 target', grad.ratio >= 2.5
    && grad.inner + grad.outer === 500);
  // 负对照:falloff=0 均匀散布比≈1
  const uni = gradientRatio(scatterGradient({ falloff: 0 }));
  ok('gradient falloff0 uniform ~1', uni.ratio < 1.6 && uni.ratio < grad.ratio);
  // 审计解析:内10外10,比=外面积/内面积=1320.75/279.25≈4.73
  const synPts = [...Array(10)].map(() => ({ x: 0, z: 0 }))
    .concat([...Array(10)].map(() => ({ x: 19, z: 19 })));
  const syn = gradientRatio(synPts);
  ok('gradientRatio analytic', syn.inner === 10 && syn.outer === 10
    && near(syn.ratio, 4.73, 0.02));
  ok('scatter count 0 / custom rect focus',
    scatterGradient({ count: 0 }).length === 0
    && scatterGradient({ count: 30, rect: [10, 6], focus: [2, 1] })
      .every(p => Math.abs(p.x) <= 5 && Math.abs(p.z) <= 3));
  // fillInstances stub 契约
  const few = scatterGradient({ count: 5 });
  const mesh = { matrices: [], colors: [], instanceMatrix: {},
    instanceColor: {}, count: 0,
    // 真 THREE setMatrixAt 把矩阵拷进 instanceMatrix 数组;stub 须快照,
    // 否则 fillInstances 复用的同一 Matrix4 会让每格都指向最后一点
    setMatrixAt(i, m) { this.matrices[i] = { ...m, pos: { ...m.pos } }; },
    setColorAt(i, c) { this.colors[i] = c; } };
  const ret = fillInstances(THREE, mesh, few,
    { y: p => p.dist, baseColor: 0x336633 });
  ok('fillInstances count/flags/return', ret === mesh && mesh.count === 5
    && mesh.instanceMatrix.needsUpdate === true
    && mesh.instanceColor.needsUpdate === true);
  ok('fillInstances matrix from pt (y fn)', mesh.matrices.every((m, i) =>
    m.pos.x === few[i].x && m.pos.z === few[i].z
    && m.pos.y === few[i].dist && m.rotY === few[i].rotY
    && m.scale === few[i].scale));
  ok('fillInstances tint multiplies base', mesh.colors.every((c, i) =>
    c.hex === 0x336633 && near(c.mul, few[i].tint, 1e-12)));
  const mesh2 = { matrices: [], instanceMatrix: {}, instanceColor: null,
    setMatrixAt(i, m) { this.matrices[i] = { ...m, pos: { ...m.pos } }; },
    setColorAt() { throw new Error('must not color without base'); } };
  fillInstances(THREE, mesh2, few, { y: 2 });
  ok('fillInstances no baseColor: no color, flat y',
    mesh2.count === 5 && mesh2.matrices.every(m => m.pos.y === 2));
}

// ================= jellyfish =================
{
  const bell = bellGeometry(THREE, 2, { segT: 8, segV: 4 });
  const bp = bell.attributes.position.array;
  ok('bell verts/index/uv/normals', bell.attributes.position.count === 9 * 5
    && bell.index.length === 4 * 8 * 6 && bell.attributes.uv.count === 45
    && bell.normalsComputed === true);
  ok('bell apex y=R*0.84 x/z=0', near(bp[1], 1.68, 1e-12)
    && near(bp[0], 0, 1e-12) && near(bp[2], 0, 1e-12));
  // 接缝 i=0 与 i=segT 同位(周期闭合)
  const seamA = bp.slice(4 * 9 * 3, 4 * 9 * 3 + 3);
  const seamB = bp.slice((4 * 9 + 8) * 3, (4 * 9 + 8) * 3 + 3);
  ok('bell seam closed', seamA.every((v, i) => near(v, seamB[i], 1e-9)));
  // y 沿 v 单调降,裙边落到中心以下(phi 终 1.92>π/2)
  const colY = [...Array(5)].map((_, j) => bp[j * 9 * 3 + 1]);
  ok('bell y monotonic down, skirt below center',
    colY.every((y, j) => j === 0 || y < colY[j - 1]) && colY[4] < 0);
  let maxR = 0;
  for (let i = 0; i < bp.length; i += 3)
    maxR = Math.max(maxR, Math.hypot(bp[i], bp[i + 2]));
  ok('bell radius bounded R*(1+scallop+0.012)', maxR <= 2 * 1.047 + 1e-9
    && maxR > 1.8);
  // scallop 负对照:裙边半径方差有 scallop 明显大于无
  const rimVar = g => { const a = g.attributes.position.array, rs = [];
    for (let i = 0; i <= 96; i++) { const o = (40 * 97 + i) * 3;
      rs.push(Math.hypot(a[o], a[o + 2])); }
    const m = rs.reduce((s, r) => s + r, 0) / rs.length;
    return rs.reduce((s, r) => s + (r - m) ** 2, 0) / rs.length; };
  ok('bell scallop rim variance', rimVar(bellGeometry(THREE, 1))
    > rimVar(bellGeometry(THREE, 1, { scallop: 0 })) * 2);
  // 材质契约:共享 time uniform 引用同一对象
  const timeU = { value: 0 };
  const bm = bellMaterial(THREE, timeU, { dim: 0.7 });
  ok('bellMaterial transparent/no depth/double',
    bm.transparent === true && bm.depthWrite === false
    && bm.side === THREE.DoubleSide);
  ok('bellMaterial shared timeU + dim', bm.uniforms.uTime === timeU
    && bm.uniforms.uDim.value === 0.7);
  ok('bellMaterial fresnel+canal+pulse in shader',
    bm.fragmentShader.includes('pow(1.-abs(dot(normalize(vN),V)),2.4)')
    && bm.fragmentShader.includes('smoothstep(.02,.3,vUv.y)')
    && bm.vertexShader.includes('sin(uTime*2.1)'));
  const om = organMaterial(THREE, timeU);
  ok('organMaterial 4 gonads abs(sin2a) not cos',
    om.fragmentShader.includes('pow(abs(sin(a*2.)),6.)')
    && !om.fragmentShader.includes('cos(a*2'));
  ok('organMaterial shared timeU + transparent',
    om.uniforms.uTime === timeU && om.transparent === true);
  // ribbon:两条触须合并一几何
  const list = [
    { sx: 0, sy: 0, sz: 0, len: 3, w: 0.4, phase: 1.1, drift: 0.2, ang: 0 },
    { sx: 1, sy: -0.5, sz: 0.5, len: 2, w: 0.2, phase: 2.2, drift: -0.1,
      ang: Math.PI / 2, frill: true }];
  const rib = ribbonGeometry(THREE, list);
  const rp = rib.attributes.position.array, ruv = rib.attributes.uv.array,
    rph = rib.attributes.aPh.array;
  ok('ribbon verts/index merged', rib.attributes.position.count === 2 * 37 * 2
    && rib.index.length === 2 * 36 * 6);
  ok('ribbon aPh per-vertex phase', rph.slice(0, 74).every(v => v === 1.1)
    && rph.slice(74).every(v => v === 2.2));
  ok('ribbon uv.y 0..1 along length', ruv[1] === 0
    && near(ruv[36 * 4 + 1], 1, 1e-12));
  // 宽度收分解析:s=0 宽=w,s=1 宽=w*0.12(无 frill 条)
  const pairW = j => Math.hypot(rp[j * 6] - rp[j * 6 + 3],
    rp[j * 6 + 2] - rp[j * 6 + 5]);
  ok('ribbon width taper analytic', near(pairW(0), 0.4, 1e-9)
    && near(pairW(36), 0.4 * 0.12, 1e-9));
  ok('ribbon descends len', near(rp[1], 0, 1e-12)
    && near(rp[36 * 6 + 1], -3, 1e-12));
  // frill 负对照:同参数开 frill 中段宽度被调制
  const plain = ribbonGeometry(THREE, [{ ...list[1], frill: false }])
    .attributes.position.array;
  const frilled = ribbonGeometry(THREE, [list[1]]).attributes.position.array;
  ok('ribbon frill modulates width',
    plain.some((v, i) => Math.abs(v - frilled[i]) > 1e-6));
  const rm = ribbonMaterial(THREE, timeU, { op: 0.4 });
  ok('ribbonMaterial uniforms/colors/op', rm.uniforms.uTime === timeU
    && rm.uniforms.uTop.value.hex === 0xffc9de
    && rm.uniforms.uBot.value.hex === 0x9a7bff
    && rm.uniforms.uOp.value === 0.4 && rm.transparent === true);
  ok('ribbonMaterial phase sway + edge alpha',
    rm.vertexShader.includes('attribute float aPh;')
    && rm.fragmentShader.includes('sin(vUv.x*3.14159)'));
}

// ================= pattern-texture =================
{
  ok('PATTERN five kinds', eq(Object.keys(PATTERN).sort(),
    ['crackle', 'feather', 'koi', 'sakura', 'scales']));
  for (const kind of Object.keys(PATTERN)) {
    const a = patternRGBA(kind, 32, 0);
    ok(`pattern ${kind} rgba size/alpha`, a.length === 32 * 32 * 4
      && a.every((v, i) => i % 4 !== 3 || v === 255));
    // 周期可平铺:u/v 两向精确周期 1(解析不变量)
    const c0 = PATTERN[kind](0, 0.37, 3), c1 = PATTERN[kind](1, 0.37, 3);
    const d0 = PATTERN[kind](0.37, 0, 3), d1 = PATTERN[kind](0.37, 1, 3);
    ok(`pattern ${kind} tileable exact period`,
      c0.every((v, i) => near(v, c1[i], 1e-9))
      && d0.every((v, i) => near(v, d1[i], 1e-9)));
    // 非平涂:红通道有方差
    const reds = [...a].filter((_, i) => i % 4 === 0);
    ok(`pattern ${kind} not flat`, Math.max(...reds) - Math.min(...reds) > 20);
  }
  ok('pattern deterministic + seed matters',
    eq([...patternRGBA('koi', 16, 1)], [...patternRGBA('koi', 16, 1)])
    && !eq([...patternRGBA('koi', 16, 1)], [...patternRGBA('koi', 16, 2)]));
  // 锦鲤:红斑像素真存在(非纯色)。BUG 已报未修(2026-12-24 批次A发现):
  // 注释假设 fbm∈[.10,.42] 并以 (fbm-.10)/.32 归一,但 pbr-texture fbm 已
  // s/n 归一,实测 mean≈.47-.53/range≈[.08,.87],归一后均值>1,阈值几乎恒过:
  // koi 64² seed0 白23/红1098/黑2929(黑占71%,与「白底+黑斑小」相反),
  // sakura 芯色占81%。修法待拍板(改归一为 fbm 直用并重标阈值+目视),此处
  // 只断言不依赖该标定的事实,不把 bug 写成规格。
  const koi = patternRGBA('koi', 64, 0);
  let red = 0;
  for (let i = 0; i < koi.length; i += 4)
    if (koi[i] > 120 && koi[i + 1] < 90) red++;
  ok('koi red patches exist', red > 100);
  // 自定义函数 kind + palette 透传
  const custom = patternRGBA((u, v) => [u * 255, v * 255, 0], 4);
  ok('pattern custom fn kind', custom[0] === 0 && custom[(3 * 4 + 3) * 4] === 191);
  const pal = patternRGBA('scales', 16, 0, [[255, 0, 0], [0, 0, 255]]);
  ok('pattern palette override channels', [...pal].every((v, i) =>
    i % 4 !== 1 || v === 0));
  let threw = false;
  try { patternRGBA('bogus', 8); } catch { threw = true; }
  ok('pattern unknown kind throws', threw);
  // patternTexture:document/ImageData stub
  let put = null;
  const canvas = { width: 0, height: 0,
    getContext: () => ({ putImageData: (img, x, y) => { put = { img, x, y }; } }) };
  globalThis.document = { createElement: () => canvas };
  globalThis.ImageData = class { constructor(data, w, h) {
    this.data = data; this.width = w; this.height = h; } };
  const tex = patternTexture(THREE, 'sakura', { size: 16, seed: 1, repeat: [3, 2] });
  ok('patternTexture canvas+putImageData', canvas.width === 16
    && put.img.width === 16 && put.img.data.length === 16 * 16 * 4
    && put.x === 0 && put.y === 0);
  ok('patternTexture wrap/srgb/aniso/repeat',
    tex.wrapS === THREE.RepeatWrapping && tex.wrapT === THREE.RepeatWrapping
    && tex.colorSpace === THREE.SRGBColorSpace && tex.anisotropy === 8
    && tex.repeat.x === 3 && tex.repeat.y === 2);
  delete globalThis.document; delete globalThis.ImageData;
}

// ================= perf-budget =================
{
  const order = ['mobile-low', 'mobile-mid', 'desktop', 'hero'];
  ok('PERF_TIERS monotonic', ['tris', 'drawCalls', 'texMB', 'pixels'].every(k =>
    order.every((t, i) => i === 0 || PERF_TIERS[t][k] > PERF_TIERS[order[i - 1]][k])));
  ok('PERF mobile alias = mobile-mid', eq(PERF_TIERS.mobile, PERF_TIERS['mobile-mid']));
  // 纹理显存解析:1024²*4B*1.33 / 1048576 = 5.32MB
  ok('textureMB analytic', textureMB([1024]) === 5.32
    && textureMB([2048]) === 21.28 && textureMB([]) === 0);
  ok('textureMB compressed quarter + additive',
    textureMB([1024], { compressed: true }) === 1.33
    && textureMB([512, 512]) === 2.66);
  const base = { tris: 0, drawCalls: 0, texMB: 0 };
  ok('perfVerdict 0.8 boundary OK',
    perfVerdict({ ...base, tris: 1200000 }).verdict === 'OK');
  ok('perfVerdict >0.8..1 TIGHT',
    perfVerdict({ ...base, tris: 1200001 }).verdict === 'TIGHT'
    && perfVerdict({ ...base, tris: 1500000 }).verdict === 'TIGHT');
  ok('perfVerdict >1 OVER (any axis)',
    perfVerdict({ ...base, tris: 1500001 }).verdict === 'OVER'
    && perfVerdict({ ...base, drawCalls: 301 }).verdict === 'OVER'
    && perfVerdict({ ...base, texMB: 257 }).verdict === 'OVER'
    && perfVerdict({ ...base, pixels: 3700001 }).verdict === 'OVER');
  ok('perfVerdict pixels null ignored + ratios',
    perfVerdict({ ...base, tris: 750000 }).ratios.tris === 0.5
    && perfVerdict(base).ratios.pixels === 0
    && perfVerdict(base).verdict === 'OK');
  ok('perfVerdict tier caps differ',
    perfVerdict({ ...base, tris: 600000 }, 'mobile-mid').verdict === 'TIGHT'
    && perfVerdict({ ...base, tris: 600000 }, 'desktop').verdict === 'OK');
  ok('perfVerdict unknown tier falls back desktop cap',
    perfVerdict({ ...base, tris: 1500000 }, 'bogus').ratios.tris === 1);
  // 降级阶梯顺序纪律:先采样,主体细节最后
  ok('DEGRADE_LADDER order', DEGRADE_LADDER[0].step === 'pixelRatio'
    && DEGRADE_LADDER.at(-1).step === 'heroDetail'
    && DEGRADE_LADDER.length === 6
    && DEGRADE_LADDER.every(s => s.loss && s.keep));
  ok('degradePlan no degrade <=1', eq(degradePlan(1).steps, [])
    && degradePlan(0.5).verdict === 'NO_DEGRADE');
  ok('degradePlan steps grow log2', degradePlan(1.01).steps.length === 1
    && degradePlan(2).steps.length === 2
    && degradePlan(4).steps.length === 4
    && eq(degradePlan(2).steps, ['pixelRatio', 'shadowMapSize']));
  ok('degradePlan capped at ladder length',
    degradePlan(1000).steps.length === 6
    && degradePlan(1000).steps.at(-1) === 'heroDetail');
  ok('drawCallEstimate instanced=1', drawCallEstimate([]) === 0
    && drawCallEstimate([{ meshes: 50, instanced: true }]) === 1
    && drawCallEstimate([{ meshes: 3 }, { meshes: 50, instanced: true },
      { meshes: 2 }]) === 6);
}

console.log(`coverage-batch-a tests total ${pass} pass ${fail} fail`);
process.exit(fail ? 1 : 0);
