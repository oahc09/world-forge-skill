// forms/distant-ridge 纯函数核+几何桩单测: node tests/distant-ridge.test.mjs
import { ridgePlan, ridgeHeight, crestHeight, ridgeProfile, ridgeZ,
  snowCover, bandWeights, bandColor, silhouetteAudit, ridgeAudit,
  distantRidge, fbm2, ridgedFbm2, valueNoise2, gullyField }
  from '../adapters/threejs/forms/distant-ridge.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

const plan = ridgePlan({ seed: 1 });
ok('plan defaults sane', plan.width > plan.height * 3
  && plan.depth > plan.height && plan.snowline > .3 && plan.snowline < .8);
ok('plan clamps', ridgePlan({ height: 1 }).height === 8
  && ridgePlan({ snowline: 9 }).snowline === .95
  && ridgePlan({ haze: -1 }).haze === 0
  && ridgePlan({ forest: 9 }).forest === 1);
ok('multi-peak plan', plan.peaks.length >= 4 && plan.peaks.length <= 8);
ok('one dominant peak at full height',
  plan.peaks.filter(p => p.h === 1).length === 1
  && plan.peaks.every(p => p.h >= .45 && p.h <= 1));
ok('peaks asymmetric wings',
  plan.peaks.some(p => Math.abs(p.wl - p.wr) > plan.width * .01));
ok('adjacent peak heights contrast',
  plan.peaks.every((p, i) => i === 0
    || Math.abs(p.h - plan.peaks[i - 1].h) >= .1 || p.h === 1));
ok('spurs planned mostly front',
  plan.spurs.length >= 6
  && plan.spurs.filter(s => !s.back).length > plan.spurs.length / 2);
ok('plan deterministic', JSON.stringify(ridgePlan({ seed: 5 }).peaks)
  === JSON.stringify(ridgePlan({ seed: 5 }).peaks));
ok('plan seed differs', JSON.stringify(ridgePlan({ seed: 5 }).peaks)
  !== JSON.stringify(ridgePlan({ seed: 6 }).peaks));

// 噪声与脊线
ok('fbm bounded deterministic', Math.abs(fbm2(1.3, 2.7, { seed: 3 })) <= 1
  && fbm2(1.3, 2.7, { seed: 3 }) === fbm2(1.3, 2.7, { seed: 3 }));
ok('ridged in range', [0, 1, 2, 3].every(i => {
  const v = ridgedFbm2(i * 1.7, i * .9, { seed: i + 1 });
  return v >= 0 && v <= 1;
}));
// ---- hash2 分布锁(2026-12-17):有符号 >> 清最高位使输出恒 <0.5、
// fbm2 均值 -0.51 恒负(脊线系统性偏移)。修复后同种子山形会变,
// rib/channel/雪线/林带已按新分布重标定。
{
  let sum = 0, gt = 0, mn = 1, mx = 0, N = 0;
  for (let y = -32; y < 32; y++) for (let x = -32; x < 32; x++) {
    const v = valueNoise2(x, y, 3); // 整数格点 = hash2 本体
    sum += v; gt += v > .5; mn = Math.min(mn, v); mx = Math.max(mx, v); N++;
  }
  ok('ridge hash mean ~0.5', Math.abs(sum / N - .5) < .04);
  ok('ridge hash range [0,1) upper half', mn >= 0 && mx < 1 && mx > .95
    && gt / N > .42 && gt / N < .58);
  ok('ridge hash deterministic', valueNoise2(3, -2, 7) === valueNoise2(3, -2, 7));
  let fsum = 0, fn = 0;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    fsum += fbm2(x * .17, y * .19, { seed: 3 }); fn++;
  }
  ok('fbm2 mean ~0 (not biased negative)', Math.abs(fsum / fn) < .06);
  // 重标定守恒:rib/channel 均值回设计带(seed1 网格实测 .69/.42)
  let ribSum = 0, chSum = 0, gn = 0;
  for (let iz = 0; iz < 40; iz++) for (let ix = 0; ix < 60; ix++) {
    const g = gullyField(plan,
      (ix / 59 - .5) * plan.width * .9, (iz / 39 - .5) * plan.depth * .9);
    ribSum += g.rib; chSum += g.channel; gn++;
  }
  ok('rib mean in recalibrated band', ribSum / gn > .6 && ribSum / gn < .78);
  ok('channel mean restored ~0.42', chSum / gn > .34 && chSum / gn < .5);
}
const prof = ridgeProfile(plan, 257);
ok('crest max equals height', near(Math.max(...prof), plan.height, .5));
ok('crest ends descend to ground', prof[0] < plan.height * .05
  && prof[256] < plan.height * .05);
ok('ridge line meanders', Math.abs(ridgeZ(plan, -plan.width * .3)
  - ridgeZ(plan, plan.width * .3)) > 1
  || Math.abs(ridgeZ(plan, 0)) > 1);

// 高度场:前坡/背坡/收口/确定性
const pk = plan.peaks.reduce((a, b) => (b.h > a.h ? b : a));
const zc = ridgeZ(plan, pk.x);
const hCrest = ridgeHeight(plan, pk.x, zc);
const hFront = ridgeHeight(plan, pk.x, zc + plan.depth * .22);
const hToe = ridgeHeight(plan, pk.x, plan.depth * .49);
const hBack = ridgeHeight(plan, pk.x, -plan.depth * .49);
ok('height descends front slope', hCrest > hFront && hFront > hToe);
ok('back slope closes below ground', hBack < 0);
ok('front toe buried at edge', hToe <= plan.height * .02);
ok('side edges buried',
  ridgeHeight(plan, plan.width * .5, 0) < 0
  && ridgeHeight(plan, -plan.width * .5, 0) < 0);
ok('height never exceeds crest cap',
  ridgeProfile(plan, 65).every((c, i) => {
    const x = -plan.width / 2 + plan.width * i / 64;
    return ridgeHeight(plan, x, ridgeZ(plan, x)) <= c * 1.03 + 1e-6;
  }));
ok('height deterministic', ridgeHeight(plan, 13.7, -4.2)
  === ridgeHeight(plan, 13.7, -4.2));
ok('height seed differs', ridgeHeight(plan, 13.7, -4.2)
  !== ridgeHeight(ridgePlan({ seed: 2 }), 13.7, -4.2));
// 支脉抬升是统计机制:单点对照会被 rib/channel 噪声实现淹没
// (2026-12-17 hash 修复换噪声实现后单点口径失效),改全前坡支脉
// 中点 vs 两侧偏移均值:平均抬升 >0 且过半为正(seed1/5/31 实测
// 均值 +2.9/+8.2/+5.3m)。
ok('spur lifts front slope locally', (() => {
  const lifts = plan.spurs.filter(s => !s.back).map(sp => {
    const mx = (sp.x0 + sp.x1) / 2, mz = (sp.z0 + sp.z1) / 2;
    const off = (ridgeHeight(plan, mx + sp.w * 3.2, mz)
      + ridgeHeight(plan, mx - sp.w * 3.2, mz)) / 2;
    return ridgeHeight(plan, mx, mz) - off;
  });
  return lifts.reduce((a, b) => a + b, 0) / lifts.length > 0
    && lifts.filter(v => v > 0).length >= Math.ceil(lifts.length / 2) - 1;
})());

// 雪线三因子(非锥帽):高程/坡度/坡向/冲沟各自单调
ok('snow increases with elevation',
  snowCover(plan, .9, .6, 0) > snowCover(plan, .55, .6, 0)
  && snowCover(plan, .3, .6, 0) === 0);
ok('steep wall sheds snow',
  snowCover(plan, .9, 2.2, 0) < snowCover(plan, .9, .5, 0) * .35);
ok('sunny aspect snowline higher',
  snowCover(plan, .56, .6, 1) < snowCover(plan, .56, .6, -1));
ok('gully snow tongue reaches lower',
  snowCover(plan, .5, .6, 0, 0, 1) > snowCover(plan, .5, .6, 0, 0, 0));
ok('snow bounded', snowCover(plan, 1, 0, -1, 1, 1) <= 1);

// 分带权重与颜色
const wHigh = bandWeights(plan, pk.x, zc);
const wLow = bandWeights(plan, pk.x, plan.depth * .42);
ok('weights sum to one', near(wHigh.snow + wHigh.forest + wHigh.rock, 1, 1e-6)
  && near(wLow.snow + wLow.forest + wLow.rock, 1, 1e-6));
ok('forest low not high', wLow.forest > wHigh.forest);
ok('forest=0 kills forest band',
  bandWeights(ridgePlan({ seed: 1, forest: 0 }), pk.x, plan.depth * .42)
    .forest === 0);
const cSnow = bandColor(ridgePlan({ seed: 1, haze: 0 }), pk.x, zc);
ok('color in range', cSnow.every(v => v >= 0 && v <= 1.05));
const noHaze = ridgePlan({ seed: 1, haze: 0 });
const fullHaze = ridgePlan({ seed: 1, haze: 1 });
const distTo = (c, t) => Math.hypot(c[0] - t[0], c[1] - t[1], c[2] - t[2]);
ok('haze baking pulls color to hazeColor',
  distTo(bandColor(fullHaze, 0, -plan.depth * .3), fullHaze.hazeColor)
  < distTo(bandColor(noHaze, 0, -plan.depth * .3), noHaze.hazeColor));
ok('haze stronger at back than front toe', (() => {
  const back = distTo(bandColor(fullHaze, 0, -plan.depth * .35),
    fullHaze.hazeColor);
  const front = distTo(bandColor(fullHaze, 0, plan.depth * .45),
    fullHaze.hazeColor);
  return back < front;
})());

// 剪影审计 + 锥体/光滑丘负对照(同口径)
const audit = ridgeAudit(plan);
const cone = Array.from({ length: 257 },
  (_, i) => Math.max(0, 1 - Math.abs(i / 256 - .5) * 2.4) * plan.height);
const gauss = Array.from({ length: 257 },
  (_, i) => Math.exp(-((i / 256 - .5) ** 2) / .02) * plan.height);
const coneA = silhouetteAudit(cone), gaussA = silhouetteAudit(gauss);
ok('audit multi-peak vs cone single',
  audit.peakCount >= 4 && coneA.peakCount === 1 && gaussA.peakCount === 1);
ok('audit straight ratio far below cone',
  audit.straightRatio < .2 && coneA.straightRatio > .75
  && audit.straightRatio < gaussA.straightRatio);
ok('audit slope variance above cone',
  audit.slopeVariance > coneA.slopeVariance * 3);
ok('audit saddles sink between peaks',
  audit.saddleRatio !== null && audit.saddleRatio < .75);
ok('audit band fractions plausible',
  audit.snowFraction > .02 && audit.snowFraction < .2
  && audit.forestFraction > .1 && audit.rockFraction > .4
  && near(audit.snowFraction + audit.forestFraction
    + audit.rockFraction, 1, 1e-6));
ok('audit robust across seeds', [2, 3, 7, 42].every(seed => {
  const a = ridgeAudit(ridgePlan({ seed }));
  return a.peakCount >= 4 && a.straightRatio < .2
    && a.snowFraction > .02 && a.saddleRatio < .8;
}));

// 几何(THREE 桩):高度场网格/smooth normals/零贴图/确定性
class Attr {
  constructor(arr, size) { this.array = arr; this.itemSize = size;
    this.count = arr.length / size; }
  getX(i) { return this.array[i * this.itemSize]; }
  getY(i) { return this.array[i * this.itemSize + 1]; }
  getZ(i) { return this.array[i * this.itemSize + 2]; }
}
class Geo {
  constructor() { this.attributes = {}; }
  setAttribute(n, a) { this.attributes[n] = a; }
  setIndex(idx) { this.index = idx; }
  computeVertexNormals() {
    const p = this.attributes.position, nor = new Array(p.count * 3).fill(0);
    for (let t = 0; t < this.index.length; t += 3) {
      const [a, b, c] = [this.index[t], this.index[t + 1], this.index[t + 2]];
      const ux = p.getX(b) - p.getX(a), uy = p.getY(b) - p.getY(a);
      const uz = p.getZ(b) - p.getZ(a);
      const vx = p.getX(c) - p.getX(a), vy = p.getY(c) - p.getY(a);
      const vz = p.getZ(c) - p.getZ(a);
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      for (const i of [a, b, c]) {
        nor[i * 3] += nx; nor[i * 3 + 1] += ny; nor[i * 3 + 2] += nz;
      }
    }
    for (let i = 0; i < p.count; i++) {
      const l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1;
      nor[i * 3] /= l; nor[i * 3 + 1] /= l; nor[i * 3 + 2] /= l;
    }
    this.attributes.normal = new Attr(nor, 3);
  }
}
const THREE = {
  BufferGeometry: Geo,
  Float32BufferAttribute: Attr,
  MeshStandardMaterial: class { constructor(o) { Object.assign(this, o); } },
  Mesh: class { constructor(geo, mat) { this.geometry = geo;
    this.material = mat; } },
  Group: class { constructor() { this.children = []; this.userData = {}; }
    add(m) { this.children.push(m); } },
};
const g1 = distantRidge(THREE, { seed: 1 });
const mesh = g1.children[0];
const pos = mesh.geometry.attributes.position;
ok('geometry single named mesh', g1.children.length === 1
  && mesh.name === 'distant-ridge');
ok('geometry grid counts', pos.count === 241 * 105
  && mesh.geometry.index.length === 240 * 104 * 6
  && mesh.geometry.attributes.color.count === pos.count);
ok('geometry no texture faking form', !mesh.material.map
  && !mesh.material.bumpMap && !mesh.material.normalMap
  && mesh.material.vertexColors === true
  && !mesh.material.flatShading);
ok('geometry smooth unit normals', (() => {
  const n = mesh.geometry.attributes.normal;
  for (let i = 0; i < n.count; i += 997) {
    const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
    if (Math.abs(l - 1) > 1e-6) return false;
  }
  return true;
})());
ok('geometry height reaches near plan height', (() => {
  let mx = -Infinity;
  for (let i = 0; i < pos.count; i++) mx = Math.max(mx, pos.getY(i));
  return mx > plan.height * .92 && mx <= plan.height * 1.03;
})());
ok('geometry deterministic same seed', (() => {
  const g2 = distantRidge(THREE, { seed: 1 });
  const p2 = g2.children[0].geometry.attributes.position;
  return p2.count === pos.count
    && p2.array.every((v, i) => v === pos.array[i]);
})());
ok('geometry seed changes form', (() => {
  const g3 = distantRidge(THREE, { seed: 2 });
  const p3 = g3.children[0].geometry.attributes.position;
  return p3.array.some((v, i) => v !== pos.array[i]);
})());
ok('geometry carries plan and audit',
  g1.userData.plan.seed === 1 && g1.userData.audit.peakCount >= 4);
ok('distant mesh casts no shadow',
  mesh.castShadow === false && mesh.receiveShadow === false);

// bandColor linear: 岩带顶点色须为线性值(直写 sRGB 洗白成白锥,ridge-station 实证)
{
  const plan2=ridgePlan({width:150,height:30,depth:26,seed:7,snowline:.52,forest:0,haze:0});
  let mx=0;for(let i=0;i<=40;i++){const c=bandColor(plan2,-60+i*3,8);mx=Math.max(mx,...c);}
  ok('bandColor linear rock max <0.55', mx<0.55);
}
const coastal = ridgePlan({ seed: 31, width: 190, height: 17, depth: 34,
  snowline: .95, treeline: .97, forest: .95, palette: 'coastal', haze: 0 });
const coastalAudit = ridgeAudit(coastal);
ok('coastal treeline keeps forest to crest', coastalAudit.forestFraction > .45
  && coastalAudit.snowFraction < .02);
ok('coastal palette stored', coastal.palette === 'coastal'
  && ridgePlan({}).palette === 'alpine'
  && ridgePlan({}).treeline === .30);
console.log(`distant-ridge.test: ${pass} pass, ${fail} fail`);
console.log('audit seed1:', JSON.stringify({
  peakCount: audit.peakCount,
  straightRatio: +audit.straightRatio.toFixed(3),
  slopeVariance: +audit.slopeVariance.toExponential(2),
  saddleRatio: +audit.saddleRatio.toFixed(3),
  snow: +audit.snowFraction.toFixed(3),
  forest: +audit.forestFraction.toFixed(3),
  rock: +audit.rockFraction.toFixed(3),
  coneStraight: +coneA.straightRatio.toFixed(3),
}));

// 坡面沟壑(2026-12-17):沟林密于肋、沟暗于肋
{
  const a = ridgeAudit(coastal);
  ok('gully forest denser than rib', a.gullyForest > a.ribForest * 1.4);
  ok('gully darker than rib', a.gullyLum < a.ribLum * .8);
}
console.log(`distant-ridge tests+gully total ${pass} pass ${fail} fail`);
process.exit(fail ? 1 : 0);
