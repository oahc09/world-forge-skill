// tissue-system.js @approx — 生物组织生成件: SSS透光/皮肤血色/毛发毛流/羽毛结构色/鳞片。
// 病灶: 皮肤=同参塑料(耳鼻指尖不透光、明暗界线硬、无血色分区)、毛发=钢丝刷
// (方向随机/单层/无成簇/高光是圆点不是沿毛干的带)、羽毛=贴纸(无羽序叠压、
// 结构色烘成固定色不随视角变)、鳞片=等大平铺法线(轮廓无锯齿、叠向可逆)。
// 理论/参数唯一事实源 spec/biological-assets.md §13(组织光学总纲+五子系统);
// 本文件只留 Three.js 参考实现, 纯函数核可 node 单测(tests/tissue.test.mjs)。
// 五件:
//  1) 组织光学纯核: Burley 归一化扩散剖面(R>G>B 穿透)、Beer-Lambert 透射、
//     黑色素×血红蛋白双参数肤色(吸收谱指数衰减, 非贴图撒红)、wrap 漫反射、
//     背光透射项(Jimenez 式 pow(dot(V,-L))×exp(-厚度·衰减))。
//  2) makeSkinMaterial: MeshPhysicalMaterial + onBeforeCompile 注入明暗界线
//     暖色带(扩散软化 terminator)+ 背光透射(薄处透红); 厚度走 uniform 或
//     逐顶点 aThickness 属性(烘焙厚度图等价物), 血色走分区 uniform。
//  3) 毛发: flowFieldAt 毛流场驱动成簇双层毛束卡(一卡一簇, 卡内程序化分股
//     alpha、簇内向簇尖汇聚、agouti 三段色带、长度梯度、相机面密度预算),
//     Kajiya-Kay 双高光带+根部 AO+背光 TT+逆光毛缘 rim(§13.7 针刺壳层修复)。
//  3b) 内耳壳 makeEarShell: 凹面杯形+厚度场+放射血管距离场+背光透射。
//  4) 羽毛: 非对称羽片(外侧窄=飞羽标志)+ 羽轴隆起 + 羽枝人字脊几何,
//     iridescence 薄膜干涉给结构色(视角相关, 禁烘固定色); 羽扇按羽序叠压
//     (覆羽压飞羽基部, 后缘压前缘)。
//  5) 鳞片: 叠瓦布局纯核(后缘压前缘/大小梯度/行间错位)+ 实例化穹顶鳞片,
//     clearcoat 黏液镜面 + iridescence 鸟嘌呤结构色, 缝下暗色铰链皮。
// 诚实边界:
//  - SSS 是经验近似(wrap+界线带+背光透射), 非真 BSSRDF/屏幕空间扩散模糊;
//    大面积柔光渗透(光斑扩散半径)须影视档真 SSS 或 SSS blur pass, 见 spec §13.1 分级。
//  - 毛发是带状毛束(card strand)非单根圆柱; alpha 排序问题靠不透明带回避,
//    代价是近景单根不可读。Kajiya-Kay 无 TT 真透射焦散, 背光项为经验补。
//  - 结构色用 three iridescence 薄膜模型近似羽小枝/鸟嘌呤多层干涉, 峰值
//    波长公式在纯核(thinFilmPeak)供标定, 不是光谱渲染。
//  - 自定义毛发 ShaderMaterial 不接收阴影; 皮肤/羽毛/鳞片走 Physical 接收。
// THREE 由调用方注入, 本文件零外部依赖。
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const sat = x => clamp(x, 0, 1);
const TAU = Math.PI * 2;
// 确定性种子 RNG(mulberry32), 与 forms/kit 同族; 禁止 Math.random 进生成路径
export const rng = seed => {
  let a = seed >>> 0 || 1;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296; };
};

// ================= 纯函数核: 组织光学 =================
// Burley 归一化扩散剖面 R(r)=[exp(-r/d)+exp(-r/(3d))]/(8π·d·r), d=扩散半径/通道。
// r→0 发散是剖面本性(点源), 采样时以 minR 钳制; 积分归一由常数保证。
export const diffusionProfile = (r, d, minR = 1e-4) => {
  const rr = Math.max(r, minR), dd = Math.max(d, 1e-6);
  return (Math.exp(-rr / dd) + Math.exp(-rr / (3 * dd))) / (8 * Math.PI * dd * rr);
};
// 组织扩散半径预设(mm, RGB 三通道; 红光穿透最深是皮肤身份项)。tuned 起始预算,
// 量级对齐公开 SSS 文献的皮肤/蜡/大理石剖面, 须按场景尺度换算: d_scene=d_mm/1000×scale。
export const TISSUE_PRESETS = {
  skin:  { radiusMm: [2.2, 1.1, 0.60], sssColor: [0.85, 0.32, 0.22], wrap: 0.45 },
  ear:   { radiusMm: [2.6, 1.3, 0.70], sssColor: [0.95, 0.30, 0.20], wrap: 0.55 },
  lip:   { radiusMm: [1.8, 0.9, 0.50], sssColor: [0.90, 0.28, 0.24], wrap: 0.50 },
  palm:  { radiusMm: [1.2, 0.7, 0.40], sssColor: [0.80, 0.38, 0.30], wrap: 0.35 },
  wax:   { radiusMm: [3.5, 2.2, 1.40], sssColor: [0.95, 0.62, 0.34], wrap: 0.60 },
  leaf:  { radiusMm: [1.6, 1.2, 0.80], sssColor: [0.45, 0.80, 0.30], wrap: 0.50 },
};
// Beer-Lambert: 透射率 exp(-σ·厚度), σ 逐通道。厚度与 σ 单位互逆(mm↔1/mm)。
export const beerLambert = (thickness, sigmaRGB) =>
  sigmaRGB.map(s => Math.exp(-Math.max(0, thickness) * s));
// 由衰减色/距离反推 σ(与 Physical attenuationColor/Distance 同口径):
// 在 distance 处透射率=attenuationColor → σ=-ln(color)/distance
export const sigmaFromAttenuation = (colorRGB, distance) =>
  colorRGB.map(c => -Math.log(clamp(c, 1e-4, 1)) / Math.max(distance, 1e-6));
// wrap 漫反射: 把兰伯特界线向背光侧推 wrap 量, 模拟扩散软化 terminator。
// 能量纪律: 分母 (1+wrap) 归一, wrap=0 退化为兰伯特; 只加界线带不提亮全场。
export const wrapDiffuse = (ndotl, wrap) =>
  sat((ndotl + wrap) / (1 + wrap));
// 明暗界线暖色带: 带心在 ndotl≈-wrap/2 附近(光刚绕过界线、红光先到), 两侧衰减。
export const terminatorBand = (ndotl, wrap) => {
  const c = -wrap * 0.5, w = 0.45 + wrap * 0.5;
  const t = sat(1 - Math.abs(ndotl - c) / w);
  return t * t * (3 - 2 * t);
};
// 背光透射(Jimenez 式): 视线对准光源反方向且组织薄时透亮。
// thicknessNorm∈[0,1] 归一化厚度(0=耳廓薄边,1=躯干厚处); 返回 [0,1] 强度。
export const backlightTransmission = (viewDotMinusLight, thicknessNorm,
  { power = 3.5, attenuation = 3.2, scale = 1 } = {}) =>
  Math.pow(sat(viewDotMinusLight), power)
    * Math.exp(-sat(thicknessNorm) * attenuation) * scale;

// ---- 皮肤血色: 黑色素×血红蛋白双参数 ----
// 原理: 表皮黑色素吸收谱随波长减小而增强(蓝光吸收最强→肤色偏暖),
// 真皮血红蛋白在绿/蓝有吸收峰(氧合偏红、脱氧偏紫青)。肤色=散射基底×
// exp(-(melanin·A_mel + hemoglobin·A_hb)), 两参数独立调, 不许用单色贴图冒充。
// 吸收向量为 tuned 起始量级(相对值), 不是医学/肤色鉴定依据。
export const MELANIN_ABSORB = [0.85, 1.30, 1.85];
export const HEMO_OXY_ABSORB = [0.22, 1.05, 0.85];   // 氧合: 绿吸收强→红
export const HEMO_DEOXY_ABSORB = [0.55, 0.80, 0.95]; // 脱氧: 红吸收相对增强→暗紫青(静脉)
export function skinColorFromPigments({ melanin = 0.35, hemoglobin = 0.45,
  oxygenation = 0.85, base = [0.93, 0.89, 0.85] } = {}) {
  const m = clamp(melanin, 0, 2), h = clamp(hemoglobin, 0, 2), o = sat(oxygenation);
  return base.map((b, i) => {
    const hb = HEMO_OXY_ABSORB[i] * o + HEMO_DEOXY_ABSORB[i] * (1 - o);
    return clamp(b * Math.exp(-(m * MELANIN_ABSORB[i] + h * hb)), 0, 1);
  });
}
// 分区血色/油光起始表(相对量): blood=血供强度, oil=油脂(粗糙度反比),
// thickness=归一化厚度。分区同参=塑料, 见 spec §13.2。
export const SKIN_ZONES = {
  cheek:    { blood: 1.00, oil: 0.35, thickness: 0.55, roughness: 0.52 },
  forehead: { blood: 0.55, oil: 0.85, thickness: 0.60, roughness: 0.38 },
  noseWing: { blood: 0.90, oil: 0.90, thickness: 0.30, roughness: 0.36 },
  ear:      { blood: 0.95, oil: 0.25, thickness: 0.12, roughness: 0.50 },
  fingertip:{ blood: 0.90, oil: 0.20, thickness: 0.22, roughness: 0.48 },
  lip:      { blood: 1.15, oil: 0.55, thickness: 0.28, roughness: 0.34 },
  palm:     { blood: 0.70, oil: 0.10, thickness: 0.85, roughness: 0.72 },
  jointIn:  { blood: 0.60, oil: 0.30, thickness: 0.40, roughness: 0.58 },
  back:     { blood: 0.40, oil: 0.45, thickness: 0.80, roughness: 0.60 },
  vein:     { blood: 0.80, oil: 0.30, thickness: 0.45, roughness: 0.50, oxygenation: 0.25 },
};

// ================= 纯函数核: 毛发毛流 =================
// Kajiya-Kay 高光: 高光带垂直于毛干方向, 强度∝(sin∠(T,H))^exp。
// shift 沿毛干挪动高光带位置(主高光偏尖 shift>0, 次高光偏根 shift<0 且带色),
// 是 Marschner R(表面反射)/TRT(内反射)双带的可标定近似。
export const kajiyaKay = (tDotH, exponent) =>
  Math.pow(Math.sqrt(Math.max(0, 1 - tDotH * tDotH)), exponent);
export function hairLobes(tDotH, { primaryExp = 90, secondaryExp = 28,
  primaryShift = 0.10, secondaryShift = -0.06 } = {}) {
  // shift 以 tDotH 偏移近似沿毛干的法线倾斜(鳞片层倾角), 钳制防越界
  const p = kajiyaKay(clamp(tDotH + primaryShift, -1, 1), primaryExp);
  const s = kajiyaKay(clamp(tDotH + secondaryShift, -1, 1), secondaryExp);
  return { primary: p, secondary: s };
}
// 毛流场: 基向 baseDir 投影到切平面 + 毛旋(whorl 奇点绕转) + 重力下垂 droop。
// pos/normal/baseDir 为 [x,y,z] 数组; 返回单位切向 [x,y,z]。
// 毛旋: 距 whorlCenter 越近绕转越强(头顶旋/背部旋的拓扑签名), 方向 whorlDir=±1。
export function flowFieldAt(pos, normal, { baseDir = [0, -1, 0], whorlCenter = null,
  whorlStrength = 0, whorlRadius = 0.35, whorlDir = 1, droop = 0.25 } = {}) {
  const n = norm3(normal);
  let f = sub3(baseDir, scale3(n, dot3(baseDir, n)));       // 基向投影切平面
  if (len3(f) < 1e-5) f = anyTangent(n);                     // 基向与法线平行: 任取切向
  f = norm3(f);
  if (whorlCenter && whorlStrength > 0) {
    const toC = sub3(whorlCenter, pos), d = len3(toC);
    const w = whorlStrength * Math.exp(-(d * d) / (whorlRadius * whorlRadius));
    if (w > 1e-4 && d > 1e-6) {
      const radial = norm3(sub3(toC, scale3(n, dot3(toC, n))));
      const swirl = scale3(norm3(cross3(n, radial)), whorlDir); // 绕法线的切向环流
      f = norm3(add3(scale3(f, 1 - Math.min(w, 0.92)), scale3(swirl, Math.min(w, 0.92))));
    }
  }
  if (droop > 0) { // 重力下垂: 向 -Y 切向分量倾斜, 毛尖由几何弯曲再放大
    const g = sub3([0, -1, 0], scale3(n, -n[1]));
    if (len3(g) > 1e-5) f = norm3(add3(f, scale3(norm3(g), droop)));
  }
  return f;
}
// 成簇: 簇心种子 + 簇内收拢。返回每根毛的簇 id 与向簇心收拢的偏移因子。
// 均匀单根=植绒; 簇间见皮、簇内同向才是真毛。clumpPull∈[0,1] 收拢度。
export function clumpAssignment(count, clumps, seed = 1) {
  const rand = rng(seed), out = [];
  for (let i = 0; i < count; i++)
    out.push({ clump: Math.floor(rand() * clumps), phase: rand() });
  return out;
}
// 毛长分区/色带: 根→尖颜色插值(根浅尖深或反之是物种签名), t∈[0,1]
export const strandColorAt = (rootRGB, tipRGB, t) =>
  rootRGB.map((c, i) => c + (tipRGB[i] - c) * sat(t));
// 方向场一致性审计: 毛向与场向点积均值; <0.7 判钢丝刷(方向随机期望≈0)
export function auditFlowAlignment(strandDirs, fieldDirs) {
  if (!strandDirs.length || strandDirs.length !== fieldDirs.length)
    return { meanDot: 0, pass: false, n: 0 };
  let s = 0;
  for (let i = 0; i < strandDirs.length; i++)
    s += dot3(norm3(strandDirs[i]), norm3(fieldDirs[i]));
  const meanDot = s / strandDirs.length;
  return { meanDot: +meanDot.toFixed(3), pass: meanDot >= 0.7, n: strandDirs.length };
}

// ================= 纯函数核: 羽毛结构色 =================
// 薄膜干涉峰值波长: 2·n·d·cosθ=m·λ, 取使 λ 落可见光的级次 m。
// 视角变斜(cosθ 减小)→峰值蓝移, 这是结构色与色素色的判别签名。
export function thinFilmPeak(cosTheta, thicknessNm = 320, ior = 1.45, order = 0) {
  const opd = 2 * ior * thicknessNm * clamp(cosTheta, 0.05, 1);
  if (order > 0) { const lam = opd / order;  // 锁定级次: 同一干涉级随角度连续蓝移
    return lam >= 380 && lam <= 780 ? lam : null; }
  let best = null;
  for (let m = 1; m <= 4; m++) {
    const lam = opd / m;
    if (lam >= 380 && lam <= 780 && (best === null || Math.abs(lam - 550) < Math.abs(best - 550)))
      best = lam;
  }
  return best; // null=峰值不在可见光(该角度无结构色, 只剩色素色)
}
// 波长→近似 RGB(标定/预览用, 非光谱渲染); 380–780nm 外返回黑
export function wavelengthToRGB(nm) {
  if (nm < 380 || nm > 780) return [0, 0, 0];
  let r, g, b;
  if (nm < 440) { r = (440 - nm) / 60; g = 0; b = 1; }
  else if (nm < 490) { r = 0; g = (nm - 440) / 50; b = 1; }
  else if (nm < 510) { r = 0; g = 1; b = (510 - nm) / 20; }
  else if (nm < 580) { r = (nm - 510) / 70; g = 1; b = 0; }
  else if (nm < 645) { r = 1; g = (645 - nm) / 65; b = 0; }
  else { r = 1; g = 0; b = 0; }
  const fall = nm < 420 ? 0.35 + 0.65 * (nm - 380) / 40
    : nm > 700 ? 0.35 + 0.65 * (780 - nm) / 80 : 1;
  return [r * fall, g * fall, b * fall];
}
// 羽片半宽剖面: t 沿羽轴 0=根 1=尖; 外侧(vaneOuter)窄于内侧是飞羽标志,
// asym=外/内宽比(飞羽≈0.45–0.65, 体羽≈0.85–1)。根部绒毛段 t<downyFrac 无钩连→窄而蓬。
export function featherHalfWidths(t, width, { asym = 0.55, downyFrac = 0.18 } = {}) {
  const tt = sat(t);
  const profile = Math.sin(Math.PI * Math.pow(tt, 0.72)) ** 0.55; // 根窄-中宽-尖收
  const downy = tt < downyFrac ? 0.35 + 0.65 * (tt / downyFrac) : 1;
  const inner = width * 0.5 * profile * downy;
  return { inner, outer: inner * asym };
}
// 羽枝角: 羽枝与羽轴夹角(度), 近根陡(≈55°)近尖浅(≈35°), 人字纹由此生
export const barbAngleDeg = t => 55 - 20 * sat(t);

// ================= 纯函数核: 鳞片叠瓦 =================
// 叠瓦布局: rows 沿体轴(头→尾), cols 环向; 后行压前行(鳞尖朝尾, 水流顺鳞),
// 行间半错位, 大小梯度 sizeHead→sizeTail, z 序后行更高(压在前行之上)。
// 坐标: x 环向, y 沿体轴(0=头侧), 返回每片 {x,y,row,col,size,z,tilt}。
export function scaleLayout({ rows = 10, cols = 14, width = 1.4, length = 1.6,
  overlap = 0.45, sizeHead = 0.8, sizeTail = 1.15, seed = 3 } = {}) {
  const rand = rng(seed), out = [];
  const rowGap = length / rows, colGap = width / cols;
  for (let r = 0; r < rows; r++) {
    const v = rows === 1 ? 0 : r / (rows - 1);
    const size = (sizeHead + (sizeTail - sizeHead) * v) * colGap * 1.55;
    for (let c = 0; c < cols; c++) {
      const stagger = (r % 2) * 0.5;
      out.push({
        x: ((c + stagger) % cols) * colGap - width / 2 + colGap / 2,
        y: r * rowGap, row: r, col: c,
        size: +(size * (0.92 + rand() * 0.16)).toFixed(4),
        z: +(r * 0.006).toFixed(4),              // 后行压前行: z 递增
        tilt: +(0.10 + overlap * 0.22 + (rand() - 0.5) * 0.05).toFixed(3), // 鳞尖翘起角
        shade: +(0.88 + rand() * 0.24).toFixed(3),
      });
    }
  }
  return out;
}
// 叠瓦审计: 重叠率=1-行距/鳞长 目标 0.3–0.65; z 序后行>前行(逆序=逆鳞 FAIL)
export function auditScaleOverlap(layout, { length = 1.6, rows = 10 } = {}) {
  if (!layout.length) return { ratio: 0, zOrdered: false, pass: false };
  const rowGap = length / rows;
  const avgSize = layout.reduce((s, f) => s + f.size, 0) / layout.length;
  const ratio = 1 - rowGap / (avgSize * 1.25); // 鳞长≈1.25×鳞宽
  const zByRow = {};
  for (const f of layout) zByRow[f.row] = Math.max(zByRow[f.row] ?? -1, f.z);
  const zs = Object.keys(zByRow).sort((a, b) => a - b).map(k => zByRow[k]);
  const zOrdered = zs.every((z, i) => i === 0 || z > zs[i - 1]);
  return { ratio: +ratio.toFixed(3), zOrdered,
    pass: ratio >= 0.25 && ratio <= 0.7 && zOrdered };
}

// ---- vec3 小工具(纯核用数组, 不依赖 THREE) ----
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = a => Math.hypot(a[0], a[1], a[2]);
const scale3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]];
const norm3 = a => { const l = len3(a) || 1; return scale3(a, 1 / l); };
const anyTangent = n => norm3(cross3(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));

// ================= THREE 生成件: 皮肤 =================
// opts: zone(SKIN_ZONES 键)或显式 blood/oil/thickness/roughness; melanin/hemoglobin
// 定基色; lightDir/lightColor 须与场景主光一致(注入项用 uniform 光, 非场景光探针);
// thicknessAttr=true 时逐顶点 aThickness[0,1] 覆盖 uniform(耳廓薄边烘焙)。
export function makeSkinMaterial(THREE, opts = {}) {
  const zone = SKIN_ZONES[opts.zone] || {};
  const preset = TISSUE_PRESETS[opts.preset || 'skin'];
  const blood = opts.blood ?? zone.blood ?? 0.7;
  const thickness = opts.thickness ?? zone.thickness ?? 0.55;
  const baseRGB = opts.colorRGB || skinColorFromPigments({
    melanin: opts.melanin ?? 0.35, hemoglobin: (opts.hemoglobin ?? 0.45) * blood,
    oxygenation: opts.oxygenation ?? zone.oxygenation ?? 0.85 });
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(...baseRGB),
    roughness: opts.roughness ?? zone.roughness ?? 0.52,
    metalness: 0, envMapIntensity: opts.envMapIntensity ?? 0.45,
    sheen: 0.35, sheenRoughness: 0.55,   // 毳毛掠射光泽, 防纯镜面塑料
    sheenColor: new THREE.Color(1.0, 0.82, 0.72),
    specularIntensity: 0.55, ior: 1.4,
  });
  const uniforms = {
    uTisLightDir: { value: new THREE.Vector3(...(opts.lightDir || [0.5, 0.7, 0.6])).normalize() },
    uTisLightColor: { value: new THREE.Color(opts.lightColor ?? 0xfff1dd) },
    uTisSssColor: { value: new THREE.Color(...(opts.sssColor || preset.sssColor)) },
    uTisWrap: { value: opts.wrap ?? preset.wrap },
    uTisThickness: { value: thickness },
    uTisTransmit: { value: opts.transmit ?? 0.85 },
    uTisBand: { value: opts.band ?? 0.38 },
    uTisBlood: { value: blood },
  };
  const useAttr = !!opts.thicknessAttr;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {',
        `varying vec3 vTisWorldPos; varying vec3 vTisWorldNormal; varying float vTisThick;
         ${useAttr ? 'attribute float aThickness;' : ''}\nvoid main() {`)
      .replace('#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vTisWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vTisWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
         vTisThick = ${useAttr ? 'aThickness' : '0.0'};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {',
        `uniform vec3 uTisLightDir, uTisLightColor, uTisSssColor;
         uniform float uTisWrap, uTisThickness, uTisTransmit, uTisBand, uTisBlood;
         varying vec3 vTisWorldPos; varying vec3 vTisWorldNormal; varying float vTisThick;
         void main() {`)
      .replace('#include <aomap_fragment>',
        `#include <aomap_fragment>
         { // tissue-system: terminator 暖色带 + 背光透射(经验 SSS, 非真 BSSRDF)
           vec3 tisN = normalize(vTisWorldNormal);
           vec3 tisL = normalize(uTisLightDir);
           vec3 tisV = normalize(cameraPosition - vTisWorldPos);
           float tisNdotL = dot(tisN, tisL);
           float tisWrapD = clamp((tisNdotL + uTisWrap) / (1.0 + uTisWrap), 0.0, 1.0);
           float tisC = -uTisWrap * 0.5, tisW = 0.45 + uTisWrap * 0.5;
           float tisT = clamp(1.0 - abs(tisNdotL - tisC) / tisW, 0.0, 1.0);
           float tisBand = tisT * tisT * (3.0 - 2.0 * tisT);
           float tisThick = ${useAttr ? 'clamp(vTisThick, 0.0, 1.0)' : 'uTisThickness'};
           float tisBack = pow(clamp(dot(tisV, -tisL), 0.0, 1.0), 3.5)
                         * exp(-tisThick * 3.2);
           vec3 tisSss = uTisSssColor * uTisLightColor
             * (tisBand * uTisBand * (0.35 + 0.65 * tisWrapD)
                + tisBack * uTisTransmit) * (0.45 + 0.55 * uTisBlood);
           reflectedLight.directDiffuse += tisSss;
         }`);
  };
  mat.customProgramCacheKey = () => 'tissue-skin-' + (useAttr ? 'attr' : 'uniform');
  mat.userData.tissueUniforms = uniforms; // 调用方更新光向: mat.userData.tissueUniforms.uTisLightDir
  return mat;
}

// ================= THREE 生成件: 毛发 =================
// 毛束带几何: roots=[{pos:[x,y,z], normal, flow, len, wid, rootRGB, tipRGB, phase}]
// 每根 3 段带, 中心线沿 flow 弯垂(根沿法线出、尖顺流+下垂), 宽 (1-t)^0.7 收分。
export function strandGeometry(THREE, roots, { segments = 3 } = {}) {
  // 毛束卡(tuft card): 一卡=一簇毛, 宽剖面根窄-中宽-尖收, 片元内程序化
  // 分股(alpha 子股)使卡内见单根间隙; 等宽窄带+高根尖色差=针刺壳层(§13.7)。
  const pos = [], col = [], aT = [], aTan = [], aNorm = [], aU = [], aPhase = [], idx = [];
  let base = 0;
  for (const r of roots) {
    const n = norm3(r.normal), f = norm3(r.flow);
    const side = norm3(cross3(n, f));
    const phase = r.phase ?? 0.5, sway = r.sway ?? 0;
    const jitter = 0.94 + 0.12 * ((phase * 7.31) % 1);   // 簇间明度差, 防均匀植绒
    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      // 中心线贴体: 法线抬升小(毛贴皮走), 流向分量主导, 尖下垂+侧弯
      const lift = Math.pow(1 - t, 1.6) * 0.20 + 0.015;
      const along = Math.pow(t, 1.12);
      const lat = sway * Math.sin(Math.PI * t) * 0.10;
      const c = add3(r.pos, add3(add3(scale3(f, along * r.len),
        scale3(n, lift * r.len - t * t * (r.droop ?? 0.12) * r.len)),
        scale3(side, lat * r.len)));
      const profile = (0.38 + 0.62 * Math.sin(Math.PI * Math.pow(t, 0.75) * 0.88))
        * (1 - 0.45 * t);
      const w = r.wid * profile * 0.5;
      // 三段色带(agouti): 根->中段(bandT)->尖, 中段最亮/尖端转深是针毛签名
      let rgb;
      if (r.midRGB) {
        const bt = r.bandT ?? 0.55;
        rgb = t < bt ? strandColorAt(r.rootRGB, r.midRGB, t / bt)
                     : strandColorAt(r.midRGB, r.tipRGB, (t - bt) / (1 - bt));
      } else rgb = strandColorAt(r.rootRGB, r.tipRGB, t);
      rgb = rgb.map(v => Math.min(1, v * jitter));
      const tan = norm3(add3(scale3(f, 0.55 + 0.45 * t), scale3(n, 0.45 * (1 - t))));
      for (const sgn of [-1, 1]) {
        pos.push(c[0] + side[0] * w * sgn, c[1] + side[1] * w * sgn, c[2] + side[2] * w * sgn);
        col.push(...rgb); aT.push(t); aTan.push(...tan); aNorm.push(...n);
        aU.push(sgn); aPhase.push(phase);
      }
    }
    for (let s = 0; s < segments; s++) {
      const a = base + s * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    base += (segments + 1) * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1));
  g.setAttribute('aTangent', new THREE.Float32BufferAttribute(aTan, 3));
  g.setAttribute('aBodyNormal', new THREE.Float32BufferAttribute(aNorm, 3));
  g.setAttribute('aU', new THREE.Float32BufferAttribute(aU, 1));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(aPhase, 1));
  g.setIndex(idx);
  return g;
}
const FUR_VERT = /* glsl */`
attribute float aT; attribute vec3 aTangent; attribute vec3 aBodyNormal;
attribute float aU; attribute float aPhase;
varying float vT; varying float vU; varying float vPhase;
varying vec3 vColor, vWorld, vTan, vNorm;
void main(){
  vT = aT; vU = aU; vPhase = aPhase; vColor = color;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vTan = normalize(mat3(modelMatrix) * aTangent);
  vNorm = normalize(mat3(modelMatrix) * aBodyNormal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FUR_FRAG = /* glsl */`
uniform vec3 uLightDir, uLightColor, uSkyAmb, uGroundAmb, uSecondaryTint;
uniform float uPrimaryExp, uSecondaryExp, uSpecStrength, uTransmit;
uniform float uStrandsPerCard, uRootAO, uRimStrength;
varying float vT; varying float vU; varying float vPhase;
varying vec3 vColor, vWorld, vTan, vNorm;
float kk(float tDotH, float e){ return pow(sqrt(max(0.0, 1.0 - tDotH*tDotH)), e); }
void main(){
  // 卡内分股: 子股沿毛长微弯, 股间镂空(alpha-to-coverage 柔边);
  // 无分股的宽卡读作纸片, 无镂空的窄卡读作针(§13.7)。
  float x = vU * 0.5 + 0.5 + sin(vT * 2.6 + vPhase * 6.2831) * 0.035;
  float f = fract(x * uStrandsPerCard + vPhase * 11.0);
  float strand = smoothstep(0.0, 0.20, f) * smoothstep(1.0, 0.80, f);
  float edge = mix(1.0, smoothstep(1.0, 0.55, abs(vU)), 0.45);
  float alpha = clamp(strand * 1.85, 0.0, 1.0) * edge
    * smoothstep(1.0, 0.90, vT) * smoothstep(0.0, 0.06, vT + 0.06);
  if (alpha < 0.30) discard;
  vec3 N = normalize(vNorm); if (!gl_FrontFacing) N = -N;
  vec3 T = normalize(vTan);
  vec3 L = normalize(uLightDir);
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 H = normalize(L + V);
  float wrap = clamp((dot(N, L) + 0.80) / 1.80, 0.0, 1.0);   // 毛层散射软界线
  float rootAO = mix(uRootAO, 1.0, smoothstep(0.0, 0.55, vT));
  vec3 amb = mix(uGroundAmb, uSkyAmb, N.y * 0.5 + 0.5);
  float tDotH = dot(T, H);
  float prim = kk(clamp(tDotH + 0.10, -1.0, 1.0), uPrimaryExp);   // R 带偏尖
  float sec  = kk(clamp(tDotH - 0.06, -1.0, 1.0), uSecondaryExp); // TRT 带偏根带色
  float back = pow(clamp(dot(V, -L), 0.0, 1.0), 2.2);             // TT 背光透射
  float fres = pow(1.0 - abs(dot(N, V)), 3.0);                    // 轮廓毛缘
  vec3 rim = uLightColor * fres * (0.22 + 0.78 * back) * uRimStrength
    * (0.25 + 0.75 * vT);
  vec3 col = vColor * rootAO * (amb + uLightColor * wrap)
    + uLightColor * uSpecStrength * (prim * 0.85 + sec * uSecondaryTint)
      * rootAO * (0.30 + 0.70 * vT)
    + vColor * uLightColor * back * uTransmit * vT
    + rim * (0.35 + 0.65 * vColor);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export function makeFurMaterial(THREE, opts = {}) {
  const uniforms = {
    uLightDir: { value: new THREE.Vector3(...(opts.lightDir || [0.5, 0.7, 0.6])).normalize() },
    uLightColor: { value: new THREE.Color(opts.lightColor ?? 0xfff1dd) },
    uSkyAmb: { value: new THREE.Color(opts.skyAmb ?? 0x5d7ea6).multiplyScalar(0.55) },
    uGroundAmb: { value: new THREE.Color(opts.groundAmb ?? 0x3a2f22).multiplyScalar(0.55) },
    uSecondaryTint: { value: new THREE.Color(...(opts.secondaryTint || [0.72, 0.50, 0.34])) },
    uPrimaryExp: { value: opts.primaryExp ?? 90 },
    uSecondaryExp: { value: opts.secondaryExp ?? 28 },
    uSpecStrength: { value: opts.specStrength ?? 0.55 },
    uTransmit: { value: opts.transmit ?? 0.5 },
    uStrandsPerCard: { value: opts.strandsPerCard ?? 7 },
    uRootAO: { value: opts.rootAO ?? 0.55 },
    uRimStrength: { value: opts.rimStrength ?? 0.55 },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: FUR_VERT, fragmentShader: FUR_FRAG, uniforms,
    vertexColors: true, side: THREE.DoubleSide, alphaToCoverage: true,
  });
  mat.userData.tissueUniforms = uniforms;
  return mat;
}
// 椭球体双层毛: 针毛(长/粗/主色定轮廓)+绒毛(短/密/浅定体积)。
// 成簇是真收拢: 簇心采样+簇内毛向簇尖汇聚(converge), 只拉位置不改向
// 仍是针刺(§13.7)。facing/facingBoost 把密度预算给相机面; lenTop/lenBottom
// 给长度梯度(颊毛下长上短); midRGB 给 agouti 三段色带。
export function makeFurEllipsoid(THREE, opts = {}) {
  const { radii = [1, 0.78, 0.72], guardCount = 2600, underCount = 3400,
    guardLen = 0.30, underLen = 0.17, guardWid = 0.052, underWid = 0.064,
    clumps = 260, clumpSpread = 0.10, converge = 0.55,
    rootRGB = [0.16, 0.10, 0.06], midRGB = null, tipRGB = [0.62, 0.44, 0.26],
    underRootRGB = [0.30, 0.22, 0.15], underMidRGB = null,
    underTipRGB = [0.72, 0.58, 0.40], bandT = 0.55,
    baseDir = [0, -0.25, -1], whorl = null, seed = 7, material,
    facing = null, facingBoost = 0, lenTop = 1, lenBottom = 1,
    guardClumpMix = 0.72, underClumpMix = 0.32 } = opts;
  const rand = rng(seed);
  const gauss = () => (rand() + rand() + rand() - 1.5) / 1.5;  // 近似正态[-1,1]
  const clumpCenters = Array.from({ length: clumps }, () => {
    const u = rand() * 2 - 1, th = rand() * TAU, s = Math.sqrt(1 - u * u);
    const dir = [s * Math.cos(th), u, s * Math.sin(th)];
    const pos = [dir[0] * radii[0], dir[1] * radii[1], dir[2] * radii[2]];
    const normal = norm3([dir[0] / radii[0], dir[1] / radii[1], dir[2] / radii[2]]);
    const flow = flowFieldAt(pos, normal, { baseDir, droop: 0.3,
      ...(whorl ? { whorlCenter: whorl.center, whorlStrength: whorl.strength ?? 0.8,
        whorlRadius: whorl.radius ?? 0.4, whorlDir: whorl.dir ?? 1 } : {}) });
    return { dir, pos, normal, flow, phase: rand() };
  });
  const roots = [];
  const gen = (count, len, wid, rRGB, mRGB, tRGB, layer) => {
    const clumpMix = layer === 'guard' ? guardClumpMix : underClumpMix;
    let placed = 0, guard = 0;
    while (placed < count && guard++ < count * 30) {
      const cl = clumpCenters[Math.floor(rand() * clumps)];
      const clumped = rand() < clumpMix;   // 绒毛均匀打底防簇间空洞, 针毛成簇定绺
      const t1 = anyTangent(cl.normal), t2 = norm3(cross3(cl.normal, t1));
      const ox = gauss() * clumpSpread, oy = gauss() * clumpSpread;
      let dir;
      if (clumped) dir = norm3(add3(cl.dir, add3(scale3(t1, ox), scale3(t2, oy))));
      else { const u = rand() * 2 - 1, th = rand() * TAU, sq = Math.sqrt(1 - u * u);
        dir = [sq * Math.cos(th), u, sq * Math.sin(th)]; }
      if (facing && facingBoost > 0) {          // 相机面加密: 背面少花预算
        const fd = dot3(dir, norm3(facing)) * 0.5 + 0.5;
        if (rand() > (1 - facingBoost) + facingBoost * Math.pow(fd, 1.6)) continue;
      }
      const pos = [dir[0] * radii[0], dir[1] * radii[1], dir[2] * radii[2]];
      const normal = norm3([dir[0] / radii[0], dir[1] / radii[1], dir[2] / radii[2]]);
      let flow = flowFieldAt(pos, normal, { baseDir, droop: 0.3,
        ...(whorl ? { whorlCenter: whorl.center, whorlStrength: whorl.strength ?? 0.8,
          whorlRadius: whorl.radius ?? 0.4, whorlDir: whorl.dir ?? 1 } : {}) });
      const off = Math.hypot(ox, oy);
      const lenGrad = lenBottom + (lenTop - lenBottom) * (dir[1] * 0.5 + 0.5);
      const myLen = len * lenGrad * (0.78 + rand() * 0.5)
        * (1.18 - 0.45 * Math.min(1, off / (clumpSpread * 1.6)));  // 簇心长、簇缘短
      if (converge > 0 && clumped) {             // 向簇尖汇聚: 簇读作一绺而非平行针
        const tip = add3(cl.pos, add3(scale3(cl.flow, len * 0.92),
          scale3(cl.normal, len * 0.10)));
        const toTip = sub3(tip, pos);
        const toTipTan = sub3(toTip, scale3(normal, dot3(toTip, normal)));
        if (len3(toTipTan) > 1e-5)
          flow = norm3(add3(scale3(flow, 1 - converge),
            scale3(norm3(toTipTan), converge)));
      }
      roots.push({ pos, normal, flow, len: myLen,
        wid: wid * (0.8 + rand() * 0.55), rootRGB: rRGB, midRGB: mRGB,
        tipRGB: tRGB, bandT, layer, phase: rand(),   // 相位逐卡独立: 簇内同相位明度=豹纹斑块
        sway: rand() - 0.5, droop: 0.08 + rand() * 0.16 });
      placed++;
    }
  };
  gen(underCount, underLen, underWid, underRootRGB, underMidRGB, underTipRGB, 'under');
  gen(guardCount, guardLen, guardWid, rootRGB, midRGB, tipRGB, 'guard');
  const geo = strandGeometry(THREE, roots);
  const mesh = new THREE.Mesh(geo, material || makeFurMaterial(THREE, opts));
  mesh.name = 'tissue-fur';
  // 皮下基体: 簇间见皮处是毛影色(根色与中段色之间), 纯暗根色会把股间读成洞
  const bodyRGB = opts.bodyRGB || rootRGB.map(c => c * 0.62);  // 毛影色, 亮于毛面=破洞
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(...bodyRGB),
      roughness: 0.95 }));
  body.scale.set(radii[0] * 0.99, radii[1] * 0.99, radii[2] * 0.99);
  const group = new THREE.Group(); group.add(body, mesh);
  return { group, mesh, body, roots,
    stats: { strands: roots.length, triangles: roots.length * 6,
      guardCount, underCount, clumps } };
}

// ================= THREE 生成件: 内耳壳(组织感) =================
// 凹面耳壳: 中心凹陷/耳缘前卷/尖端后弯的杯形几何 + 逐顶点厚度(缘薄基厚)
// + 程序化血管(自耳基放射分叉的解析曲线, 非贴图撒红)+ 背光透射 SSS +
// 细绒噪声。平坦粉三角=塑料的根因是无凹面、无厚度场、无血管(§13.7)。
export function makeEarShell(THREE, opts = {}) {
  const { width = 0.52, height = 2.2, cup = 0.16, curl = 0.10, bend = 0.22,
    lightDir = [0.3, 0.4, -1], lightColor = 0xffb877, transmit = 0.9,
    veinStrength = 0.55, seed = 5 } = opts;
  const segU = 36, segV = 44, pos = [], uv2 = [], thick = [], idx = [];
  const halfW = v => width * Math.pow(Math.sin(Math.PI * (0.10 + 0.80 * v)), 0.65)
    * (1 - 0.72 * Math.pow(v, 3.2));
  for (let i = 0; i <= segV; i++) {
    const v = i / segV;
    for (let j = 0; j <= segU; j++) {
      const u = j / segU * 2 - 1;
      const x = u * halfW(v), y = v * height;
      const z = -cup * (1 - u * u) * Math.sin(Math.PI * Math.pow(v, 0.8))
        + curl * Math.pow(Math.abs(u), 3) * Math.sin(Math.PI * Math.min(1, v * 1.15))
        - bend * Math.pow(v, 3);
      pos.push(x, y, z); uv2.push(u, v);
      thick.push(0.06 + 0.55 * (1 - Math.abs(u)) * (1 - v * 0.75)
        + 0.30 * Math.pow(1 - v, 2));       // 缘/尖薄(透红), 基/心厚
    }
  }
  for (let i = 0; i < segV; i++) for (let j = 0; j < segU; j++) {
    const a = i * (segU + 1) + j;
    idx.push(a, a + 1, a + segU + 1, a + 1, a + segU + 2, a + segU + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aEarUv', new THREE.Float32BufferAttribute(uv2, 2));
  g.setAttribute('aThickness', new THREE.Float32BufferAttribute(thick, 1));
  g.setIndex(idx); g.computeVertexNormals();
  const uniforms = {
    uLightDir: { value: new THREE.Vector3(...lightDir).normalize() },
    uLightColor: { value: new THREE.Color(lightColor) },
    uTransmit: { value: transmit }, uVein: { value: veinStrength },
    uSeed: { value: seed },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute vec2 aEarUv; attribute float aThickness;
      varying vec2 vUv; varying float vThick; varying vec3 vWorld, vNorm;
      void main(){ vUv = aEarUv; vThick = aThickness;
        vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz;
        vNorm = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uLightDir, uLightColor;
      uniform float uTransmit, uVein, uSeed;
      varying vec2 vUv; varying float vThick; varying vec3 vWorld, vNorm;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
                   mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
      // 血管: 自耳基放射的主干+分叉解析曲线, 距离场取细线, 向缘/尖渐隐
      float veins(vec2 p){
        float d = 1e3;
        for (int i = 0; i < 5; i++) {
          float fi = float(i);
          float a = -0.72 + fi * 0.36 + hash(vec2(fi, uSeed)) * 0.20;
          float curve = a * p.y + sin(p.y * (4.0 + fi * 1.7) + fi * 2.1) * 0.09 * p.y;
          d = min(d, abs(p.x - curve));
          float b = a + (hash(vec2(fi, uSeed + 9.0)) - 0.5) * 0.9;
          float y0 = 0.25 + hash(vec2(fi, uSeed + 3.0)) * 0.4;
          float branch = a * y0 + b * max(0.0, p.y - y0)
            + sin(p.y * 9.0 + fi * 4.0) * 0.03 * p.y;
          if (p.y > y0) d = min(d, abs(p.x - branch) + 0.012);
        }
        float line = smoothstep(0.034, 0.008, d);
        float fade = smoothstep(1.0, 0.50, abs(p.x)) * smoothstep(0.95, 0.58, p.y)
          * smoothstep(0.0, 0.10, p.y);
        return line * fade;
      }
      void main(){
        vec3 N = normalize(vNorm); if (!gl_FrontFacing) N = -N;
        vec3 L = normalize(uLightDir);
        vec3 V = normalize(cameraPosition - vWorld);
        float u = vUv.x, v = vUv.y;
        // 基色梯度: 耳基深玫 -> 中段粉 -> 缘/尖奶油(血供与角质分区)
        vec3 deep = vec3(0.40, 0.13, 0.11), mid = vec3(0.66, 0.30, 0.24);
        vec3 pale = vec3(0.90, 0.62, 0.48);
        vec3 base = mix(deep, mid, smoothstep(0.0, 0.45, v));
        base = mix(base, pale, smoothstep(0.62, 1.0, abs(u)) * 0.45
          + smoothstep(0.82, 1.0, v) * 0.35);
        float vn = veins(vUv);
        base = mix(base, vec3(0.42, 0.16, 0.20), vn * uVein);   // 静脉暗紫红
        base *= 1.0 - 0.16 * smoothstep(0.14, 0.0, abs(u)) * smoothstep(0.1, 0.5, v); // 中央沟
        float grain = noise(vec2(u * 90.0, v * 140.0)) * 0.5
          + noise(vec2(u * 24.0, v * 36.0)) * 0.5;
        base *= 0.94 + grain * 0.12;                            // 细绒/皮纹
        float wrap = clamp((dot(N, L) + 0.55) / 1.55, 0.0, 1.0);
        float ndotl = dot(N, L);
        float bandT = clamp(1.0 - abs(ndotl + 0.28) / 0.72, 0.0, 1.0);
        float band = bandT * bandT * (3.0 - 2.0 * bandT);
        float back = pow(clamp(dot(V, -L), 0.0, 1.0), 2.6)
          * exp(-vThick * 2.4);                                 // 薄缘透红
        float fres = pow(1.0 - abs(dot(N, V)), 3.0);
        vec3 col = base * (0.30 + 0.70 * wrap) * vec3(1.0, 0.92, 0.86)
          + vec3(0.95, 0.30, 0.20) * uLightColor * band * 0.16
          + vec3(1.0, 0.36, 0.22) * uLightColor * back * uTransmit
          + pale * fres * 0.20;                                 // 毳毛掠射
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'tissue-ear-shell';
  return { mesh, material: mat, uniforms };
}

// ================= THREE 生成件: 羽毛 =================
// 单羽几何: 羽轴沿 +Y, 非对称羽片, 中脊隆起 + 羽枝人字脊(几何位移, 非贴图),
// 顶点色: 羽枝条纹 + 羽轴浅色 + 根部绒毛段淡色。
export function featherGeometry(THREE, { len = 1, width = 0.30, asym = 0.55,
  pigmentRGB = [0.10, 0.22, 0.42], tipRGB = null, shaftRGB = [0.58, 0.52, 0.44],
  segments = 14, cols = 12 } = {}) {
  const pos = [], col = [], idx = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const { inner, outer } = featherHalfWidths(t, width, { asym });
    for (let j = 0; j <= cols; j++) {
      const u = j / cols * 2 - 1;                    // -1 外侧 .. 1 内侧
      const x = u < 0 ? u * outer : u * inner;
      const ridge = (1 - Math.abs(u)) * width * 0.10; // 羽轴中脊
      // 羽枝脊: 沿 barbAngle 的人字相位, 振幅向边缘衰减
      const barb = Math.sin((t * len * 26 - Math.abs(u) * width * 9) * TAU * 0.5)
        * 0.006 * (1 - Math.abs(u) * 0.6);
      const camber = -u * u * width * 0.10;           // 羽片横向弧(受力面)
      pos.push(x, t * len, ridge + barb + camber - t * t * len * 0.06);
      const shaft = Math.pow(Math.max(0, 1 - Math.abs(u) * 16), 2);
      const stripe = 0.88 + 0.12 * Math.sin((t * 26 - Math.abs(u) * 4) * TAU * 0.5);
      const base = tipRGB ? pigmentRGB.map((c, k) => c + (tipRGB[k] - c) * t) : pigmentRGB;
      col.push(...base.map((c, k) => clamp(c * stripe * (1 - shaft) + shaftRGB[k] * shaft, 0, 1)));
    }
  }
  for (let i = 0; i < segments; i++) for (let j = 0; j < cols; j++) {
    const a = i * (cols + 1) + j;
    idx.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
export function makeFeatherMaterial(THREE, opts = {}) {
  return new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: opts.roughness ?? 0.42, metalness: 0,
    envMapIntensity: opts.envMapIntensity ?? 0.9,
    sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(0x9fb8d8),
    iridescence: opts.iridescence ?? 0.85, iridescenceIOR: opts.iridescenceIOR ?? 1.32,
    iridescenceThicknessRange: opts.thicknessRange || [180, 520],
    side: THREE.DoubleSide,
  });
}
// 羽扇/翼面: 初级飞羽逐枚扇开(羽序计数进 stats)+ 两排覆羽压基部。
export function makeFeatherFan(THREE, opts = {}) {
  const { primaries = 10, covertsPerRow = 9, len = 1.15, spread = 1.15, width = 0.34,
    pigmentRGB = [0.08, 0.20, 0.44], tipRGB = [0.05, 0.45, 0.42], material } = opts;
  const mat = material || makeFeatherMaterial(THREE, opts);
  const group = new THREE.Group();
  const addFeather = (angle, l, w, z, pig, tip, asym) => {
    const m = new THREE.Mesh(featherGeometry(THREE,
      { len: l, width: w, asym, pigmentRGB: pig, tipRGB: tip }), mat);
    m.rotation.z = angle; m.position.z = z;
    m.castShadow = m.receiveShadow = true;
    group.add(m); return m;
  };
  for (let i = 0; i < primaries; i++) {
    const u = primaries === 1 ? 0 : i / (primaries - 1);
    addFeather((u - 0.5) * spread, len * (0.82 + 0.30 * Math.sin(u * Math.PI * 0.85)),
      width, i * 0.004, pigmentRGB, tipRGB, 0.52);      // 后枚压前枚(z 递增)
  }
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < covertsPerRow; i++) {
      const u = covertsPerRow === 1 ? 0 : i / (covertsPerRow - 1);
      addFeather((u - 0.5) * spread * 0.92, len * (0.42 - row * 0.13),
        width * 1.12, 0.05 + row * 0.02 + i * 0.003,
        pigmentRGB.map(c => c * 1.25), tipRGB, 0.85);  // 覆羽近对称、压飞羽基部
    }
  return { group, stats: { primaries, coverts: covertsPerRow * 2,
    feathers: primaries + covertsPerRow * 2 } };
}

// ================= THREE 生成件: 鳞片 =================
// 单鳞几何: 穹顶泪滴板, 根在原点、尖朝 +Y, 中脊微隆; 实例化沿叠瓦布局贴曲面。
export function scaleGeometry(THREE, { segU = 6, segV = 5 } = {}) {
  const pos = [], idx = [];
  for (let i = 0; i <= segV; i++) {
    const t = i / segV;                              // 0 根 .. 1 尖
    const halfW = 0.5 * Math.sin(Math.PI * (0.12 + 0.80 * t)) ** 0.75;
    for (let j = 0; j <= segU; j++) {
      const u = j / segU * 2 - 1;
      const dome = (1 - u * u) * 0.16 * Math.sin(Math.PI * Math.min(1, t * 1.1));
      pos.push(u * halfW, t * 1.25, dome + t * t * 0.10); // 尖端上翘离体
    }
  }
  for (let i = 0; i < segV; i++) for (let j = 0; j < segU; j++) {
    const a = i * (segU + 1) + j;
    idx.push(a, a + segU + 1, a + 1, a + 1, a + segU + 1, a + segU + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
export function makeScaleMaterial(THREE, opts = {}) {
  return new THREE.MeshPhysicalMaterial({
    color: opts.color ?? 0x2e7d6b, roughness: opts.roughness ?? 0.34, metalness: 0,
    envMapIntensity: opts.envMapIntensity ?? 0.95,
    clearcoat: opts.clearcoat ?? 0.75, clearcoatRoughness: 0.22, // 黏液湿润镜面
    iridescence: opts.iridescence ?? 0.65, iridescenceIOR: 1.30,  // 鸟嘌呤结构色
    iridescenceThicknessRange: opts.thicknessRange || [140, 420],
    sheen: 0.25, sheenRoughness: 0.5, side: THREE.DoubleSide,
  });
}
// 曲面鳞片阵: 圆柱段(半径 radius, 弧 arc)上叠瓦, 鳞尖朝 -Y 尾向, 缝下暗铰链皮。
export function makeScalePatch(THREE, opts = {}) {
  const { rows = 11, cols = 15, radius = 1.15, arc = 1.9, length = 1.7,
    overlap = 0.45, material, hingeColor = 0x14332c } = opts;
  const width = radius * arc;
  const layout = scaleLayout({ rows, cols, width, length, overlap,
    sizeHead: opts.sizeHead ?? 0.78, sizeTail: opts.sizeTail ?? 1.18, seed: opts.seed ?? 3 });
  const inst = new THREE.InstancedMesh(scaleGeometry(THREE),
    material || makeScaleMaterial(THREE, { ...opts, color: opts.color ?? 0xffffff }), layout.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(),
    e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const cTint = new THREE.Color();
  layout.forEach((f, i) => {
    const ang = f.x / radius;                        // 环向角
    const y = length / 2 - f.y;                      // 头侧在上, 鳞尖朝下(尾向)
    v.set(Math.sin(ang) * (radius + f.z), y, Math.cos(ang) * (radius + f.z));
    e.set(Math.PI + f.tilt, ang, 0, 'YXZ');          // +Y 尖翻向 -Y 并贴合曲面法线
    q.setFromEuler(e);
    sc.set(f.size, f.size, f.size);
    m4.compose(v, q, sc);
    inst.setMatrixAt(i, m4);
    cTint.setHSL(0.40 + (f.row / rows) * 0.07, 0.62, 0.17 * f.shade);
    inst.setColorAt(i, cTint);
  });
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.castShadow = inst.receiveShadow = true;
  // 铰链皮: 鳞缝下露出的暗色柔皮, 无它鳞间读作破洞
  const hinge = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.995, radius * 0.995, length * 1.02, 40, 1, true,
      -arc / 2, arc), // theta: x=r·sinθ, z=r·cosθ, 与鳞片环向角同口径
    new THREE.MeshStandardMaterial({ color: hingeColor, roughness: 0.85, side: THREE.DoubleSide }));
  const group = new THREE.Group(); group.add(hinge, inst);
  return { group, inst, layout, audit: auditScaleOverlap(layout, { length, rows }),
    stats: { scales: layout.length, rows, cols } };
}
