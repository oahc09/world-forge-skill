// materials/built @bound 材质库·建筑/人造类(12类):墙面/砖/瓦瓷砖/混凝土/沥青/大理石/金属/锈/玻璃/塑料/橡胶/陶瓷
// 约定:纯数据+纯函数核,无THREE依赖(注入方建材质),可node单测;height/tint只用import的pnoise/fbm与Math。
// height:(u,v,seed)=>[0,1],周期1可平铺(所有图案计数为整数、噪声period为整数,接缝连续;瓦行下沿的
//   叠压台阶是设计内的行间落差,wrap处仍对齐)。喂pbr-texture的heightField/pbrSet({preset:entry.height})。
// tint:(u,v,seed)=>[r,g,b]∈[0,1] 是albedo本身(sRGB值,含砖缝/骨料/锈斑等异色区),不是乘子:
//   生成map时用tint、材质color设白;不用map时用color(≈tint均值)兜底,两者勿相乘(双重压暗)。
// roughness/metalness/envMapIntensity/normalScale 为标量兜底;roughBase/roughAmp/roughMode 喂
//   pbrSet的rough*参数(用roughnessMap时材质roughness须设1,图已含base,见pbr-texture.applyPBR)。
// physical 存在时须用MeshPhysicalMaterial并展开该字段;否则MeshStandardMaterial即可。
// 尺度:每周期覆盖的实物尺寸写在各note里,按目标面尺寸定repeat,别让砖/瓦比例失真。
import { pnoise, fbm } from '../systems/pbr-texture.js';
// 上游 pnoise/fbm 值域 [0,1) 均值 .5(2026-12-17 hash 有符号右移修复后);
// 此前值域 [0,.5] 靠本文件 ×2 补偿,修复后已去补偿,阈值(sstep.6/.7/.8等)
// 按原设计口径不变。同种子纹理形态会变,旧截图不可直接对照。

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix3 = (c1, c2, t) => [mix(c1[0], c2[0], t), mix(c1[1], c2[1], t), mix(c1[2], c2[2], t)];
const scale3 = (c, k) => [clamp(c[0] * k), clamp(c[1] * k), clamp(c[2] * k)];
// 逐格随机(每块砖/每片瓦一个值):取period=lcm(cols,rows),采样点落在噪声整数格点上→逐格恒定且wrap对齐
const cell = (bx, by, cols, rows, s) => {
  let P = cols; while (P % rows) P += cols;
  const wx = ((bx % cols) + cols) % cols, wy = ((by % rows) + rows) % rows;
  return pnoise(wx / cols, wy / rows, P, s);
};

// 砖几何:4列×8行错缝砌(砖面比例2:1),bevel=1砖面/0灰缝,缝半宽≈0.012周期
const brickGeom = (u, v) => {
  const cols = 4, rows = 8, row = Math.floor(v * rows) % rows, off = (row % 2) * .5;
  const x = u * cols + off, bx = Math.floor(x), fx = x - bx, fy = v * rows - Math.floor(v * rows);
  const d = Math.min(Math.min(fx, 1 - fx) / cols, Math.min(fy, 1 - fy) / rows);
  return { cols, rows, row, bx, bevel: sstep(.005, .02, d) };
};
// 瓦几何:8列筒瓦弧面×6行叠压,profile=弧面隆起(1瓦脊/0瓦沟),fy行内位置(1为下沿唇口)
const tileGeom = (u, v) => {
  const cols = 8, rows = 6, fx = u * cols - Math.floor(u * cols), fy = v * rows - Math.floor(v * rows);
  return { cols, rows, bx: Math.floor(u * cols), by: Math.floor(v * rows), fy,
    profile: Math.pow(Math.sin(Math.PI * fx), 1.2) };
};
// 锈斑掩膜:大斑块fbm+中频扰动边缘,0裸金属/1锈层(height与tint共用,保证形色同源)
const rustMask = (u, v, s) => sstep(.42, .62, fbm(u, v, 4, 4, s) + (fbm(u, v, 16, 2, s + 8) - .5) * .25);
// 大理石脉纹:ridged式——域扭曲的正弦取1-|sin|尖峰,相位系数为整数保证平铺
const marbleVein = (u, v, s) => {
  const warp = (fbm(u, v, 3, 4, s) - .5) * 3.2;
  const main = Math.pow(1 - Math.abs(Math.sin(Math.PI * (u * 2 + v + warp))), 7);
  const fine = Math.pow(1 - Math.abs(Math.sin(Math.PI * (u * 5 - v * 3 + warp * 2.2 + 1.7))), 12);
  return clamp(main + fine * .35);
};

export const BUILT = {
  wall: {
    zh: '墙面灰泥', keywords: ['墙面', '墙壁', '灰泥', '抹灰', '粉墙', '外墙', '内墙', 'wall', 'plaster', 'stucco', 'facade'],
    color: 0xe8e2d4, roughness: .92, metalness: 0, envMapIntensity: .5, normalScale: .8,
    height: (u, v, s = 0) => clamp(.3 + fbm(u, v, 6, 4, s) * .42
      - sstep(.7, .85, fbm(u, v, 24, 2, s + 9)) * .2 + (fbm(u, v, 64, 2, s + 4) - .5) * .07),
    tint: (u, v, s = 0) => {
      const blotch = .86 + fbm(u, v, 4, 3, s + 2) * .2;
      const stain = sstep(.62, .85, fbm(u, v, 3, 3, s + 13)); // 泛黄水渍斑
      return scale3(mix3([.93, .90, .84], [.82, .76, .63], stain * .7), blotch);
    },
    roughBase: .92, roughAmp: .16, roughMode: 'cavity-rough',
    note: '漫反射墙面,忌高envMapIntensity(会显塑料感);1周期≈2–4m墙面,repeat过大麻点变巨坑。',
  },
  brick: {
    zh: '砖墙', keywords: ['砖', '砖墙', '红砖', '青砖', '砌体', '围墙', '烟囱', 'brick', 'masonry', 'chimney'],
    color: 0x9a5540, roughness: .9, metalness: 0, envMapIntensity: .5, normalScale: 1.2,
    height: (u, v, s = 0) => {
      const g = brickGeom(u, v);
      const face = .74 + (fbm(u, v, 24, 3, s) - .5) * .16 + (cell(g.bx, g.row, g.cols, g.rows, s + 31) - .5) * .07;
      const mortar = .16 + fbm(u, v, 32, 2, s + 5) * .09;
      return clamp(mix(mortar, face, g.bevel));
    },
    tint: (u, v, s = 0) => {
      const g = brickGeom(u, v);
      const r = cell(g.bx, g.row, g.cols, g.rows, s + 31), r2 = cell(g.bx, g.row, g.cols, g.rows, s + 47);
      let base = [.46 + .24 * r, .19 + .11 * r2, .13 + .08 * r]; // 逐砖红度/明度差
      if (r2 > .86) base = scale3(base, .52);                     // 偶发过火深色砖
      const face = scale3(base, .84 + fbm(u, v, 32, 2, s + 3) * .34);
      const mortar = scale3([.64, .60, .54], .88 + fbm(u, v, 40, 2, s + 6) * .22);
      return mix3(mortar, face, g.bevel);
    },
    roughBase: .9, roughAmp: .14, roughMode: 'cavity-rough',
    note: '1周期=4×8块砖≈1m×1m(砖长24cm口径);青砖把tint砖基色换[.32,.34,.38]系。缝深靠normalScale别靠几何。',
  },
  tile: {
    zh: '瓦/瓷砖', keywords: ['瓦', '瓦片', '屋顶', '房顶', '青瓦', '陶瓦', '瓷砖', '地砖', '墙砖', '浴室', '厨房',
      'roof tile', 'tile', 'roof', 'ceramic tile', 'floor tile'],
    color: 0x9a5a44, roughness: .68, metalness: 0, envMapIntensity: .7, normalScale: 1.5,
    // 主variant=陶瓦屋顶:筒瓦弧面+行叠压下沿台阶+瓦沟积苔;瓷砖见variants.ceramicTile
    height: (u, v, s = 0) => {
      const g = tileGeom(u, v);
      return clamp(.26 + g.profile * .5 + g.fy * .2 - sstep(.9, 1, g.fy) * .13
        + (fbm(u, v, 36, 2, s) - .5) * .07);
    },
    tint: (u, v, s = 0) => {
      const g = tileGeom(u, v);
      const r = cell(g.bx, g.by, g.cols, g.rows, s + 21);
      let base = scale3([.55 + .16 * r, .32 + .09 * r, .24 + .06 * r], .85 + fbm(u, v, 28, 2, s + 3) * .3);
      const moss = sstep(.58, .82, fbm(u, v, 5, 3, s + 9)) * (1 - g.profile); // 苔只长瓦沟
      base = mix3(base, [.30, .42, .24], moss * .75);
      return scale3(base, .74 + g.fy * .26); // 行上部在上一行阴影里
    },
    roughBase: .68, roughAmp: .14, roughMode: 'cavity-rough',
    variants: {
      roof: { zh: '陶瓦(主)', note: '1周期=8列×6行≈1.6m×1.8m屋面;青瓦把tint基色换[.34,.37,.41]系、roughness.8。' },
      ceramicTile: { // 瓷砖:4×4方砖+十字灰缝,釉面低粗糙+clearcoat,覆盖主entry同名字段使用
        zh: '瓷砖', color: 0xe9ecec, roughness: .22, normalScale: .7,
        height: (u, v, s = 0) => {
          const n = 4, fx = u * n - Math.floor(u * n), fy = v * n - Math.floor(v * n);
          const d = Math.min(Math.min(fx, 1 - fx), Math.min(fy, 1 - fy)) / n;
          return clamp(mix(.3, .82 + (fbm(u, v, 20, 2, s) - .5) * .04, sstep(.004, .016, d)));
        },
        tint: (u, v, s = 0) => {
          const n = 4, fx = u * n - Math.floor(u * n), fy = v * n - Math.floor(v * n);
          const d = Math.min(Math.min(fx, 1 - fx), Math.min(fy, 1 - fy)) / n;
          const r = cell(Math.floor(u * n), Math.floor(v * n), n, n, s + 17);
          const face = scale3([.90, .92, .92], .94 + r * .09 + (fbm(u, v, 12, 2, s + 2) - .5) * .04);
          return mix3([.62, .63, .62], face, sstep(.004, .016, d));
        },
        roughBase: .22, roughAmp: .1, roughMode: 'cavity-rough',
        physical: { clearcoat: .6, clearcoatRoughness: .12 },
        note: '1周期=4×4块≈1.2m×1.2m(30cm砖);缝是唯一凹陷,normalScale别拉满否则像浮雕。',
      },
    },
    note: '默认陶瓦屋顶;室内瓷砖/地砖用variants.ceramicTile覆盖height/tint/rough*/physical,其余字段共用。',
  },
  concrete: {
    zh: '混凝土', keywords: ['混凝土', '水泥', '水泥墙', '地面', '桥墩', '柱子', '台阶', 'concrete', 'cement', 'pillar', 'sidewalk'],
    color: 0x9b9b97, roughness: .94, metalness: 0, envMapIntensity: .45, normalScale: 1.0,
    height: (u, v, s = 0) => clamp(.3 + fbm(u, v, 5, 4, s) * .42
      - sstep(.68, .8, fbm(u, v, 28, 2, s + 9)) * .2                 // 麻面气孔凹坑
      + sstep(.72, .86, pnoise(u, v, 72, s + 4)) * .13               // 露出骨料凸点
      + (fbm(u, v, 56, 2, s + 6) - .5) * .08),
    tint: (u, v, s = 0) => {
      const blotch = .8 + fbm(u, v, 3, 3, s + 2) * .38;
      const stain = sstep(.6, .85, fbm(u, v, 4, 3, s + 15));
      let base = scale3(mix3([.62, .62, .60], [.44, .45, .44], stain * .8), blotch);
      const speck = pnoise(u, v, 96, s + 7);
      if (speck > .8) base = mix3(base, [.78, .77, .74], .6);        // 浅色砂粒
      else if (speck < .16) base = mix3(base, [.3, .3, .3], .55);    // 深色石子
      return base;
    },
    roughBase: .94, roughAmp: .14, roughMode: 'cavity-rough',
    note: '1周期≈2–3m;清水混凝土减麻面坑深(height坑项×.4)、roughness.8。忌纯灰标量,会像塑料。',
  },
  asphalt: {
    zh: '沥青路面', keywords: ['沥青', '路面', '马路', '公路', '柏油', '停车场', '跑道', 'asphalt', 'road', 'pavement', 'tarmac'],
    color: 0x2e2e30, roughness: .96, metalness: 0, envMapIntensity: .35, normalScale: 1.2,
    height: (u, v, s = 0) => clamp(.34 + fbm(u, v, 56, 3, s) * .22
      + sstep(.62, .8, pnoise(u, v, 48, s + 2)) * .22                  // 骨料石子凸起
      - sstep(.72, .88, fbm(u, v, 20, 2, s + 11)) * .16),             // 沉陷/剥落洼
    tint: (u, v, s = 0) => {
      let base = scale3([.11, .11, .115], .75 + fbm(u, v, 4, 3, s + 2) * .7); // 修补/老化斑块
      const agg = pnoise(u, v, 96, s + 5);
      if (agg > .76) base = mix3(base, [.46, .46, .45], .75);         // 灰白骨料
      else if (pnoise(u, v, 72, s + 6) > .84) base = mix3(base, [.5, .44, .36], .7); // 泛黄石子
      return base;
    },
    roughBase: .96, roughAmp: .1, roughMode: 'cavity-rough',
    note: '1周期≈2m路面;湿沥青roughness降.35+roughMode cavity-smooth+envMapIntensity.9,别改tint。',
  },
  marble: {
    zh: '大理石', keywords: ['大理石', '石材', '台面', '地砖', '柱子', '雕像', 'marble', 'countertop', 'stone slab'],
    color: 0xdedbd6, roughness: .24, metalness: 0, envMapIntensity: 1.0, normalScale: .3,
    height: (u, v, s = 0) => clamp(.56 - marbleVein(u, v, s) * .14 + (fbm(u, v, 40, 2, s + 4) - .5) * .05),
    tint: (u, v, s = 0) => {
      const cloud = .9 + fbm(u, v, 4, 4, s + 2) * .14;               // 云雾状底色不均
      const base = scale3([.94, .93, .91], cloud);
      return mix3(base, [.32, .35, .4], marbleVein(u, v, s) * .85);  // 青灰脉纹
    },
    roughBase: .24, roughAmp: .08, roughMode: 'cavity-rough',
    physical: { clearcoat: .35, clearcoatRoughness: .18 },
    note: '抛光面靠低roughness+envMap,normalScale压低;1周期≈1.5m板材,脉纹走向随seed变。黑金花等换底/脉两色。',
  },
  metal: {
    zh: '金属', keywords: ['金属', '钢', '铁', '不锈钢', '铝', '铜', '黄铜', '金', '银', '铬', '刀', '锅', '扶手', '管道',
      'metal', 'steel', 'iron', 'aluminum', 'copper', 'brass', 'gold', 'chrome', 'pipe'],
    // 金属无漫反射:color是F0镜面反射色(下表为sRGB近似),metalness必须1,粗糙度决定拉丝/镜面
    color: 0xb8bcc2, roughness: .32, metalness: 1, envMapIntensity: 1.25, normalScale: .25,
    height: (u, v, s = 0) => clamp(.5 + Math.sin(v * Math.PI * 2 * 160) * .028  // 拉丝细纹(沿u向)
      + (fbm(u, v, 48, 2, s) - .5) * .05),
    tint: (u, v, s = 0) => scale3([.72, .74, .76],
      .94 + Math.sin(v * Math.PI * 2 * 160) * .03 + (fbm(u, v, 24, 2, s + 3) - .5) * .07),
    roughBase: .32, roughAmp: .1, roughMode: 'cavity-rough',
    physical: { anisotropy: .85 }, // 拉丝各向异性高光(沿 u,切线须对齐;three r158+)
    special: 'f0-tint:color/tint即镜面色,无环境贴图时金属必黑——先保证envMap再调参',
    variants: { // F0色表:换金属只换color(+roughness),height/tint拉丝共用;tint基色按color同比例换
      steel:    { zh: '拉丝钢',   color: 0xb8bcc2, roughness: .32 },
      chrome:   { zh: '镜面铬',   color: 0xd6dade, roughness: .06 },
      aluminum: { zh: '铝',       color: 0xd8d9da, roughness: .42 },
      iron:     { zh: '生铁',     color: 0x8a8d90, roughness: .55 },
      copper:   { zh: '铜',       color: 0xc47a52, roughness: .3 },
      brass:    { zh: '黄铜',     color: 0xc9a24f, roughness: .34 },
      gold:     { zh: '金',       color: 0xd9a441, roughness: .24 },
      silver:   { zh: '银',       color: 0xe8e6df, roughness: .18 },
    },
    note: '拉丝方向沿u,竖向拉丝转UV或交换u/v;镜面件(chrome)normalScale降.05否则拉丝变磨砂。',
  },
  rust: {
    zh: '锈蚀金属', keywords: ['锈', '生锈', '铁锈', '锈铁', '废铁', '铁门', '集装箱', 'rust', 'rusty', 'corroded', 'iron gate'],
    color: 0x7a4a30, roughness: .88, metalness: .15, envMapIntensity: .6, normalScale: 1.4,
    height: (u, v, s = 0) => {
      const m = rustMask(u, v, s);
      const bare = .48 + Math.sin(v * Math.PI * 2 * 120) * .015 + (fbm(u, v, 40, 2, s + 3) - .5) * .04;
      const crust = .52 + fbm(u, v, 36, 3, s + 5) * .38
        - sstep(.7, .86, fbm(u, v, 44, 2, s + 12)) * .3;              // 锈层隆起+蚀坑
      return clamp(mix(bare, crust, m));
    },
    tint: (u, v, s = 0) => {
      const m = rustMask(u, v, s);
      const bare = scale3([.4, .41, .43], .85 + fbm(u, v, 20, 2, s + 3) * .3);
      let rusty = mix3([.3, .16, .09], [.64, .31, .12], fbm(u, v, 24, 3, s + 7)); // 深褐→橙锈
      rusty = mix3(rusty, [.16, .1, .07], sstep(.72, .9, fbm(u, v, 48, 2, s + 14)) * .8); // 黑锈斑
      return mix3(bare, rusty, m);
    },
    roughBase: .88, roughAmp: .18, roughMode: 'cavity-rough',
    // 锈层是非金属:metalness 掩码与 rustMask 同源(裸金属高/锈区低),
    // router 生成 metalnessMap 并把标量抬到 1;标量.15 是无图折中
    masks: { metalness: (u, v, s = 0) => clamp(1 - rustMask(u, v, s)) },
    special: '锈层是非金属:metalnessMap=1-rustMask(裸处1/锈处0)由 router 掩码接线生成,标量.15是无图折中',
    note: '1周期≈1m铁板;全锈把rustMask阈值降(.25,.45)或seed挑大斑。锈色忌纯橙,须含深褐/黑斑。',
  },
  glass: {
    zh: '玻璃', keywords: ['玻璃', '窗户', '窗', '镜子', '杯子', '瓶子', '幕墙', '鱼缸', 'glass', 'window', 'mirror', 'bottle', 'cup'],
    color: 0xf2f7f7, roughness: .05, metalness: 0, envMapIntensity: 1.6, normalScale: .1,
    height: (u, v, s = 0) => clamp(.5 + (fbm(u, v, 8, 2, s) - .5) * .03), // 近乎全平,仅防法线图全空
    tint: (u, v, s = 0) => scale3([.94, .98, .98], .98 + fbm(u, v, 6, 2, s + 2) * .03),
    roughBase: .05, roughAmp: .03, roughMode: 'cavity-smooth',
    physical: { transmission: 1, thickness: .4, ior: 1.5, clearcoat: 1, clearcoatRoughness: .05,
      specularIntensity: 1, attenuationColor: 0xcfe8e4, attenuationDistance: 2.5 },
    special: 'transmission:须MeshPhysicalMaterial;thickness按实物厚度(米)改,薄窗玻璃.01/瓶壁.02',
    note: '真透射靠transmission+thickness+ior1.5,勿用opacity冒充(无折射/无厚度衰减);磨砂玻璃roughness.45。',
  },
  plastic: {
    zh: '塑料', keywords: ['塑料', '外壳', '玩具', '椅子', '桶', '盒子', '机身', 'plastic', 'toy', 'casing', 'bucket'],
    color: 0xd4d9de, roughness: .38, metalness: 0, envMapIntensity: .8, normalScale: .3,
    height: (u, v, s = 0) => clamp(.5 + (fbm(u, v, 72, 2, s) - .5) * .07), // 注塑橘皮纹,极浅
    tint: (u, v, s = 0) => scale3([.83, .85, .87], .96 + fbm(u, v, 16, 2, s + 2) * .07),
    roughBase: .38, roughAmp: .08, roughMode: 'cavity-rough',
    physical: { clearcoat: .25, clearcoatRoughness: .4 },
    note: '彩色塑料换color/tint基色即可;亮面ABS roughness.22+clearcoat.5,哑光PP roughness.55+clearcoat0。',
  },
  rubber: {
    zh: '橡胶', keywords: ['橡胶', '轮胎', '鞋底', '密封圈', '手柄', '垫子', 'rubber', 'tire', 'tyre', 'sole', 'grip'],
    color: 0x1c1c1e, roughness: .95, metalness: 0, envMapIntensity: .4, normalScale: .8,
    height: (u, v, s = 0) => clamp(.42 + fbm(u, v, 64, 3, s) * .28
      - sstep(.74, .88, fbm(u, v, 36, 2, s + 9)) * .14),
    tint: (u, v, s = 0) => {
      const dust = sstep(.58, .85, fbm(u, v, 5, 3, s + 4));           // 积灰泛白
      return mix3(scale3([.075, .075, .08], .8 + fbm(u, v, 32, 2, s + 2) * .55), [.2, .2, .2], dust * .55);
    },
    roughBase: .95, roughAmp: .06, roughMode: 'cavity-rough',
    note: '黑但忌纯黑(丢形体);轮胎胎纹是几何/专用法线图案,本条只给橡胶本体细粒,勿指望它出胎纹。',
  },
  ceramic: {
    zh: '陶瓷', keywords: ['陶瓷', '瓷器', '碗', '盘子', '杯子', '花瓶', '马桶', '洗手盆', 'ceramic', 'porcelain', 'vase', 'bowl', 'plate'],
    color: 0xf4f1ec, roughness: .18, metalness: 0, envMapIntensity: 1.1, normalScale: .25,
    height: (u, v, s = 0) => clamp(.55
      + Math.sin((u * 3 + v * 2 + fbm(u, v, 3, 2, s) * 1.6) * Math.PI * 2) * .028  // 釉面微波纹(流釉)
      + (fbm(u, v, 24, 2, s + 4) - .5) * .04),
    tint: (u, v, s = 0) => {
      const pool = sstep(.55, .85, fbm(u, v, 5, 3, s + 6));           // 积釉处微泛青灰
      return scale3(mix3([.96, .95, .93], [.87, .9, .9], pool * .7), .97 + fbm(u, v, 12, 2, s + 2) * .05);
    },
    roughBase: .18, roughAmp: .06, roughMode: 'cavity-smooth',
    physical: { clearcoat: 1, clearcoatRoughness: .08, ior: 1.5 },
    note: '釉面=低roughness+clearcoat1双层高光;素烧陶(无釉)roughness.85+clearcoat0+normalScale.7。',
  },
};
