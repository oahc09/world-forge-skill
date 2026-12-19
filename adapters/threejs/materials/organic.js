// materials/organic @bound 材质库·有机/织物类:10 类条目,纯数据+纯函数核,THREE 注入方消费
// 约定:height/tint 均为 (u,v,seed)=>周期 1 可平铺(整数周期 sin + 周期 pnoise/fbm),值域 [0,1];
//   tint 是 color 的乘子(含色偏,非绝对色):albedo = color × tint,故整体 ≤1、只压暗不提亮;
//   roughBase≈roughness(roughnessMap 已含 base 时材质 roughness 设 1,见 ../pbr-texture.js pbrSet);
//   physical 直接展开进 MeshPhysicalMaterial;sheen/iridescence 需 Physical 类,Standard 会忽略未知键。
// 方向性:毛发/兽毛/骨纹丝缕沿 +v、横向(u)高频;UV 朝向不对时靠 repeat 拉伸或旋转 UV 对齐,救不了乱 UV。
import {pnoise, fbm} from '../systems/pbr-texture.js';

const TAU = Math.PI * 2;
const cl = x => Math.min(1, Math.max(0, x));
// 三角波:周期 1、u=0/1 同值,用于羽枝人字纹/层纹折返,接缝连续(仅导数折返)
const tri = u => Math.abs((((u % 1) + 1) % 1) - .5);
// 脊线:fbm 等高线附近隆起→裂纹/细纹/玉脉;fbm 周期 1 故脊线可平铺
const ridge = (u, v, base, oct, s) => { const r = 1 - Math.abs(2 * fbm(u, v, base, oct, s) - 1); return r * r; };
// 凹坑:高频噪声超阈下陷→毛孔/麻点;阈值越高坑越稀。
// 2026-12-17 上游 hash 修复前 pnoise 值域 [0,.5],th .7-.85 永不
// 触发(毛孔/雀斑/纤维屑整支失效);修复后值域 [0,1) 均值 .5,
// 128² 网格实测触发率 th.7/.72/.76/.78/.8/.85 =
// 18.9%/16.5%/12.4%/10.6%/8.7%/4.7%,与稀疏凹坑设计口径一致,
// 阈值不改。同种子纹理形态会变,旧截图不可直接对照。
const pit = (u, v, period, s, th) => Math.max(0, pnoise(u, v, period, s) - th) / (1 - th);
// 丝缕:横向 n 根圆柱状丝 + 低频相位扭曲(防直尺条纹);n 整数保证 u 向平铺,扭曲源 fbm 周期 1
const strands = (u, v, n, s, warp = 2.2) =>
  Math.pow(.5 + .5 * Math.sin((u * n + fbm(u, v, 3, 2, s) * warp) * TAU), 1.5);

// 面板缝场(tent variant):缝在 u=0 边(缝距=tileMeters 宽),双针明线距缝 0.02 周期,
// 针脚沿 v 60 针/周期虚线。全部整数周期→平铺无缝;返回值域[0,1]。
const seamField = (u, v) => {
  const du = Math.min(u, 1 - u);
  const groove = Math.exp(-((du / .006) ** 2));
  const row = Math.exp(-(((du - .02) / .004) ** 2));
  const ph = (v * 60) % 1;
  const dash = Math.min(1, Math.max(0, (ph - .08) / .1)) * Math.min(1, Math.max(0, (.68 - ph) / .1));
  return {groove, stitch: row * dash};
};
const weaveHeight = (u, v, s, N) => {
  const cx = Math.floor(u * N), cy = Math.floor(v * N);
  const fx = u * N - cx, fy = v * N - cy;
  const top = (cx + cy) % 2 === 0 ? Math.sin(Math.PI * fx) : Math.sin(Math.PI * fy);
  return top;
};

export const ORGANIC = {
  // 平纹织物:经纬交替浮沉(格奇偶决定谁在上,丝截面 sin(π·frac) 在格界归零→连续);N 偶数保接缝奇偶一致
  fabric: {
    zh: '织物', keywords: ['织物', '布料', '衣服', '窗帘', '床单', '沙发', '地毯', '棉麻', '帐篷', '帆布', 'fabric', 'cloth', 'linen', 'cotton', 'curtain', 'shirt', 'upholstery', 'textile', 'tent', 'canvas'],
    color: 0x9a8f82, roughness: .92, metalness: 0, envMapIntensity: .35, normalScale: .6,
    // 受光饱和保护:高饱和染色时 router 把 sheenColor 拉向本色并压 sheen 上限
    // (旧 sheen=1 暖白掠射光把橙红帐篷洗成鲑鱼粉,first-draft-protocol hiSat MISS)
    saturationGuard: true,
    height: (u, v, s = 0) => cl(weaveHeight(u, v, s, 40) * .62
      + fbm(u, v, 96, 2, s) * .18 + fbm(u, v, 6, 2, s + 3) * .2),    // 纤维毛羽+粗节纱
    tint: (u, v, s = 0) => { const d = .88 + fbm(u, v, 5, 3, s) * .14,
      warp = Math.sin(u * TAU * 40) * .02, weft = Math.sin(v * TAU * 40) * .008; // 经向条纹强于纬向=织向可读
      return [cl(d + warp), cl(d + weft), cl(d - warp)]; },
    roughBase: .92, roughAmp: .12, roughMode: 'cavity-rough',
    special: 'sheen', physical: {sheen: .55, sheenRoughness: .72, sheenColor: 0xfff2e0},
    variants: {
      // 帐篷/帆布面板:tileMeters 0.9m=一幅布宽(缝距),织纹 120 根/周期保 7.5mm 丝径不变;
      // 缝沟下陷+双针明线凸起针脚,形色同源;缝向沿 v,横缝转 UV 90°。
      tent: {zh: '帐篷面板', tileMeters: [.9, .9], normalScale: .85,
        height: (u, v, s = 0) => { const sm = seamField(u, v);
          return cl(.18 + weaveHeight(u, v, s, 120) * .42 + fbm(u, v, 8, 2, s + 3) * .14
            - sm.groove * .26 + sm.stitch * .16); },
        tint: (u, v, s = 0) => { const sm = seamField(u, v);
          const d = (.88 + fbm(u, v, 5, 3, s) * .13) * (1 - sm.groove * .3);
          const warp = Math.sin(u * TAU * 120) * .015;
          const base = [cl(d + warp), cl(d), cl(d - warp)];
          return base.map((c, i) => cl(c + ([1, .99, .95][i] - c) * sm.stitch * .75)); },
        physical: {sheen: .45, sheenRoughness: .75, sheenColor: 0xfff2e0, anisotropy: .35},
        note: '缝距=tileMeters宽0.9m,surfaceMeters反推repeat即得面板数;针脚15mm/双针距缝18mm。'},
    },
    note: 'sheen 模拟纤维掠射光泽(天鹅绒/丝绸调 sheenRoughness→.3、roughness→.6);repeat 按织纹密度,40 根/周期;帐篷/帆布用 variant tent(面板缝+明线);高饱和色 saturationGuard 默认开(opts.saturationGuard=false 关)',
  },
  // 皮肤:细毛孔凹坑+极细皮纹脊+低频起伏;法线须弱,强了变橘皮
  skin: {
    zh: '皮肤', keywords: ['皮肤', '脸', '手', '身体', '人物', 'skin', 'face', 'hand', 'body', 'flesh'],
    color: 0xc68863, roughness: .55, metalness: 0, envMapIntensity: .5, normalScale: .35,
    height: (u, v, s = 0) => cl(.52 + fbm(u, v, 8, 3, s) * .26
      - pit(u, v, 128, s + 1, .72) * .34 - pit(u, v, 64, s + 2, .78) * .22
      + ridge(u, v, 24, 2, s + 4) * .12),
    tint: (u, v, s = 0) => { const blush = fbm(u, v, 4, 3, s), freck = pit(u, v, 96, s + 5, .8);
      return [cl(.94 + blush * .06 - freck * .18), cl(.88 + blush * .02 - freck * .22), cl(.86 - blush * .04 - freck * .2)]; },
    roughBase: .55, roughAmp: .18, roughMode: 'cavity-smooth', // 毛孔/皮沟积油略滑,T 区靠 roughAmp 斑驳
    special: 'subsurface',
    physical: {sheen: .25, sheenRoughness: .6, sheenColor: 0xffd9c0, thickness: .6,
      attenuationColor: 0xd96a4a, attenuationDistance: .8, ior: 1.4, specularIntensity: .6},
    note: 'SSS 近似:thickness/attenuation 仅 transmission>0 时生效,默认靠 sheen+暖色偏;开 transmission .15~.3 须自担透光伪影。color 为中间肤色,按角色改',
  },
  // 毛发:细丝缕各向异性;anisotropy 需 three r158+ Physical,旧版忽略
  hair: {
    zh: '毛发', keywords: ['头发', '毛发', '发丝', '发型', 'hair', 'hairstyle', 'strand'],
    color: 0x2b1d16, roughness: .42, metalness: 0, envMapIntensity: .7, normalScale: .8,
    height: (u, v, s = 0) => cl(strands(u, v, 64, s) * .72 + strands(u, v, 32, s + 6, 3.2) * .18 + fbm(u, v, 6, 2, s + 2) * .1),
    tint: (u, v, s = 0) => { const band = Math.pow(Math.max(0, Math.sin((u * 64 + fbm(u, v, 3, 2, s) * 2.2) * TAU)), 6);
      const d = .78 + fbm(u, v, 5, 2, s + 1) * .18 + band * .14;
      return [cl(d), cl(d * .96), cl(d * .93)]; },                                        // 丝缕高光带+束间明暗
    roughBase: .42, roughAmp: .2, roughMode: 'cavity-rough',
    special: 'sheen', physical: {sheen: .8, sheenRoughness: .35, sheenColor: 0xc9a17a, anisotropy: .7},
    note: '丝缕沿 +v;真各向异性高光靠 anisotropy(切线方向须与丝缕对齐),sheen 兜底掠射光泽',
  },
  // 兽毛:比毛发粗、成簇(低频簇掩膜调制丝缕振幅),根暗尖亮
  fur: {
    zh: '兽毛', keywords: ['兽毛', '皮毛', '猫', '狗', '动物', '绒毛', 'fur', 'animal', 'cat', 'dog', 'pelt'],
    color: 0x7a5a3d, roughness: .85, metalness: 0, envMapIntensity: .4, normalScale: 1,
    height: (u, v, s = 0) => { const clump = fbm(u, v, 5, 3, s);
      return cl(strands(u, v, 36, s + 1, 3) * (.35 + clump * .55) + clump * .28 + fbm(u, v, 72, 2, s + 3) * .12); },
    tint: (u, v, s = 0) => { const clump = fbm(u, v, 5, 3, s), tip = strands(u, v, 36, s + 1, 3);
      const d = .68 + clump * .2 + tip * .14;
      return [cl(d), cl(d * .95), cl(d * .88)]; },                                        // 簇间暗、毛尖亮且偏暖
    roughBase: .85, roughAmp: .15, roughMode: 'cavity-rough',
    special: 'sheen', physical: {sheen: 1, sheenRoughness: .6, sheenColor: 0xe8d0a8},
    note: '簇状而非单丝;长毛轮廓仍靠几何/shell 层,法线只骗表面',
  },
  // 皮革:毛孔凹坑+裂纹脊线(负)+低频褶皱;clearcoat 低=油蜡面,非漆面
  leather: {
    zh: '皮革', keywords: ['皮革', '皮包', '皮鞋', '皮衣', '沙发皮', 'leather', 'bag', 'shoe', 'jacket', 'hide'],
    color: 0x6e4526, roughness: .62, metalness: 0, envMapIntensity: .6, normalScale: .9,
    height: (u, v, s = 0) => cl(.5 + fbm(u, v, 7, 3, s) * .26
      - pit(u, v, 96, s + 1, .7) * .3 - pit(u, v, 48, s + 2, .76) * .2
      - Math.pow(ridge(u, v, 9, 3, s + 4), 2) * .22),
    tint: (u, v, s = 0) => { const wear = fbm(u, v, 4, 3, s), crack = Math.pow(ridge(u, v, 9, 3, s + 4), 2);
      const d = .8 + wear * .18 - crack * .22;
      return [cl(d), cl(d * .94), cl(d * .88)]; },                                        // 磨损发亮、裂纹积垢发暗
    roughBase: .62, roughAmp: .22, roughMode: 'cavity-rough', // 裂纹干涩更糙,凸面磨光
    physical: {clearcoat: .25, clearcoatRoughness: .5, sheen: .15, sheenRoughness: .7, sheenColor: 0xd9b48c},
    note: 'clearcoat .25 油蜡面;做旧加大 roughAmp 与裂纹深度,漆皮 clearcoat→.8/roughness→.35',
  },
  // 纸:纤维高频细噪+斜向短纤维条纹+低频浆斑;近全漫反射
  paper: {
    zh: '纸', keywords: ['纸', '书页', '纸张', '信纸', '卡纸', 'paper', 'page', 'book', 'sheet', 'card'],
    color: 0xf2ead8, roughness: .95, metalness: 0, envMapIntensity: .3, normalScale: .4,
    height: (u, v, s = 0) => cl(.45 + fbm(u, v, 128, 2, s) * .3 + fbm(u, v, 10, 2, s + 2) * .18
      + Math.sin((u * 56 + v * 24 + fbm(u, v, 8, 2, s + 4) * 4) * TAU) * .05
      + Math.sin((u * -40 + v * 64 + fbm(u, v, 8, 2, s + 6) * 4) * TAU) * .05),           // 双向斜纤维
    tint: (u, v, s = 0) => { const age = fbm(u, v, 4, 3, s), fleck = pit(u, v, 128, s + 3, .85);
      return [cl(.97 - fleck * .12), cl(.96 - age * .03 - fleck * .12), cl(.93 - age * .1 - fleck * .1)]; }, // 泛黄斑+纤维屑
    roughBase: .95, roughAmp: .08, roughMode: 'cavity-rough',
    physical: {sheen: .15, sheenRoughness: .8, sheenColor: 0xffffff},
    note: '印刷面文字/图案另叠 map,tint 只做纸基;宣纸/和纸加大纤维条纹振幅',
  },
  // 羽毛:羽枝人字纹(中央羽轴在 tri 折返处)+枝间细槽;结构色弱虹彩
  feather: {
    zh: '羽毛', keywords: ['羽毛', '羽翼', '鸟', '翅膀', 'feather', 'wing', 'bird', 'plume'],
    color: 0xd8d3c8, roughness: .6, metalness: 0, envMapIntensity: .6, normalScale: .7,
    height: (u, v, s = 0) => { const barb = Math.pow(.5 + .5 * Math.sin((v * 28 + tri(u) * 24 + fbm(u, v, 6, 2, s) * 1.5) * TAU), 1.4);
      const shaft = Math.pow(Math.max(0, 1 - Math.abs(tri(u) - .5) * 14), 2);            // u≈0/1 处羽轴隆起
      return cl(barb * .58 + shaft * .3 + fbm(u, v, 64, 2, s + 2) * .12); },
    tint: (u, v, s = 0) => { const ph = (v * 6 + tri(u) * 4 + fbm(u, v, 4, 2, s) * 2) * TAU, d = .88 + fbm(u, v, 6, 2, s + 1) * .1;
      return [cl(d + Math.sin(ph) * .04), cl(d + Math.sin(ph + 2.1) * .04), cl(d + Math.sin(ph + 4.2) * .05)]; },
    roughBase: .6, roughAmp: .18, roughMode: 'cavity-rough',
    special: 'sheen', physical: {sheen: .7, sheenRoughness: .45, sheenColor: 0xdfe8ff,
      iridescence: .3, iridescenceIOR: 1.3, iridescenceThicknessRange: [100, 350]},
    note: '单根羽毛贴图:羽轴沿 v 在 u 接缝处,repeat 须 [1,n];孔雀/蜂鸟虹彩 iridescence→.8',
  },
  // 骨/角:纵向生长纹丝缕(弱)+稀疏血管孔+低频斑驳;角环纹靠 note 变体
  bone: {
    zh: '骨/角', keywords: ['骨', '骨头', '角', '象牙', '鹿角', 'bone', 'horn', 'ivory', 'antler', 'skull'],
    color: 0xe6dcc4, roughness: .5, metalness: 0, envMapIntensity: .5, normalScale: .5,
    height: (u, v, s = 0) => cl(.5 + strands(u, v, 28, s, 1.6) * .16 + fbm(u, v, 9, 3, s + 2) * .24
      - pit(u, v, 80, s + 3, .8) * .26 - Math.pow(ridge(u, v, 12, 2, s + 5), 2) * .12),
    tint: (u, v, s = 0) => { const age = fbm(u, v, 4, 3, s), grain = strands(u, v, 28, s, 1.6);
      const d = .9 + grain * .06 - age * .06;
      return [cl(d), cl(d * .97 - age * .02), cl(d * .9 - age * .07)]; },                 // 年久泛黄
    roughBase: .5, roughAmp: .2, roughMode: 'cavity-rough',
    physical: {clearcoat: .15, clearcoatRoughness: .6, sheen: .1, sheenRoughness: .7, sheenColor: 0xfff6e0},
    note: '象牙/抛光骨 roughness→.32、clearcoat→.35;牛角环纹另加 sin(v·TAU·12) 项并把 color 调深棕',
  },
  // 贝壳珍珠母:层状台阶纹(正弦整形出平台)+虹彩薄膜干涉,clearcoat 给釉面
  shell: {
    zh: '贝壳珍珠母', keywords: ['贝壳', '珍珠', '珍珠母', '螺壳', 'shell', 'pearl', 'nacre', 'mother of pearl'],
    color: 0xf0e6da, roughness: .28, metalness: 0, envMapIntensity: 1.1, normalScale: .45,
    height: (u, v, s = 0) => { const layer = .5 + .5 * Math.sin((v * 10 + fbm(u, v, 3, 3, s) * 2.4) * TAU);
      return cl(Math.pow(layer, .55) * .62 + fbm(u, v, 48, 2, s + 2) * .14 + .18); },      // 幂整形:平台宽、层界陡
    tint: (u, v, s = 0) => { const ph = (v * 10 + fbm(u, v, 3, 3, s) * 2.4) * TAU;
      return [cl(.95 + Math.sin(ph) * .05), cl(.94 + Math.sin(ph + 2.1) * .05), cl(.95 + Math.sin(ph + 4.2) * .05)]; }, // 粉/绿/蓝层间流转
    roughBase: .28, roughAmp: .14, roughMode: 'cavity-smooth',
    special: 'iridescence',
    physical: {iridescence: .9, iridescenceIOR: 1.35, iridescenceThicknessRange: [120, 480],
      clearcoat: .6, clearcoatRoughness: .25, ior: 1.5, specularIntensity: 1},
    note: '虹彩靠 iridescence 薄膜(three r137+),tint 层色只是兜底;envMapIntensity 须≥1 才出彩,无环境图则发灰',
  },
  // 蜡/玉石半透:近光滑低频云絮+玉脉细脊(弱);半透靠 thickness+attenuation
  wax: {
    zh: '蜡/玉石半透', keywords: ['蜡', '蜡烛', '玉', '玉石', '翡翠', '半透', 'wax', 'candle', 'jade', 'translucent'],
    color: 0xe8d9b0, roughness: .38, metalness: 0, envMapIntensity: .7, normalScale: .25,
    height: (u, v, s = 0) => cl(.42 + fbm(u, v, 6, 3, s) * .32 + fbm(u, v, 40, 2, s + 2) * .1
      + Math.pow(ridge(u, v, 5, 3, s + 4), 3) * .14),
    tint: (u, v, s = 0) => { const cloud = fbm(u, v, 5, 3, s), vein = Math.pow(ridge(u, v, 5, 3, s + 4), 3);
      const d = .86 + cloud * .12 + vein * .06;
      return [cl(d), cl(d * .98), cl(d * .92 + vein * .04)]; },                           // 云絮明暗+玉脉偏青白
    roughBase: .38, roughAmp: .12, roughMode: 'cavity-smooth',
    special: 'subsurface',
    physical: {thickness: 1.2, attenuationColor: 0xe8a860, attenuationDistance: 1.5, ior: 1.45,
      clearcoat: .3, clearcoatRoughness: .4, sheen: .3, sheenRoughness: .6, sheenColor: 0xffe8c0},
    note: '同 skin:thickness 须 transmission>0 才生效,蜡烛透光 transmission .4~.6+粗糙;玉石 color→青绿、attenuationColor→深绿、roughness→.25',
  },
};
