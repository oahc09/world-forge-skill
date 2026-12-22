// materials/extended @approx 材质库·扩展类(12类):宝石/碳纤维/车漆/眼睛/牙齿/指甲/
//   果皮/油膜/肥皂泡/丝绸/天鹅绒/牛仔 —— 补 32 类目录的 PBR 缺口(见 catalog)。
// 约定与 nature/built/organic 一致:纯数据+纯函数核,无 THREE 依赖,height/tint
//   (u,v,seed)=>[0,1],周期 1 可平铺(整数周期图案/噪声,接缝连续)。
// tintMode 逐类声明:'absolute'=tint 是 sRGB 绝对色;'multiply'=tint 是 color 的
//   线性乘子(可染色类:车漆/丝绸/天鹅绒/牛仔/果皮/牙齿/指甲/碳纤维)。
// BRDF 基准 Filament:perceptualRoughness 下限 0.089(本表 roughness/roughBase
//   均 >=0.089;clearcoatRoughness 是清漆层独立粗糙,不受此限);reflectance 为
//   Filament 档(F0=0.16*reflectance^2:眼 .39/齿 .6/宝石 .95),three 无此字段,
//   router 把它移出构造参数存 userData.physicalExtras 并挂到材质同名属性,
//   three 侧等效量靠 ior/specularIntensity 表达。sheen 为 Charlie 语义
//   (three sheen/sheenRoughness/sheenColor 同名消费);anisotropy 需 three
//   r158+、dispersion 需 r162+,旧版忽略未知键前 router 已做白名单外移。
// masks:场函数 (u,v,seed)=>[0,1],router 生成对应 *Map(灰度,乘标量语义与
//   three 一致:metalnessMap 存在时 router 把 metalness 标量抬到 1 让图承载)。
import { pnoise, fbm } from '../systems/pbr-texture.js';

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (c1, c2, t) => [mix(c1[0], c2[0], t), mix(c1[1], c2[1], t), mix(c1[2], c2[2], t)];
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// 三角波:周期 1、整数倍频移位不变,刻面/斜纹用,接缝连续
const tri = x => Math.abs((((x % 1) + 1) % 1) - .5) * 2;
// 脊线:噪声等值线隆起→血管/裂纹;fbm 周期 1 故可平铺
const ridge = (u, v, base, oct, s) => { const r = 1 - Math.abs(2 * fbm(u, v, base, oct, s) - 1); return r * r; };
// 凹坑:高频噪声超阈下陷→果皮油胞/毛孔
const pit = (u, v, period, s, th) => Math.max(0, pnoise(u, v, period, s) - th) / (1 - th);
// 逐格随机(金属漆片/编织束):采样点落在噪声整数格点→逐格恒定且 wrap 对齐
const cell = (bx, by, cols, rows, s) => {
  let P = cols; while (P % rows) P += cols;
  const wx = ((bx % cols) + cols) % cols, wy = ((by % rows) + rows) % rows;
  return pnoise(wx / cols, wy / rows, P, s);
};
// 平纹织高(同 organic fabric):格奇偶决定经/纬谁在上,sin(pi*frac) 格界归零连续
const weaveHeight = (u, v, N) => {
  const cx = Math.floor(u * N), cy = Math.floor(v * N);
  return (cx + cy) % 2 === 0 ? Math.sin(Math.PI * (u * N - cx)) : Math.sin(Math.PI * (v * N - cy));
};

// 车漆金属漆片场:tint/height/masks 同源(漆片亮、凸、金属、清漆更滑)
const flakeField = (u, v, s = 0) =>
  sstep(.76, .92, cell(Math.floor(u * 96), Math.floor(v * 96), 96, 96, s + 7));
// 碳纤维 2x2 斜纹(twill):8 束/周期,经束浮沉每行错 1 束,浮 2 沉 2
const carbonTow = (u, v) => {
  const N = 8, cx = Math.floor(u * N), cy = Math.floor(v * N);
  const fx = u * N - cx, fy = v * N - cy;
  const warpOver = (((cx - cy) % 4) + 4) % 4 < 2; // 经束在上
  const profile = warpOver ? Math.sin(Math.PI * fx) : Math.sin(Math.PI * fy);
  return { warpOver, profile };
};
// 油膜/泡泡薄膜干涉相位:低频域扭曲的整数周期条纹
const filmPhase = (u, v, s) => (u * 3 + v * 2 + fbm(u, v, 3, 3, s) * 2.5) * TAU;

export const EXTENDED = {
  // 宝石:刻面三角波 height(真刻面靠几何,此图管微刻面/抛光面法线扰动);
  // transmission+高 ior+dispersion 出火彩,reflectance .95(F0≈.14,钻石档)
  gem: {
    zh: '宝石', keywords: ['宝石', '钻石', '红宝石', '蓝宝石', '祖母绿', '水晶', '珠宝',
      'gem', 'gemstone', 'diamond', 'ruby', 'sapphire', 'emerald', 'crystal', 'jewel'],
    color: 0xbfd9e8, roughness: .089, metalness: 0, envMapIntensity: 1.6, normalScale: .35,
    tintMode: 'absolute', tileMeters: [.05, .05],
    height: (u, v, s = 0) => clamp(.18 + Math.max(tri(u * 4 + v * 2), tri(u * 2 - v * 4)) * .62
      + (fbm(u, v, 24, 2, s) - .5) * .05),
    tint: (u, v, s = 0) => {
      const facet = Math.max(tri(u * 4 + v * 2), tri(u * 2 - v * 4));
      const base = mix3([.62, .76, .88], [.94, .98, 1], facet); // 2026-12-22 实渲:原深蓝读作塑料,钻石档近无色
      return base.map((c, i) => clamp(c + Math.sin(facet * TAU + i * 2.1) * .04));
    },
    roughBase: .089, roughAmp: .04, roughMode: 'cavity-smooth',
    physical: { transmission: 1, thickness: .02, ior: 2.42, dispersion: 5,
      attenuationColor: 0x9fd0e8, attenuationDistance: .08,
      specularIntensity: 1, specularColor: 0xffffff, reflectance: .95 },
    note: '默认浅蓝钻石档(ior2.42/dispersion火彩);红蓝宝石 ior→1.77、attenuationColor 换深红/深蓝、tint 整体染色。刻面大形靠几何 flatShading,此图只管微面;无 env 时宝石必黑,先保证环境贴图。',
  },
  // 碳纤维:2x2 twill 编织+束内丝纹,树脂清漆 clearcoat+anisotropy 拉长高光
  carbonFiber: {
    zh: '碳纤维', keywords: ['碳纤维', '碳纤', '碳板', 'carbon fiber', 'carbon fibre', 'carbon'],
    color: 0x17181a, roughness: .38, metalness: 0, envMapIntensity: 1.1, normalScale: .7,
    tintMode: 'multiply', tileMeters: [.12, .12],
    height: (u, v, s = 0) => {
      const t = carbonTow(u, v);
      const striation = Math.sin((t.warpOver ? v : u) * TAU * 96) * .035 * t.profile;
      return clamp(.22 + t.profile * .58 + striation + (fbm(u, v, 32, 2, s) - .5) * .05);
    },
    tint: (u, v, s = 0) => {
      const t = carbonTow(u, v);
      const d = clamp(.72 + (t.warpOver ? .16 : 0) + t.profile * .1
        + (fbm(u, v, 16, 2, s + 3) - .5) * .06);
      return [d, d, clamp(d * 1.03)];
    },
    roughBase: .38, roughAmp: .14, roughMode: 'cavity-rough',
    physical: { clearcoat: 1, clearcoatRoughness: .12, anisotropy: .8,
      specularIntensity: 1, reflectance: .5 }, // specInt=4·reflectance²(2026-12-22 对齐,旧 .9 无注释低 10%)
    note: '1周期=8束≈12cm(束宽15mm);哑光碳把 clearcoat→.25、roughness→.55。编织方向感靠 tint 经/纬明暗差+anisotropy,UV 须与铺层方向对齐。',
  },
  // 车漆:金属漆片 sparkle(tint/height/masks 同源)+清漆层 clearcoat1/.05;
  // multiply 染色:color 即车色(默认深红),漆片处 tint→1 闪点
  carPaint: {
    zh: '车漆', keywords: ['车漆', '汽车漆', '金属漆', '珠光漆', '车身', 'car paint', 'automotive paint', 'metallic paint'],
    color: 0x8a1420, roughness: .24, metalness: .55, envMapIntensity: 1.3, normalScale: .06, // 盲评:漆片过粗发脏,法线压低保清漆平整
    tintMode: 'multiply', tileMeters: [.5, .5],
    height: (u, v, s = 0) => clamp(.5 + flakeField(u, v, s) * .05 + (fbm(u, v, 24, 2, s) - .5) * .015),
    tint: (u, v, s = 0) => {
      const base = .93 + fbm(u, v, 6, 3, s + 2) * .04;
      const d = mix(base, 1, flakeField(u, v, s));
      return [clamp(d), clamp(d), clamp(d)];
    },
    roughBase: .24, roughAmp: .06, roughMode: 'cavity-smooth',
    physical: { clearcoat: 1, clearcoatRoughness: .05, specularIntensity: 1,
      specularColor: 0xffffff, reflectance: .5 },
    masks: {
      metalness: (u, v, s = 0) => clamp(.12 + flakeField(u, v, s) * .85),
      clearcoatRoughness: (u, v, s = 0) => clamp(.9 - flakeField(u, v, s) * .55),
    },
    note: '金属漆默认:漆片掩码同源驱动 tint 闪点/metalnessMap/clearcoatRoughnessMap(图乘标量);素色漆把 masks 去掉、metalness→0。橘皮纹靠 normalScale 微调,别拉高。',
  },
  // 眼睛:巩膜血管+泪膜清漆;虹膜/瞳孔图案靠专属 UV/几何,此图只管眼球表面
  eye: {
    zh: '眼睛', keywords: ['眼睛', '眼球', '巩膜', '虹膜', '瞳孔', 'eye', 'eyeball', 'sclera', 'iris', 'cornea'],
    color: 0xf0ede8, roughness: .12, metalness: 0, envMapIntensity: .9, normalScale: .2,
    tintMode: 'absolute', tileMeters: [.03, .03],
    height: (u, v, s = 0) => clamp(.52 - Math.pow(ridge(u, v, 7, 3, s + 4), 6) * .1
      + (fbm(u, v, 20, 2, s) - .5) * .05),
    tint: (u, v, s = 0) => {
      const vein = Math.pow(ridge(u, v, 7, 3, s + 4), 6);
      const warm = fbm(u, v, 4, 3, s + 2);
      const base = mix3([.92, .90, .86], [.95, .93, .88], warm);
      return mix3(base, [.72, .28, .24], vein * .35).map(c => clamp(c)); // 实渲血管过密降权
    },
    roughBase: .12, roughAmp: .05, roughMode: 'cavity-smooth',
    physical: { clearcoat: 1, clearcoatRoughness: .05, ior: 1.38, transmission: .18,
      thickness: .01, attenuationColor: 0xe8d8c8, attenuationDistance: .05,
      specularIntensity: .6, specularColor: 0xffffff, reflectance: .39 },
    note: 'reflectance .39(F0≈.024,泪膜/角膜档),clearcoat=泪膜湿润高光;虹膜色/瞳孔靠几何分区或专属贴图,本类只给巩膜表面。干眼/充血加大血管权重。',
  },
  // 牙齿:釉质纵纹+生长线,reflectance .6,微透射+暖 attenuation 近 SSS
  teeth: {
    zh: '牙齿', keywords: ['牙齿', '牙', '门牙', '臼齿', 'tooth', 'teeth', 'enamel', 'molar'],
    color: 0xf2ead6, roughness: .28, metalness: 0, envMapIntensity: .8, normalScale: .3,
    tintMode: 'multiply', tileMeters: [.04, .04],
    height: (u, v, s = 0) => clamp(.5 + Math.sin(u * TAU * 48) * .045
      + Math.sin(v * TAU * 14 + fbm(u, v, 4, 2, s) * 2) * .035
      + (fbm(u, v, 28, 2, s + 3) - .5) * .06),
    tint: (u, v, s = 0) => {
      const band = .9 + Math.sin(v * TAU * 7 + fbm(u, v, 3, 2, s) * 1.6) * .05;
      const stain = sstep(.6, .88, fbm(u, v, 5, 3, s + 6));
      return [clamp(band - stain * .05), clamp(band * .97 - stain * .09),
        clamp(band * .9 - stain * .14)];
    },
    roughBase: .28, roughAmp: .1, roughMode: 'cavity-smooth',
    physical: { clearcoat: .6, clearcoatRoughness: .18, transmission: .12, thickness: .008,
      attenuationColor: 0xe8c898, attenuationDistance: .03, ior: 1.6,
      specularIntensity: 1.4, specularColor: 0xffffff, reflectance: .6,
      subsurfaceColor: 0xf5e3c0 },
    masks: { transmission: (u, v, s = 0) => clamp(.45 + Math.sin(v * TAU * 7) * .3
      + fbm(u, v, 6, 2, s + 2) * .25) },
    note: 'reflectance .6(F0≈.058,釉质档;three specularIntensity 1.4 等效);切端更透靠 transmissionMap 条带。黄牙把 color 往 0xe3d3a8 移,别只压 tint。',
  },
  // 指甲:纵向甲纹+甲床粉,清漆光泽+薄透射
  nail: {
    zh: '指甲', keywords: ['指甲', '甲面', 'nail', 'fingernail', 'toenail'],
    color: 0xe8b8ae, roughness: .22, metalness: 0, envMapIntensity: .8, normalScale: .3,
    tintMode: 'multiply', tileMeters: [.02, .02],
    height: (u, v, s = 0) => clamp(.5 + Math.sin(u * TAU * 36) * .06
      + (fbm(u, v, 24, 2, s) - .5) * .05),
    tint: (u, v, s = 0) => {
      const band = .88 + Math.sin(v * TAU * 2 + .8) * .07;      // 甲半月/游离缘明暗带
      const ridgeShade = Math.sin(u * TAU * 36) * .03;
      return [clamp(band + ridgeShade), clamp(band * .94 + ridgeShade),
        clamp(band * .93 + ridgeShade)];
    },
    roughBase: .22, roughAmp: .08, roughMode: 'cavity-smooth',
    physical: { clearcoat: .8, clearcoatRoughness: .12, transmission: .18, thickness: .0015,
      attenuationColor: 0xe89a8a, attenuationDistance: .01, ior: 1.45,
      specularIntensity: .8, reflectance: .45, subsurfaceColor: 0xf0b8a8 },
    masks: { transmission: (u, v, s = 0) => clamp(.4 + Math.sin(v * TAU * 2 + .8) * .35) },
    note: '涂甲油把 clearcoat→1、color 换甲油色、transmission→0;裸甲靠 transmission+粉 attenuation 出甲床血色。',
  },
  // 果皮:油胞凹坑+果粉/蜡质 clearcoat,背光透光 translucency+diffuseTransmission
  fruitSkin: {
    zh: '果皮', keywords: ['果皮', '苹果', '橙子', '柠檬', '水果', 'fruit skin', 'apple', 'orange', 'lemon', 'peel', 'fruit'],
    color: 0xb8321e, roughness: .42, metalness: 0, envMapIntensity: .7, normalScale: .55,
    tintMode: 'multiply', tileMeters: [.12, .12],
    translucency: { amount: .25, color: 0xe86a3a, thickness: .01 },
    height: (u, v, s = 0) => clamp(.52 + fbm(u, v, 8, 3, s) * .2
      - pit(u, v, 72, s + 1, .74) * .26 + (fbm(u, v, 48, 2, s + 3) - .5) * .07),
    tint: (u, v, s = 0) => {
      const blush = fbm(u, v, 4, 3, s + 2);
      const speckle = pit(u, v, 72, s + 1, .74);
      const base = mix3([.78, .84, .72], [1, .96, .9], blush);
      return base.map((c, i) => clamp(c + speckle * (.16 - i * .03)));
    },
    roughBase: .42, roughAmp: .16, roughMode: 'cavity-smooth',
    physical: { clearcoat: .7, clearcoatRoughness: .25, sheen: .2, sheenRoughness: .6,
      sheenColor: 0xffe0c0, specularIntensity: 1, reflectance: .5, // specInt=4·reflectance²(同上对齐)
      diffuseTransmission: .35, diffuseTransmissionColor: 0xd94f30,
      subsurfaceColor: 0xe86a3a },
    masks: { clearcoat: (u, v, s = 0) => clamp(.45 + fbm(u, v, 6, 3, s + 5) * .55) },
    note: '默认红苹果档;柑橘加大油胞 pit 权重与 normalScale、color 换橙;打蜡果 clearcoat→.9。背光透光由 translucency 注入项执行,SSS 预设见 SSS_PRESETS.fruit。',
  },
  // 油膜:水面油膜薄膜干涉,iridescence1+透明声明(router 须尊重 transparent/opacity)
  oilFilm: {
    zh: '油膜', keywords: ['油膜', '油污', '油彩', 'oil film', 'oil slick', 'oil sheen'],
    color: 0x14161c, roughness: .089, metalness: 0, envMapIntensity: 1.4, normalScale: .15,
    tintMode: 'absolute', tileMeters: [.4, .4],
    height: (u, v, s = 0) => clamp(.5 + Math.sin(filmPhase(u, v, s)) * .035
      + (fbm(u, v, 10, 2, s + 2) - .5) * .03),
    tint: (u, v, s = 0) => {
      const ph = filmPhase(u, v, s);
      return [0, 1, 2].map(i => clamp(.06 + (0.5 + 0.5 * Math.sin(ph + i * 2.1)) * .2));
    },
    roughBase: .089, roughAmp: .03, roughMode: 'cavity-smooth',
    physical: { iridescence: 1, iridescenceIOR: 1.3, iridescenceThicknessRange: [100, 800],
      transparent: true, opacity: .55, ior: 1.45, specularIntensity: 1,
      specularColor: 0xffffff, reflectance: .5 },
    masks: { iridescence: (u, v, s = 0) => clamp(.5 + Math.sin(filmPhase(u, v, s)) * .5) },
    note: '虹彩靠 iridescence 薄膜(厚度 100–800nm 条带),tint 彩带只是无 env 时兜底;须叠在水/湿地面之上,opacity 按覆盖度调,排序问题靠渲染顺序而非改材质。',
  },
  // 肥皂泡:极薄膜,高透明+虹彩+双面,depthWrite 关防自遮挡排序穿帮
  soapBubble: {
    zh: '肥皂泡', keywords: ['肥皂泡', '泡泡', '气泡', 'soap bubble', 'bubble'],
    color: 0xeef4f8, roughness: .089, metalness: 0, envMapIntensity: 1.5, normalScale: .1,
    tintMode: 'absolute', tileMeters: [.15, .15], side: 'double',
    height: (u, v, s = 0) => clamp(.5 + Math.sin(filmPhase(u, v, s + 3)) * .025
      + (fbm(u, v, 8, 2, s) - .5) * .025),
    tint: (u, v, s = 0) => {
      const ph = filmPhase(u, v, s + 3);
      return [0, 1, 2].map(i => clamp(.9 + Math.sin(ph + i * 2.1) * .07));
    },
    roughBase: .089, roughAmp: .02, roughMode: 'cavity-smooth',
    physical: { iridescence: 1, iridescenceIOR: 1.33, iridescenceThicknessRange: [100, 600],
      transparent: true, opacity: .28, transmission: 0, thickness: .001, ior: 1.33, // 实渲:transmission 采暗背景发灰,泡面靠反射+虹彩
      specularIntensity: 1, specularColor: 0xffffff, reflectance: .4, depthWrite: false },
    masks: { iridescence: (u, v, s = 0) => clamp(.5 + Math.sin(filmPhase(u, v, s + 3)) * .5) },
    note: '泡面靠 env 反射+虹彩条带,opacity .28 是起始档;膜厚不均靠 iridescenceThicknessRange 与掩码条带同源。depthWrite 关,多泡叠加仍可能排序穿帮,属渲染层问题。',
  },
  // 丝绸:缎纹(satin)经浮长+固结点,sheen Charlie 强掠射+anisotropy 方向光泽
  silk: {
    zh: '丝绸', keywords: ['丝绸', '绸缎', '缎面', '真丝', 'silk', 'satin'],
    color: 0xd8c8e8, roughness: .38, metalness: 0, envMapIntensity: .6, normalScale: .14, // 盲评:织纹过显像针织,压法线保缎面
    tintMode: 'multiply', tileMeters: [.3, .3], saturationGuard: true,
    height: (u, v, s = 0) => {
      const N = 40, cx = Math.floor(u * N), cy = Math.floor(v * N);
      const crown = Math.sin(Math.PI * (u * N - cx));
      const binding = (cx + 2 * cy) % 5 === 0;                  // 缎纹固结点(5 枚缎)
      return clamp(.3 + crown * .3 * (binding ? .5 : 1) + fbm(u, v, 64, 2, s) * .06);
    },
    tint: (u, v, s = 0) => {
      const d = .94 + Math.sin(u * TAU * 40) * .018 + (fbm(u, v, 6, 2, s + 2) - .5) * .04;
      return [clamp(d), clamp(d * .99), clamp(d * 1.01)];
    },
    roughBase: .38, roughAmp: .08, roughMode: 'cavity-rough',
    physical: { sheen: 1, sheenRoughness: .35, sheenColor: 0xfff4e0,
      anisotropy: .6, specularIntensity: .81, reflectance: .45 }, // specInt=4·reflectance²(three f0=.04·specInt 对齐 Filament f0=.16r²)
    note: '缎面光泽=sheen1+低 sheenRoughness+anisotropy,织向须对齐 UV;绉纱把 roughness→.7、sheenRoughness→.55。高饱和染色 saturationGuard 防 sheen 洗色。',
  },
  // 天鹅绒:绒毛 pile 高频起伏+强 sheen(掠射泛光、正面深色)
  velvet: {
    zh: '天鹅绒', keywords: ['天鹅绒', '丝绒', '绒布', 'velvet', 'velour'],
    color: 0x6e1423, roughness: .85, metalness: 0, envMapIntensity: .3, normalScale: .5,
    tintMode: 'multiply', tileMeters: [.3, .3], saturationGuard: true,
    height: (u, v, s = 0) => clamp(.14 + fbm(u, v, 64, 3, s) * .46
      + fbm(u, v, 12, 2, s + 3) * .34),
    tint: (u, v, s = 0) => {
      const pile = fbm(u, v, 10, 3, s + 2);
      const d = .68 + pile * .3;
      return [clamp(d), clamp(d * .94), clamp(d * .97)];
    },
    roughBase: .85, roughAmp: .1, roughMode: 'cavity-rough',
    physical: { sheen: 1, sheenRoughness: .55, sheenColor: 0xd98a9a,
      specularIntensity: .49, reflectance: .35 }, // specInt=4·.35²
    note: '绒感全靠 sheen Charlie 掠射项:正面深、边缘泛光,sheenColor 须比 color 浅一档同色系;换色时同步换 sheenColor。高饱和染色 saturationGuard 默认开。',
  },
  // 牛仔:3/1 斜纹(twill)对角肋+经纬织,纬纱泛白
  denim: {
    zh: '牛仔', keywords: ['牛仔', '牛仔裤', '丹宁', 'denim', 'jeans'],
    color: 0x2e4a72, roughness: .88, metalness: 0, envMapIntensity: .35, normalScale: .65,
    tintMode: 'multiply', tileMeters: [.25, .25],
    height: (u, v, s = 0) => clamp(.18 + weaveHeight(u, v, 36) * .34
      + Math.pow(.5 + .5 * Math.sin((u + v) * 18 * TAU), 2) * .3
      + fbm(u, v, 48, 2, s) * .12),
    tint: (u, v, s = 0) => {
      const rib = Math.pow(.5 + .5 * Math.sin((u + v) * 18 * TAU), 2);
      const weft = .5 + .5 * Math.sin(v * TAU * 36);
      const base = mix3([.7, .76, .92], [1, 1, 1], rib * .65);
      return base.map(c => clamp(c * (.92 + weft * .08) + (fbm(u, v, 8, 2, s + 2) - .5) * .05));
    },
    roughBase: .88, roughAmp: .1, roughMode: 'cavity-rough',
    physical: { sheen: .4, sheenRoughness: .7, sheenColor: 0xbfd0e8,
      specularIntensity: .64, reflectance: .4 }, // specInt=4·.4²
    note: '斜纹肋对角 45°(u+v 同频),纬纱白点靠 tint 肋顶提亮;水洗做旧把 color 往浅蓝移+加大 tint 斑驳。缝线/铆钉是几何与贴图叠加,不在此类。',
  },
};

// SSS 预设:剖面半径 RGB(mm,扩散剖面特征长度,红光穿透最深故 R>G>B)、
// wrap(绕射包裹档 0..1)、thickness/attenuation(three 透射厚度衰减,米)、
// subsurfaceColor(次表面散射色)。声明:这是 wrap 档近似,非真 BSSRDF——
// 无剖面卷积/无多层散射,靠 wrap 漫反射+thickness 衰减+translucency 背光项
// 拼出透光感;真 BSSRDF 须宿主引擎的 SSS pass 消费 profileRadiusMm。
export const SSS_APPROXIMATION = 'wrap 档近似,非真 BSSRDF:无剖面卷积,profileRadiusMm 供宿主 SSS pass,three 侧靠 wrap/thickness/attenuation/translucency 近似';
export const SSS_PRESETS = {
  skin: { zh: '皮肤', profileRadiusMm: [1.75, 1.0, 0.65], wrap: .5, thickness: .008,
    attenuationColor: 0xd96a4a, attenuationDistance: .02, subsurfaceColor: 0xe88a66,
    note: SSS_APPROXIMATION },
  wax: { zh: '蜡', profileRadiusMm: [3.5, 2.2, 1.4], wrap: .7, thickness: .03,
    attenuationColor: 0xe8a860, attenuationDistance: .06, subsurfaceColor: 0xf5c888,
    note: SSS_APPROXIMATION },
  jade: { zh: '玉', profileRadiusMm: [2.8, 2.0, 1.2], wrap: .6, thickness: .02,
    attenuationColor: 0x3a7a52, attenuationDistance: .04, subsurfaceColor: 0x7ab890,
    note: SSS_APPROXIMATION },
  marble: { zh: '大理石', profileRadiusMm: [4.5, 3.2, 2.0], wrap: .45, thickness: .05,
    attenuationColor: 0xd8d0c0, attenuationDistance: .1, subsurfaceColor: 0xe8e2d4,
    note: SSS_APPROXIMATION },
  fruit: { zh: '果肉/果皮', profileRadiusMm: [2.5, 1.5, 0.9], wrap: .65, thickness: .015,
    attenuationColor: 0xd94f30, attenuationDistance: .03, subsurfaceColor: 0xe86a3a,
    note: SSS_APPROXIMATION },
};

// 分层风化纯函数:基底参数账 + 四驱动(积尘/积雪/湿润/氧化,各 0..1)按
// 物理优先级混合——氧化改基底(最内层)→湿润水膜→积尘覆盖→积雪最外层,
// 后层覆盖前层(雪盖住湿光泽、尘盖住水膜)。积雪只上朝上面:有效雪量 =
// snow * upFacing(drivers.upFacing 缺省 1=全朝上,竖面传 ~0)。
// 返回 {colorScale:[r,g,b]乘子, roughness, metalness, clearcoat,
// normalScale, masks:{dust,snow,wet,oxidation} 有效权重账}。
// base 缺省 {colorScale:[1,1,1], roughness:.8, metalness:0, clearcoat:0, normalScale:1}。
export function layeredWeathering(base = {}, drivers = {}) {
  const d = {};
  for (const k of ['dust', 'snow', 'wet', 'oxidation']) {
    const v = drivers[k] ?? 0;
    if (!Number.isFinite(v)) throw new TypeError('weathering driver must be finite: ' + k);
    d[k] = clamp(v);
  }
  const up = drivers.upFacing === undefined ? 1 : clamp(drivers.upFacing);
  if (!Number.isFinite(up)) throw new TypeError('weathering driver must be finite: upFacing');
  const snowEff = d.snow * up;
  let colorScale = (base.colorScale ?? [1, 1, 1]).slice();
  let roughness = base.roughness ?? .8;
  let metalness = base.metalness ?? 0;
  let clearcoat = base.clearcoat ?? 0;
  let normalScale = base.normalScale ?? 1;
  // 1) 氧化:金属变锈(降 metalness、升粗糙、染锈色、清漆失效)
  if (d.oxidation > 0) {
    metalness *= 1 - .92 * d.oxidation;
    roughness = mix(roughness, .92, d.oxidation * .85);
    colorScale = mix3(colorScale, [.62, .38, .22], d.oxidation * .8);
    clearcoat *= 1 - d.oxidation;
  }
  // 2) 湿润:水膜压暗+降粗糙(下限 .089)+clearcoat 镜面层
  if (d.wet > 0) {
    roughness = Math.max(.089, roughness * (1 - .65 * d.wet));
    colorScale = colorScale.map(c => c * (1 - .35 * d.wet));
    clearcoat = mix(clearcoat, .8, d.wet);
    normalScale *= 1 - .3 * d.wet;
  }
  // 3) 积尘:哑光土色覆盖,盖住水膜光泽与金属感
  if (d.dust > 0) {
    roughness = mix(roughness, .96, d.dust * .85);
    colorScale = mix3(colorScale, [.78, .72, .62], d.dust * .8);
    clearcoat *= 1 - d.dust;
    metalness *= 1 - .7 * d.dust;
    normalScale = mix(normalScale, .55, d.dust * .6);
  }
  // 4) 积雪:最外层,近白高反照、盖一切光泽(仅朝上面,snowEff 已门控)
  if (snowEff > 0) {
    colorScale = mix3(colorScale, [1, 1, 1], snowEff); // 近白高反照,不压暗白基底
    roughness = mix(roughness, .85, snowEff * .9);
    metalness *= 1 - snowEff;
    clearcoat *= 1 - snowEff;
    normalScale = mix(normalScale, .35, snowEff * .8);
  }
  return { colorScale: colorScale.map(c => clamp(c, 0, 2)),
    roughness: clamp(roughness, .089, 1), metalness: clamp(metalness),
    clearcoat: clamp(clearcoat), normalScale: Math.max(0, normalScale),
    masks: { dust: d.dust, snow: snowEff, wet: d.wet, oxidation: d.oxidation } };
}

// 风化掩码场:四驱动的周期 1 空间分布 (u,v,seed?)=>[0,1],喂 layeredWeathering
// 的逐像素版或生成掩码图;seed 在建场时绑定,调用时可覆盖。
export function weatherMaskFields(seed = 0) {
  return {
    dust: (u, v, s = seed) => clamp(sstep(.38, .72, fbm(u, v, 4, 3, s + 11))),
    snow: (u, v, s = seed) => clamp(sstep(.42, .7, fbm(u, v, 3, 3, s + 23))
      * (.75 + fbm(u, v, 12, 2, s + 24) * .35)),
    wet: (u, v, s = seed) => clamp(sstep(.4, .74, fbm(u, v, 3, 3, s + 37))
      * (.7 + Math.pow(ridge(u, v, 6, 2, s + 38), 3) * .45)), // 斑块+水痕脊线
    oxidation: (u, v, s = seed) => clamp(sstep(.44, .66,
      fbm(u, v, 4, 4, s + 51) + (fbm(u, v, 16, 2, s + 59) - .5) * .25)),
  };
}

// 背光透射纯核(叶/果皮/薄 SSS 件):NoL=法线·光向,VoL=视向·光向
// (视向/光向均从表面指向相机/光源;背光时光在表面背面,VoL→-1、NoL→-1)。
// 项 = amount * 相位(pow((1-VoL)/2,3),正对光源最强) * wrap 背面包裹
// * 厚度衰减 exp(-30*thickness)(thickness 米,叶 .03→.41)。
// color: [r,g,b] 0..1 或 0xRRGGBB,缺省白;返回 [r,g,b] 透射辐亮度乘子。
// router 的 onBeforeCompile 注入 GLSL 与本核同式,改一处须同步另一处。
export function translucencyTerm({ NoL = 0, VoL = 0, thickness = 0,
    translucency = 0, color = [1, 1, 1] } = {}) {
  const amount = clamp(typeof translucency === 'number'
    ? translucency : (translucency?.amount ?? 0));
  const rgb = Array.isArray(color) ? color
    : [(color >> 16) & 255, (color >> 8) & 255, color & 255].map(v => v / 255);
  const phase = Math.pow(clamp((1 - VoL) / 2), 3);
  const wrap = clamp((amount - NoL) / (1 + amount));
  const atten = Math.exp(-30 * Math.max(0, thickness));
  const t = amount * phase * (.3 + .7 * wrap) * atten;
  return rgb.map(c => clamp(c) * t);
}
