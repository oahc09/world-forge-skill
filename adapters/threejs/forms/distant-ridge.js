// forms/distant-ridge @approx 远景山脊/雪峰:高度场网格形体件。
// 病灶(lake-tent 实证):远景雪峰做成光滑锥体+等高线纹+直边剪影,
// 贴 stone 纹理冒充形体。治法全在形体层:
//  1) 多峰非对称脊线:5-8 峰不等高、左右翼宽不等,峰间鞍部下沉,
//     脊线平面走向蛇形弯曲(ridgeZ),剪影无一条长直边;
//  2) 域扭曲 ridged fbm:脊棱与冲沟同源生成,坡面被肋/沟切碎,
//     不是光滑锥面套纹理(本件零贴图,材质无 map);
//  3) 支脉(spur):自脊线斜向下伸入前坡的肋,沟在肋间,读出排水结构;
//  4) 雪线三因子:高程 x 坡度(陡壁脱雪露岩) x 坡向(向阳面雪线高、
//     背阴面低)+噪声与冲沟雪舌扰动边界,不是锥帽式水平切雪;
//  5) 林/岩/雪分带顶点色,带界全被噪声打碎,无等高线纹;
//  6) 大气透视可烘焙进顶点色(haze/hazeColor),与场景雾二选一防双算。
// 几何:高度场网格,前坡剖面(凹坡+坡脚裙)+背坡陡收口至地面下,
// 左右端脊线落回地面,smooth normals(不 flatShading:远景靠剪影与
// 分带读形,分面只会出低多边形刻面)。原点地面中心,脊线沿 X,
// 前坡朝 +Z(观者侧),底部埋入地下防悬空。远景件不投影/不受影。
// THREE 由调用方注入;纯函数核(ridgePlan/ridgeHeight/crestHeight/
// snowCover/bandWeights/bandColor/silhouetteAudit/ridgeAudit)
// 确定性可单测,同 seed 必同形。
// 参数:{width,height,depth,seed,snowline,forest,detail,hazeColor,haze}
//  snowline 0-1 相对峰高;forest 0-1 林带密度/上限;haze 0-1 烘焙量。
import { rng, lerp, clamp, stdMat } from './kit.js';

// ---- 纯函数核:噪声 ----
// 哈希纪律(同 forms/kit 已修版):无符号 >>>+Math.imul,有符号 >>
// 清最高位使输出恒 <0.5、fbm2 均值 -0.51 恒负(脊线系统性偏移、
// rib 均值 0.34 使 channel/林带标定全偏)。2026-12-17 修复后同种子
// 山形会变(种子同、形态变),旧截图/标定不可直接对照;rib 中心与
// channel 系数已按新分布重标定(见 gullyField/ridgeHeight)。
const hash2 = (x, y, seed) => {
  let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)
    + Math.imul(seed | 0, 974634211)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const sstep = (a, b, v) => smooth((v - a) / (b - a));
// 双线性值噪声 -> [0,1),同位置同值(接缝不裂)
export function valueNoise2(x, y, seed = 1) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = smooth(x - xi), yf = smooth(y - yi);
  return lerp(
    lerp(hash2(xi, yi, seed), hash2(xi + 1, yi, seed), xf),
    lerp(hash2(xi, yi + 1, seed), hash2(xi + 1, yi + 1, seed), xf), yf);
}
// fbm -> [-1,1],振幅归一有界
export function fbm2(x, y, { octaves = 4, seed = 1, lacunarity = 2.03, gain = .52 } = {}) {
  let amp = 1, f = 1, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * (valueNoise2(x * f + i * 17.3, y * f - i * 9.1, seed + i * 101) * 2 - 1);
    norm += amp; amp *= gain; f *= lacunarity;
  }
  return clamp(sum / norm, -1, 1);
}
// ridged fbm -> [0,1]:1-|fbm| 折出棱线,幂次锐化;棱=1,沟=0
export function ridgedFbm2(x, y, { octaves = 4, seed = 1, sharp = 1.6 } = {}) {
  const r = 1 - Math.abs(fbm2(x, y, { octaves, seed }));
  return Math.pow(clamp(r, 0, 1), sharp);
}
export const srgbToLinear = c => c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4);
export const hexRgb = hex => {
  const n = typeof hex === 'number' ? hex : parseInt(String(hex).replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

// ---- 计划:峰表/支脉表(种子派生,全部纯数据) ----
export function ridgePlan(o = {}) {
  const height = clamp(o.height ?? 72, 8, 400);
  const width = clamp(o.width ?? height * 4.2, height * 1.2, 1600);
  const depth = clamp(o.depth ?? height * 2.3, height * .7, 900);
  const seed = o.seed ?? 1;
  const plan = {
    width, height, depth, seed,
    snowline: clamp(o.snowline ?? .50, .15, .95),
    treeline: clamp(o.treeline ?? ((o.snowline ?? .50) - .20), .10, 1),
    palette: o.palette === 'coastal' ? 'coastal' : 'alpine',
    forest: clamp(o.forest ?? .75, 0, 1),
    detail: clamp(o.detail ?? 1, .25, 1),
    haze: clamp(o.haze ?? .35, 0, 1),
    hazeColor: hexRgb(o.hazeColor ?? 0xa8bfd4),
    peaks: [], spurs: [], crestNorm: 1,
  };
  const R = rng(seed * 7919 + 17);
  const count = clamp(Math.round(width / height * 1.45), 4, 8);
  const span = width * .84, spacing = span / count;
  const dominant = 1 + Math.floor(R() * Math.max(1, count - 2));
  for (let i = 0; i < count; i++) {
    const x = -span / 2 + spacing * (i + .5) + (R() - .5) * spacing * .44;
    let h = i === dominant ? 1 : .52 + R() * .36;
    if (i > 0 && Math.abs(h - plan.peaks[i - 1].h) < .13)
      h = clamp(h + (h >= plan.peaks[i - 1].h ? .15 : -.15), .45, .97);
    if (i === dominant) h = 1;
    const wl = spacing * (1.05 + R() * .55);
    const wr = spacing * (1.05 + R() * .55);
    plan.peaks.push({ x, h, wl, wr });
  }
  // 次峰肩部(lake-harbor 实证:coastal 治色后剪影仍光滑三角锥——
  // 主峰包络翼宽 ~1.3 倍峰距,坡面无台阶):每主峰 1-2 个窄肩峰
  // (高 .68-.86 主峰、翼宽 .34-.5 主峰),剪影出肩部台阶与次峰;
  // 鞍部刻痕:相邻主峰中点高斯压低 .10-.17,鞍部深度可审计。
  plan.subpeaks = [];
  for (const pk of plan.peaks) {
    const nSub = R() < .45 ? 2 : 1;
    for (let k = 0; k < nSub; k++) {
      const side = k === 0 ? (R() < .5 ? -1 : 1) : (R() < .5 ? -1 : 1);
      const wMain = side < 0 ? pk.wl : pk.wr;
      plan.subpeaks.push({
        x: pk.x + side * wMain * (.42 + R() * .30),
        h: pk.h * (.68 + R() * .18),
        wl: wMain * (.34 + R() * .16),
        wr: wMain * (.34 + R() * .16),
      });
    }
  }
  plan.saddles = [];
  for (let i = 0; i + 1 < plan.peaks.length; i++) {
    plan.saddles.push({
      x: (plan.peaks[i].x + plan.peaks[i + 1].x) / 2,
      depth: .10 + R() * .07,
      w: spacing * (.16 + R() * .10),
    });
  }
  // 支脉:自峰侧/鞍部斜伸入前坡(少数入背坡),肋间自然成沟
  const spurCount = count + 3;
  for (let i = 0; i < spurCount; i++) {
    const pk = plan.peaks[Math.floor(R() * count)];
    const back = R() < .22;
    const x0 = pk.x + (R() - .5) * spacing * .8;
    const dir = R() < .5 ? -1 : 1;
    const len = .5 + R() * .45;
    const z0 = ridgeZ(plan, x0);
    const runZ = back ? -(depth / 2 + z0) : (depth / 2 - z0);
    plan.spurs.push({
      x0, z0, dir, back, len,
      x1: x0 + dir * width * .10 * len,
      z1: z0 + runZ * len,
      w: width * (.028 + R() * .035),
      amp: .10 + R() * .13,
      crest: pk.h,
    });
  }
  // 脊线归一:采样峰值使主峰恰为 height(调制后不漂移)
  let mx = 0;
  for (let i = 0; i <= 256; i++)
    mx = Math.max(mx, crestRaw(plan, lerp(-width / 2, width / 2, i / 256)));
  plan.crestNorm = mx > 0 ? 1 / mx : 1;
  return plan;
}
// 脊线平面走向:蛇形弯曲,振幅为深度比例(剪影与平面都不直)
export function ridgeZ(plan, x) {
  const f = 2.6 / plan.width;
  return fbm2(x * f, plan.seed * 3.7, { octaves: 3, seed: plan.seed + 41 })
    * plan.depth * .17;
}
// 未归一脊高(相对量):非对称峰包络取 max(鞍部自然下沉)
// + 沿脊 ridged 调制(峰顶锯齿/次峰)+ 域扭曲(峰位横向漂移)
function crestRaw(plan, x) {
  const warp = fbm2(x * 1.8 / plan.width, 7.3, { octaves: 2, seed: plan.seed + 7 })
    * plan.width * .022;
  const xw = x + warp;
  let env = 0;
  for (const pk of plan.peaks) {
    const dx = xw - pk.x;
    const w = dx < 0 ? pk.wl : pk.wr;
    const t = clamp(1 - Math.abs(dx) / w, 0, 1);
    env = Math.max(env, pk.h * Math.pow(t, 1.32));
  }
  for (const sp of plan.subpeaks ?? []) {
    const dx = xw - sp.x;
    const w = dx < 0 ? sp.wl : sp.wr;
    const t = clamp(1 - Math.abs(dx) / w, 0, 1);
    env = Math.max(env, sp.h * Math.pow(t, 1.18));
  }
  for (const sd of plan.saddles ?? []) {
    const dx = (xw - sd.x) / sd.w;
    env *= 1 - sd.depth * Math.exp(-dx * dx);
  }
  const jag = ridgedFbm2(x * 9 / plan.width, 3.1,
    { octaves: 3, seed: plan.seed + 23, sharp: 1.35 });
  const jag2 = ridgedFbm2(x * 26 / plan.width, 8.7,
    { octaves: 2, seed: plan.seed + 29, sharp: 1.2 });
  const edge = 1 - sstep(plan.width * .455, plan.width * .5, Math.abs(x));
  return env * (0.84 + 0.24 * jag + 0.09 * jag2) * edge;
}
// 脊高(米):主峰 = height
export const crestHeight = (plan, x) =>
  crestRaw(plan, x) * plan.crestNorm * plan.height;
export function ridgeProfile(plan, n = 257) {
  const out = [];
  for (let i = 0; i < n; i++)
    out.push(crestHeight(plan, lerp(-plan.width / 2, plan.width / 2, i / (n - 1))));
  return out;
}

// ---- 高度场 ----
// 支脉肋高贡献(米):线段距离高斯截面 x 沿程衰减,只抬坡面不超脊
function spurLift(plan, x, z, crest) {
  let lift = 0;
  for (const sp of plan.spurs) {
    const vx = sp.x1 - sp.x0, vz = sp.z1 - sp.z0;
    const wx = x - sp.x0, wz = z - sp.z0;
    const vv = vx * vx + vz * vz;
    const s = clamp((wx * vx + wz * vz) / Math.max(vv, 1e-6), 0, 1);
    const dx = wx - vx * s, dz = wz - vz * s;
    const dist = Math.hypot(dx, dz);
    const cross = Math.exp(-(dist * dist) / (sp.w * sp.w));
    const along = Math.pow(1 - s, 1.15) * sstep(0, .08, s + .02);
    lift = Math.max(lift,
      sp.crest * plan.height * sp.amp * cross * along);
  }
  return Math.min(lift, Math.max(0, crest * 1.01));
}
// 坡面沟壑场(estuary-ferry 实证:次峰只出多峰错落,单山坡面仍
// 光滑锥面):域扭曲 ridged 的低值=排水沟 channel,高值=肋。
// channel 同时驱动三件事:高度刻蚀(沟下切)、植被斑块(沟湿润
// 林密/肋露岩)、颜色(沟暗肋亮)——同源才读排水结构,分开调
// 只读噪声贴图。返回 channel 0-1(1=沟心)/rib 0-1(1=肋顶)。
export function gullyField(plan, x, z) {
  const fs = 5.5 / plan.height;
  const wx = x + fbm2(x * fs * .5, z * fs * .5, { octaves: 2, seed: plan.seed + 53 })
    * plan.height * .34;
  const wz = z + fbm2(x * fs * .5 + 31, z * fs * .5, { octaves: 2, seed: plan.seed + 59 })
    * plan.height * .26;
  const rib = ridgedFbm2(wx * fs, wz * fs, { octaves: 4, seed: plan.seed + 61 });
  const ribFine = ridgedFbm2(wx * fs * 3.1, wz * fs * 3.1,
    { octaves: 2, seed: plan.seed + 67, sharp: 1.3 });
  // 系数按 hash 修复后 rib 均值 .69 重标定(旧 1.18 对偏置 rib 均值
  // .34 标定,修复后 channel 均值 .45→.12 沟壑/林带全塌):.62 使
  // channel 均值回到 ≈.42(2026-12-17 seed1/5 网格实测)。
  const channel = Math.pow(clamp(1 - rib * .62, 0, 1), 1.6);
  return { rib, ribFine, channel };
}
export function ridgeHeight(plan, x, z) {
  const crest = crestHeight(plan, x);
  const zc = ridgeZ(plan, x);
  let prof;
  if (z >= zc) {
    const t = clamp((z - zc) / Math.max(plan.depth / 2 - zc, 1), 0, 1);
    prof = Math.pow(1 - t, 1.28);
  } else {
    const t = clamp((zc - z) / Math.max(plan.depth / 2 + zc, 1), 0, 1);
    prof = Math.pow(1 - t, 1.9);
  }
  let h = crest * prof;
  // 域扭曲 ridged:肋(高)与冲沟(低)切碎坡面,坡脚渐弱防裙边锯齿
  const fs = 5.5 / plan.height;
  const wx = x + fbm2(x * fs * .5, z * fs * .5, { octaves: 2, seed: plan.seed + 53 })
    * plan.height * .34;
  const wz = z + fbm2(x * fs * .5 + 31, z * fs * .5, { octaves: 2, seed: plan.seed + 59 })
    * plan.height * .26;
  const { rib, ribFine, channel } = gullyField(plan, x, z);
  const slopeBand = sstep(.02, .22, prof) * (1 - sstep(.93, 1, prof) * .55);
  // 中心 .69/.69 = hash 修复后 rib/ribFine 实测均值(旧 .42/.45 对
  // 偏置分布标定,不改则坡面系统性抬高约一成)。
  h *= 1 + slopeBand * ((rib - .69) * .48 + (ribFine - .69) * .14);
  // 沟壑刻蚀:沟心再下切(排水线连续下坡),肋顶不动保剪影
  h *= 1 - slopeBand * .17 * channel;
  // 支脉肋(前坡为主)
  if (prof > .015 && prof < .97) h += spurLift(plan, x, z, crest) * slopeBand;
  h = Math.min(h, crest * 1.02);
  // 坡脚裙:低缓起伏丘陵带,防山体直插平地
  const toe = sstep(plan.depth * .18, plan.depth * .5, z)
    * (1 - sstep(plan.width * .42, plan.width * .5, Math.abs(x)));
  h += toe * plan.height * .045
    * (0.5 + 0.5 * fbm2(x * 3 / plan.width, z * 3 / plan.depth,
      { octaves: 3, seed: plan.seed + 71 }));
  // 边界收口:四边落到地面下,网格边缘不悬空不露截面
  const bury = Math.max(
    sstep(plan.depth * .46, plan.depth * .5, Math.abs(z)),
    sstep(plan.width * .475, plan.width * .5, Math.abs(x)));
  return lerp(h, -plan.height * .03, bury);
}
// 梯度(中心差分):slope=tan(坡角),sun=向阳度(前坡朝 +Z 为 1)
export function ridgeGradient(plan, x, z) {
  const e = Math.max(plan.width, plan.depth) / 360;
  const gx = (ridgeHeight(plan, x + e, z) - ridgeHeight(plan, x - e, z)) / (2 * e);
  const gz = (ridgeHeight(plan, x, z + e) - ridgeHeight(plan, x, z - e)) / (2 * e);
  const slope = Math.hypot(gx, gz);
  const sun = slope > 1e-6 ? clamp(-gz / slope, -1, 1) : 0;
  return { gx, gz, slope, sun };
}

// ---- 分带:雪/林/岩权重(纯函数,带界全噪声打碎) ----
// 雪覆盖 0-1:高程越雪线 x 坡度持雪(陡壁脱雪) x 坡向修正雪线
// (向阳 +0.07 相对高,背阴 -0.06)+ 噪声扰动 + 冲沟雪舌下探。
export function snowCover(plan, h01, slope, sun, patch = 0, gully = 0) {
  // -.045:hash 修复重标定。旧 patch(fbm2)均值 -.51、gully(1-rib)均值
  // .66 使有效雪线系统性低 .074;修复后 patch 均值 0、gully 改传
  // channel(均值 .42),常数补回均值使 snowline 名义值口径不变
  // (不补则 seed1 雪占比 .048→.027)。
  const line = plan.snowline - .045 + .07 * Math.max(0, sun) - .06 * Math.max(0, -sun)
    + patch * .055 - gully * .07;
  const elev = sstep(line, line + .11, h01);
  const hold = 1 - sstep(1.05, 1.85, slope);
  return clamp(elev * (0.15 + 0.85 * hold), 0, 1);
}
export function bandWeights(plan, x, z, pre = null) {
  const h = pre ? pre.h : ridgeHeight(plan, x, z);
  const h01 = clamp(h / plan.height, 0, 1.05);
  const { slope, sun } = pre ?? ridgeGradient(plan, x, z);
  const fs = 5.5 / plan.height;
  const { rib, channel } = gullyField(plan, x, z);
  const patch = fbm2(x * 7 / plan.height, z * 7 / plan.height,
    { octaves: 3, seed: plan.seed + 83 });
  const snow = snowCover(plan, h01, slope, sun, patch, channel);
  const treeline = plan.treeline ?? (plan.snowline - .20);
  // 截距 .185:hash 修复后 fbm2 均值 -.51→0,旧 .35 使 forestPatch
  // 均值 .51→.675 林带系统性变密;补回均值,对比(斜率)保留新分布。
  const forestPatch = .185 + .65 * (0.5 + 0.5
    * fbm2(x * 4.5 / plan.height, z * 4.5 / plan.height,
      { octaves: 3, seed: plan.seed + 89 }));
  const forest = plan.forest
    * (1 - sstep(treeline - .04, treeline + .09, h01 + patch * .05))
    * (1 - sstep(.95, 1.7, slope)) // 前坡 tan 坡角常 >1,旧门 .62 把林带全杀(ridge-station 实证 forest 占比 .08)
    * forestPatch * (1 - snow)
    // 沟湿润林密/肋露岩:均值守恒(.55+1.27·.42≈旧 .74+.82·.45),
    // 斜率加大补 channel 对比变窄(sd .183→.148),保沟/肋林密比。
    * (.55 + 1.27 * channel);
  const rock = clamp(1 - snow - forest, 0, 1);
  return { h, h01, slope, sun, snow, forest: clamp(forest, 0, 1), rock, rib, patch, channel };
}
// 顶点色:林(深蓝绿,沟暗肋亮)/岩(蓝灰-暖灰斑块+落水线竖纹)/
// 雪(向阳暖白,背阴蓝影),末端可选大气透视烘焙(后/高更雾)。
export function bandColor(plan, x, z, w = bandWeights(plan, x, z)) {
  const streak = 0.5 + 0.5 * fbm2(x * 22 / plan.height, w.h01 * 2.2,
    { octaves: 2, seed: plan.seed + 97 });
  const coastal = plan.palette === 'coastal';
  const rockWarm = coastal ? [.36, .40, .36] : [.42, .38, .34];
  const rockCool = coastal ? [.30, .40, .42] : [.34, .38, .44];
  // rib 亮度因子按修复后 rib 均值 .69 重标定(旧 .78+.42rib/.52+.95rib
  // 对偏置均值 .34 标定,不改则岩/林系统性提亮约 15%/39% 且林色溢出):
  // 岩 .63+.42rib 均值守恒;林 .47+.55rib 均值守恒且低 rib 不负。
  // streak 因子 .53+.58·streak:streak 均值随 hash 修复 .245→.5,
  // 截距补回均值(旧 .68+.58·streak 会使岩面系统性提亮约 18%)。
  const rockC = rockWarm.map((v, i) => lerp(v, rockCool[i],
    clamp(.5 + w.patch * .7, 0, 1)) * (.53 + .58 * streak) * (.63 + .42 * w.rib));
  const forestC = (coastal ? [.15, .30, .20] : [.13, .22, .17]).map(v => v * (.47 + .55 * w.rib));
  const snowC = [.93, .95, .99].map((v, i) =>
    lerp(v, [.72, .80, .94][i], clamp(-w.sun, 0, 1) * .8));
  // 截距 .58:同 forestPatch,fbm2 均值修复后补回 vegPatch 均值
  // (旧 .72 使林色系统性提亮约 16%)。
  const vegPatch = .58 + .55 * (0.5 + 0.5
    * fbm2(x * 13 / plan.height, z * 13 / plan.height,
      { octaves: 3, seed: plan.seed + 103 }));
  const forestP = forestC.map(v => v * vegPatch);
  let c = [0, 1, 2].map(i =>
    rockC[i] * w.rock + forestP[i] * w.forest + snowC[i] * w.snow);
  const gullyShade = 1 - .34 * (w.channel ?? 0) * (1 - w.snow)
    + .10 * Math.max(0, w.rib - .7);
  c = c.map(v => v * gullyShade);
  const norm = Math.max(w.rock + w.forest + w.snow, 1e-6);
  c = c.map(v => v / norm);
  if (plan.haze > 0) {
    const depth01 = clamp(.5 - z / plan.depth + w.h01 * .22, 0, 1);
    const k = plan.haze * (.22 + .78 * depth01);
    c = c.map((v, i) => lerp(v, plan.hazeColor[i], k));
  }
  // 顶点色是线性工作空间:色板按 sRGB 创作,写入前解码(直写=双转换洗白,
  // 岩 .42 读 .68、雾色近白,雪岭读光滑白锥;ridge-station 实证)
  return c.map(v => srgbToLinear(clamp(v, 0, 1)));
}

// ---- 剪影审计(纯函数:吃高度采样数组,锥体负对照同口径) ----
// peakCount:突出度 >= prominence(相对峰高)且高 >= 35% 峰高的峰数;
// straightRatio:约 4.7% 脊宽窗口内剖面与弦线最大偏差 <0.4% 峰高
// 的窗口占比(直边剪影趋近 1,真脊低;逐段斜率差口径在密采样下失效);
// slopeVariance:归一斜率方差(锥体两值分布方差结构单一,真脊分布宽)。
export function silhouetteAudit(samples, { prominence = .045 } = {}) {
  const n = samples.length;
  const mx = Math.max(...samples, 1e-9);
  const h = samples.map(v => v / mx);
  const slopes = [];
  for (let i = 0; i < n - 1; i++) slopes.push(h[i + 1] - h[i]);
  const maxSlope = Math.max(...slopes.map(Math.abs), 1e-9);
  const win = Math.max(4, Math.round(n * .047));
  let straight = 0, windows = 0;
  for (let i = 0; i + win < n; i++) {
    windows++;
    let dev = 0;
    for (let j = 1; j < win; j++) {
      const chord = h[i] + (h[i + win] - h[i]) * j / win;
      dev = Math.max(dev, Math.abs(h[i + j] - chord));
    }
    if (dev < .004) straight++;
  }
  const mean = slopes.reduce((a, b) => a + b, 0) / Math.max(slopes.length, 1);
  const slopeVariance = slopes.reduce((a, b) => a + (b - mean) ** 2, 0)
    / Math.max(slopes.length, 1);
  // 峰突出度:向两侧延伸至更高峰或边缘,取两侧鞍部较高者
  const peaks = [];
  for (let i = 1; i < n - 1; i++) {
    if (!(h[i] >= h[i - 1] && h[i] > h[i + 1] && h[i] >= .35)) continue;
    let lMin = h[i], rMin = h[i];
    for (let j = i - 1; j >= 0 && h[j] <= h[i]; j--) lMin = Math.min(lMin, h[j]);
    for (let j = i + 1; j < n && h[j] <= h[i]; j++) rMin = Math.min(rMin, h[j]);
    const prom = h[i] - Math.max(lMin, rMin);
    if (prom >= prominence) peaks.push({ i, h: h[i], prominence: prom });
  }
  // 合并相邻同峰抖动(间距 < 2% 采样宽取高者)
  const merged = [];
  for (const p of peaks) {
    const last = merged[merged.length - 1];
    if (last && p.i - last.i < n * .02) {
      if (p.h > last.h) merged[merged.length - 1] = p;
    } else merged.push(p);
  }
  let saddleMin = 1;
  for (let k = 0; k < merged.length - 1; k++) {
    let mn = 1;
    for (let i = merged[k].i; i <= merged[k + 1].i; i++) mn = Math.min(mn, h[i]);
    saddleMin = Math.min(saddleMin,
      mn / Math.min(merged[k].h, merged[k + 1].h));
  }
  return {
    peakCount: merged.length,
    peaks: merged.map(p => ({ at: p.i / (n - 1), h: p.h, prominence: p.prominence })),
    straightRatio: windows ? straight / windows : 1,
    slopeVariance,
    slopeStd: Math.sqrt(slopeVariance),
    maxSlope,
    saddleRatio: merged.length > 1 ? saddleMin : null,
    maxHeight: mx,
  };
}
// 整件审计:剪影 + 分带面积占比(规则采样,确定性)
export function ridgeAudit(plan) {
  const sil = silhouetteAudit(ridgeProfile(plan, 257));
  let snow = 0, forest = 0, rock = 0, cnt = 0;
  let gF = 0, gN = 0, rF = 0, rN = 0, gL = 0, rL = 0;
  const nx = 96, nz = 48;
  const hs = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++)
    hs.push(ridgeHeight(plan,
      lerp(-plan.width / 2, plan.width / 2, i / (nx - 1)),
      lerp(-plan.depth / 2, plan.depth / 2, j / (nz - 1))));
  const dx = plan.width / (nx - 1), dz = plan.depth / (nz - 1);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = lerp(-plan.width / 2, plan.width / 2, i / (nx - 1));
    const z = lerp(-plan.depth / 2, plan.depth / 2, j / (nz - 1));
    const gx = (hs[j * nx + Math.min(i + 1, nx - 1)]
      - hs[j * nx + Math.max(i - 1, 0)]) / (2 * dx);
    const gz = (hs[Math.min(j + 1, nz - 1) * nx + i]
      - hs[Math.max(j - 1, 0) * nx + i]) / (2 * dz);
    const slope = Math.hypot(gx, gz);
    const sun = slope > 1e-6 ? clamp(-gz / slope, -1, 1) : 0;
    const w = bandWeights(plan, x, z, { h: hs[j * nx + i], slope, sun });
    snow += w.snow; forest += w.forest; rock += w.rock; cnt++;
    const lum = bandColor(plan, x, z, w).reduce((a,v)=>a+v,0)/3;
    // 沟/肋分类阈值按 hash 修复后分布重标定(channel q75≈.52、
    // rib q75≈.86;旧 .45/.72 对偏置分布标定,修复后 rib>.72 占
    // 近半样本不再是肋顶)。取约 top 20% 两端对照。
    if (w.channel > .58 && w.h01 > .08 && w.h01 < .8) { gF += w.forest; gL += lum; gN++; }
    if (w.rib > .90 && w.h01 > .08 && w.h01 < .8) { rF += w.forest; rL += lum; rN++; }
  }
  return {
    ...sil,
    snowFraction: snow / cnt,
    forestFraction: forest / cnt,
    rockFraction: rock / cnt,
    gullyForest: gN ? gF / gN : null,
    ribForest: rN ? rF / rN : null,
    gullyLum: gN ? gL / gN : null,
    ribLum: rN ? rL / rN : null,
  };
}

// ---- 几何:高度场网格(smooth normals,零贴图) ----
export function distantRidge(THREE, o = {}) {
  const plan = ridgePlan(o);
  const nx = Math.round(lerp(110, 240, plan.detail));
  const nz = Math.round(lerp(44, 104, plan.detail));
  const pos = [], col = [], uv = [], idx = [], hs = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++)
    hs.push(ridgeHeight(plan,
      lerp(-plan.width / 2, plan.width / 2, i / nx),
      lerp(-plan.depth / 2, plan.depth / 2, j / nz)));
  const dx = plan.width / nx, dz = plan.depth / nz, row = nx + 1;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = lerp(-plan.width / 2, plan.width / 2, i / nx);
    const z = lerp(-plan.depth / 2, plan.depth / 2, j / nz);
    const gx = (hs[j * row + Math.min(i + 1, nx)]
      - hs[j * row + Math.max(i - 1, 0)]) / (2 * dx);
    const gz = (hs[Math.min(j + 1, nz) * row + i]
      - hs[Math.max(j - 1, 0) * row + i]) / (2 * dz);
    const slope = Math.hypot(gx, gz);
    const sun = slope > 1e-6 ? clamp(-gz / slope, -1, 1) : 0;
    const w = bandWeights(plan, x, z, { h: hs[j * row + i], slope, sun });
    pos.push(x, w.h, z);
    col.push(...bandColor(plan, x, z, w));
    uv.push(i / nx, j / nz);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + nx + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = stdMat(THREE, 0xffffff, .96, { vertexColors: true });
  const m = new THREE.Mesh(geo, mat);
  m.name = 'distant-ridge';
  m.castShadow = false;
  m.receiveShadow = false;
  const g = new THREE.Group();
  g.add(m);
  g.userData.plan = plan;
  g.userData.audit = ridgeAudit(plan);
  return g;
}

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 distantRidge 保留兼容。
export { distantRidge as makeDistantRidge };
