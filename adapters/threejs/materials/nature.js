// materials/nature 材质库·自然类:10类(sky/grass/ice/snow/water/leaf/sand/mud/stone/wood)
// 约定(与../pbr-texture.js 对齐):height/tint 为纯函数核,只用 import 的 pnoise/fbm 与 Math,
// 无 DOM/THREE 依赖,可 node 单测;周期1可平铺(整数周期噪声 + 整数周 sin 条纹)。
// 唯一例外 sky:v 是仰角(0地平→1天顶)不平铺,u 方位角平铺,见其 note。
// tint 语义:绝对色 sRGB 分量 [r,g,b]∈[0,1],直接生成 baseColor 贴图,不要再乘 color;
// color 字段是该材质的平均/回退色(无贴图时用),与 tint 均值大致一致。
// height 语义:[0,1] 微观高度,喂 pbrSet(THREE,{preset:entry.height,roughBase,roughAmp,roughMode,seed})
// 派生 normal/roughness/AO 三图,再 applyPBR(mat,set,entry.normalScale)。
// 注意 applyPBR 会把 mat.roughness 置1(粗糙图已含 roughBase);entry.roughness 是无贴图回退值。
// 材质构造:MeshPhysicalMaterial({color,roughness,metalness,envMapIntensity,...physical});
// physical 里 attenuationColor/sheenColor 给 0xRRGGBB 数字(THREE setValues 对 Color 字段自动.set(数字))。
// 朝向约定:wood 纹理沿 u 为木纹长轴(年轮条纹沿 v 变化);grass 叶尖朝 +v(竖纹沿 v);
// leaf 中脉沿 v;water/sand 波纹脊线大致沿 u。repeat 拉伸可改各向异性。
// 物理常识基线:自然类全是电介质 metalness=0;冰 ior1.31/水1.33(F0≈0.02,靠 env 反射不靠金属度);
// 雪/草/沙高 roughness;湿泥/水面低 roughness + clearcoat 水膜;叶蜡质层半光泽+透光。
import { pnoise, fbm } from '../systems/pbr-texture.js'; // IMPORT_KEEP

const clamp01 = x => Math.min(1, Math.max(0, x));
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t);};
// 上游 pnoise/fbm 值域 [0,1) 均值 .5(2026-12-17 hash 有符号右移修复后);
// 此前值域 [0,.5] 靠此处 ×2 钳制补偿,修复后已去补偿,本模块阈值与
// ridge/crack 等值线语义按原设计口径不变。同种子纹理形态会变。
const pn = pnoise;
const fn = fbm;
// 脊线:噪声等值线处隆起(石棱/叶脉);裂纹线:等值线处下陷(冰裂),两者同源取反
const ridge = (u, v, period, seed) => 1 - Math.abs(2 * pn(u, v, period, seed) - 1);
const crack = (u, v, period, seed, sharp = 10) => Math.pow(ridge(u, v, period, seed), sharp);
// 沉积层理:6 层/tile(stone tileMeters 3m→层厚≈0.5m),层界被低频噪声弯折(褶皱/倾斜感),
// 每层硬度逐层恒定(采样点落在周期格点上,层 6 与层 0 同值保 v 向平铺);
// 硬层差异侵蚀突出、软层内凹,层界出檐口台阶——各向同性 ridged 噪声给不出方向读数,岩壁因此发平。
const strata = (u, v, s) => {
const t = v * 6 + (fn(u, v, 3, 2, s + 19) - .5) * 1.1;
const layer = Math.floor(t), frac = t - layer;
const hard = pn((((layer % 6) + 6) % 6) / 6, .37, 6, s + 21);
const ledge = Math.exp(-((Math.min(frac, 1 - frac) / .07) ** 2)); // 层界檐口
return {hard, frac, ledge};
};
// 节理裂纹:近竖直一组(4 条/tile≈0.75m 间距,噪声弯折)+各向同性细裂网,两级尺度
const joints = (u, v, s) => {
const warp = (fn(u, v, 4, 2, s + 23) - .5) * .35;
const vert = Math.pow(.5 + .5 * Math.sin((4 * u + warp) * Math.PI * 2), 24);
return clamp01(vert * .8 + crack(u, v, 7, s + 31, 18) * .55);
};

export const NATURE = {
// ---- 天空:特殊,非PBR表面。tint=渐变+云的绝对色,height=云密度(可作云层 alpha/遮罩) ----
sky: {
zh: '天空', keywords: ['天空', '天幕', '蓝天', '晴空', '云', '云层', '地平线', 'sky', 'cloud', 'clouds', 'horizon', 'atmosphere'],
color: 0x7fb2dd, roughness: 1, metalness: 0, envMapIntensity: 0, normalScale: 0,
height: (u, v, s = 0) => { // 云密度:fbm 云团 × 仰角窗(地平与天顶云都淡,中空最浓)
const cloud = sstep(.46,.68, fn(u, v, 3, 4, s) *.7 + fn(u, v, 8, 3, s + 4) *.3);
return clamp01(cloud * Math.sin(Math.PI * clamp01(v)) **.7);
},
tint: (u, v, s = 0) => { // 地平暖白→中空蓝→天顶深蓝,云处混白(云底略灰)
const grad = v <.35? mix3([.98,.82,.62], [.55,.70,.88], sstep(0,.35, v))
: mix3([.55,.70,.88], [.16,.34,.66], sstep(.35, 1, v));
const c = NATURE.sky.height(u, v, s);
return mix3(grad, [.93,.95,.98], c *.85).map(clamp01);
},
roughBase: 1, roughAmp: 0, roughMode: 'cavity-rough', special: 'sky',
note: '非PBR:用 BackSide 球/盒 + tint 生成 equirect 贴图或走 systems/skybox 主推资产(gradient-sky 已降极简档);v=仰角不平铺;太阳盘是方向量不在此(着色器加),夜空/晚霞需另换渐变端点。',
},

grass: {
zh: '草地', keywords: ['草地', '草坪', '草原', '草丛', '青草', '绿地', '牧场', 'grass', 'lawn', 'meadow', 'turf', 'pasture'],
color: 0x547038, roughness:.95, metalness: 0, envMapIntensity:.35, normalScale:.9,
// 双面+透光近似:草卡/叶卡背面不剔除不发黑;translucency 为宿主 wrap/SSS 着色
// 的参数契约(grass-system 已消费同类量),router 只落 side/sheens 与 userData,不开 transmission
// (整片草地进透射 pass 又贵又排序穿帮)。
side: 'double', translucency: {amount:.35, color: 0x86b04c, thickness:.02},
height: (u, v, s = 0) => { // 竖直叶条纹(高频u+噪声弯折)×簇团调制,簇间露土下陷
const blade = Math.pow(.5 +.5 * Math.sin((56 * u + 3 * fn(u, v, 3, 2, s)) * Math.PI * 2), 1.6);
const clump = fn(u, v, 5, 3, s + 2);
return clamp01(blade * (.35 +.65 * clump) *.8 + clump *.2);
},
tint: (u, v, s = 0) => { // 去饱和基绿+沿 v 拉长的叶向 streak(整数倍采样保平铺,低幅防摩尔)
const h = fn(u, v, 6, 3, s + 2), dry = sstep(.58,.8, fn(u, v, 4, 3, s + 6));
const streak = pn(u * 2, v, 12, s + 17); // u 向 4 倍频/v 向原频=叶向拉长,破簇团平色与锥阵列感
const green = mix3([.20,.32,.13], [.44,.56,.25], h);
const lit = mix3(mix3(green, [.16,.26,.10], (1 - streak) *.45), [.54,.64,.28], streak *.5); // 叶尖受光黄绿只沿叶向出现
return mix3(lit, [.62,.55,.30], dry *.55).map(clamp01);
},
roughBase:.95, roughAmp:.08, roughMode: 'cavity-rough', special: 'sheen',
physical: { sheen:.4, sheenColor: 0xaec97e, sheenRoughness:.75},
note: '远景地面用此贴图即可;近景草叶须几何/alpha 草簇(systems/grass-system 或 forms/grass-clump),纯贴图近看是绿地毯;颜色务必去饱和。side=double 默认开(草卡背面),纯地面可 opts.side=front 省填充。',
},

ice: {
zh: '冰', keywords: ['冰', '冰山', '冰面', '冰湖', '冰川', '冰块', '冰柱', '结冰', 'ice', 'iceberg', 'glacier', 'frozen lake', 'icicle'],
color: 0x8fc3d8, roughness:.32, metalness: 0, envMapIntensity: 1, normalScale:.55,
height: (u, v, s = 0) => { // 平滑冰面 + 两级裂纹网下陷 + 气泡微粒
const base = fn(u, v, 4, 3, s) *.55 +.3;
const cracks = crack(u, v, 6, s + 1, 12) *.34 + crack(u, v, 18, s + 3, 16) *.18;
return clamp01(base - cracks + pn(u, v, 96, s + 5) *.06);
},
tint: (u, v, s = 0) => { // 深处饱和冰蓝,裂纹/气泡处因散射发白
const deep = fn(u, v, 3, 3, s + 8);
const white = clamp01(crack(u, v, 6, s + 1, 8) + sstep(.75,.95, pn(u, v, 64, s + 5)) *.5);
return mix3(mix3([.62,.82,.90], [.25,.55,.72], deep), [.96,.99, 1], white *.8).map(clamp01);
},
roughBase:.32, roughAmp:.3, roughMode: 'cavity-rough', special: 'transmission',
physical: { transmission:.45, thickness: 1.2, ior: 1.31, attenuationColor: 0x9fd4e8, attenuationDistance: 1.8, specularIntensity: 1},
note: '薄冰/冰块用 transmission;整座冰山不透明,须把 transmission 置0 靠 tint 冰蓝+裂纹白,否则透射pass又贵又假;裂纹凹处更糙(霜)。',
},

snow: {
zh: '雪', keywords: ['雪', '雪地', '雪原', '积雪', '雪山', '雪堆', 'snow', 'snowfield', 'snowdrift', 'snowy'],
color: 0xf0f5fa, roughness:.85, metalness: 0, envMapIntensity:.55, normalScale:.35,
height: (u, v, s = 0) => // 软雪丘低频起伏 + 晶粒微糙,无锐边
clamp01(fn(u, v, 3, 4, s) *.75 + fn(u, v, 40, 2, s + 2) *.25),
tint: (u, v, s = 0) => { // 近白不纯白:凹处偏蓝(天空散射),高频晶面闪点
const h = NATURE.snow.height(u, v, s);
const glint = sstep(.93,.995, pn(u, v, 160, s + 7));
const base = mix3([.78,.85,.96], [.97,.98, 1], h);
return base.map(c => clamp01(c + glint *.12));
},
roughBase:.85, roughAmp:.1, roughMode: 'cavity-rough', special: 'subsurface',
physical: { sheen:.4, sheenColor: 0xdcecf8, sheenRoughness:.6, ior: 1.31},
note: '闪烁靠微法线+env 反射,tint 闪点只是辅助;纯白 color 会爆曝,留蓝灰凹部;脚印/车辙是几何或 decal,非此贴图。',
},

water: {
zh: '水', keywords: ['水', '水面', '湖面', '海面', '海洋', '河流', '池塘', '水池', 'water', 'lake', 'ocean', 'sea', 'river', 'pond', 'pool'],
color: 0x14505e, roughness:.08, metalness: 0, envMapIntensity: 1.25, normalScale:.8,
height: (u, v, s = 0) => { // 两列交叉波(整数波数可平铺)+fbm 碎波,动画时滚动 repeat offset
const warp = fn(u, v, 3, 2, s) * 1.6;
const w1 = Math.sin((3 * u + 2 * v + warp) * Math.PI * 2);
const w2 = Math.sin((-2 * u + 5 * v + warp *.7) * Math.PI * 2);
return clamp01(.5 + w1 *.2 + w2 *.13 + (fn(u, v, 16, 3, s + 3) -.5) *.3);
},
tint: (u, v, s = 0) => { // 深水青蓝,波峰略透亮;主要靠 attenuation,此为不透明回退色
const h = NATURE.water.height(u, v, s);
return mix3([.03,.16,.22], [.10,.38,.44], h).map(clamp01);
},
roughBase:.08, roughAmp:.07, roughMode: 'cavity-smooth', special: 'water',
physical: { transmission:.85, thickness:.6, ior: 1.33, attenuationColor: 0x2e7d8c, attenuationDistance: 2.5, specularIntensity: 1},
note: 'F0≈0.02 全靠 env/反射:大水面优先 Reflector 资产+本 height 作法线滚动;transmission 适合小水池/杯水,大面积透射排序易穿帮;波峰泡沫需另加 mask。',
},

leaf: {
zh: '叶片', keywords: ['叶片', '树叶', '叶子', '叶面', '绿叶', '树冠', '灌木', 'leaf', 'leaves', 'foliage', 'canopy', 'bush'],
color: 0x4a7a34, roughness:.55, metalness: 0, envMapIntensity:.5, normalScale:.6,
side: 'double', translucency: {amount:.5, color: 0x7fb84a, thickness:.03},
height: (u, v, s = 0) => { // 叶脉网隆起(中脉条纹+侧脉脊线)+叶面微皱
const midrib = Math.pow(.5 +.5 * Math.sin((4 * u + 1.2 * fn(u, v, 3, 2, s)) * Math.PI * 2), 6);
const veins = Math.pow(ridge(u, v, 14, s + 1), 5) *.5 + Math.pow(ridge(u, v, 36, s + 4), 6) *.25;
return clamp01(.28 + midrib *.4 + veins + (fn(u, v, 10, 3, s + 2) -.5) *.18);
},
tint: (u, v, s = 0) => { // 叶肉绿斑驳,叶脉黄绿,边缘/干斑转黄
const vein = clamp01(Math.pow(ridge(u, v, 14, s + 1), 5) + Math.pow(.5 +.5 * Math.sin((4 * u + 1.2 * fn(u, v, 3, 2, s)) * Math.PI * 2), 6) *.7);
const mottle = fn(u, v, 6, 3, s + 5), dry = sstep(.66,.85, fn(u, v, 4, 2, s + 9));
const base = mix3([.14,.32,.12], [.34,.55,.20], mottle);
return mix3(mix3(base, [.62,.72,.36], vein *.65), [.66,.58,.24], dry *.5).map(clamp01);
},
roughBase:.55, roughAmp:.18, roughMode: 'cavity-rough', special: 'subsurface',
physical: { clearcoat:.3, clearcoatRoughness:.5, sheen:.35, sheenColor: 0xa8c686, sheenRoughness:.7, transmission:.18, thickness:.03, ior: 1.4, attenuationColor: 0x5d8f3a, attenuationDistance:.12},
note: '这是叶面/树冠表面微纹理,单叶轮廓靠几何+alphaMap;背光透光=side double+transmission小量+绿 attenuation(薄叶透光偏黄绿)+sheen,全透射会变玻璃叶;蜡质层给 clearcoat 半光泽。大面积树冠 transmission 贵,opts 可降。',
},

sand: {
zh: '沙', keywords: ['沙', '沙滩', '沙漠', '沙丘', '沙地', '海滩', 'sand', 'beach', 'desert', 'dune'],
color: 0xd9bd8f, roughness:.93, metalness: 0, envMapIntensity:.4, normalScale:.7,
height: (u, v, s = 0) => { // 风成沙波纹(不对称脊,振幅斑块调制)+沙粒
const warp = fn(u, v, 3, 3, s) * 2.4;
const amp =.35 +.65 * fn(u, v, 2, 2, s + 7);
const ripple = Math.pow(.5 +.5 * Math.sin((u + 7 * v + warp) * Math.PI * 2), 1.7);
return clamp01((ripple * amp +.5 * (1 - amp)) *.72 + fn(u, v, 48, 2, s + 3) *.28);
},
tint: (u, v, s = 0) => { // 暖米色,波谷略暗,深色矿粒+云母闪点
const h = NATURE.sand.height(u, v, s);
const darkGrain = sstep(.82,.97, pn(u, v, 128, s + 4));
const mica = sstep(.96,.998, pn(u, v, 160, s + 8));
const base = mix3([.72,.58,.38], [.90,.79,.58], h);
return mix3(base, [.38,.30,.20], darkGrain *.6).map(c => clamp01(c + mica *.15));
},
roughBase:.93, roughAmp:.06, roughMode: 'cavity-rough',
note: '干沙默认;湿沙(近水线)把 roughBase 降到~.45 且改 cavity-smooth、tint 整体压暗 30%;沙丘大形靠几何,此贴图只管波纹与粒。',
},

mud: {
zh: '泥', keywords: ['泥', '泥土', '泥地', '泥浆', '沼泽', '湿地', '土壤', 'mud', 'soil', 'swamp', 'wetland', 'dirt'],
color: 0x4a3524, roughness:.38, metalness: 0, envMapIntensity:.7, normalScale:.8,
height: (u, v, s = 0) => { // 湿泥团块隆起 + 气泡/凹坑 + 细裂
const lumps = fn(u, v, 5, 4, s);
const pits = Math.max(0, fn(u, v, 28, 2, s + 6) -.66) * 1.6;
return clamp01(lumps *.85 +.12 - pits - crack(u, v, 9, s + 2, 14) *.14);
},
tint: (u, v, s = 0) => { // 湿处(低洼)深褐近黑,隆起处干土褐,偶有灰绿藻斑
const h = NATURE.mud.height(u, v, s);
const algae = sstep(.68,.86, fn(u, v, 5, 2, s + 11));
const base = mix3([.13,.09,.05], [.42,.31,.20], h);
return mix3(base, [.25,.34,.18], algae *.45).map(clamp01);
},
roughBase:.38, roughAmp:.28, roughMode: 'cavity-smooth',
physical: { clearcoat:.45, clearcoatRoughness:.25, ior: 1.4},
note: '湿泥默认:水膜 clearcoat+凹处积水更滑;干裂泥把 roughness/roughBase 升到~.95、去 clearcoat、放大 height 裂纹权重;泥色别太饱和。',
},

stone: {
zh: '石', keywords: ['石', '石头', '岩石', '岩壁', '石块', '山岩', '峭壁', '礁石', 'stone', 'rock', 'cliff', 'boulder', 'crag'],
color: 0x7a766c, roughness:.88, metalness: 0, envMapIntensity:.45, normalScale: 1.1,
height: (u, v, s = 0) => { // 层理台阶(方向读数)+棱脊岩面+节理裂纹下陷+细粒麻点
let a =.5, sum = 0, norm = 0;
for (let i = 0; i < 5; i++) { const r = ridge(u, v, 4 << i, s + i * 7); sum += a * r * r; norm += a; a *=.5;}
const st = strata(u, v, s);
const bench = (st.hard - .5) * .44 + st.ledge * (st.hard - .35) * .3; // 硬层出檐、软层内凹
const pits = Math.max(0, fn(u, v, 30, 2, s + 9) -.7) * 1.2;
return clamp01(.16 + Math.pow(sum / norm, 1.35) *.5 + bench
  + fn(u, v, 56, 2, s + 3) *.14 - joints(u, v, s) * .3 - pits * .7);
},
tint: (u, v, s = 0) => { // 逐层色偏(硬层冷灰/软层暖褐)+层界积尘暗线+裂纹积垢+低洼苔绿
const h = NATURE.stone.height(u, v, s);
const st = strata(u, v, s), jt = joints(u, v, s);
const mottle = fn(u, v, 7, 3, s + 5);
const moss = sstep(.6,.82, fn(u, v, 5, 3, s + 13)) * sstep(.55,.25, h);
const layerCol = mix3([.54,.42,.30], [.50,.56,.62], st.hard); // 软暖→硬冷
let base = mix3(layerCol, [.66,.63,.58], mottle *.35 + h *.3);
base = mix3(base, [.28,.24,.18], st.ledge * .55 + jt * .55); // 层界/裂纹暗线形色同源
return mix3(base, [.30,.40,.22], moss *.5).map(clamp01);
},
roughBase:.88, roughAmp:.12, roughMode: 'cavity-rough',
note: '层理沿 u 走向、v 为层叠方向(6层/tile≈0.5m/层,tileMeters 3m):岩壁 UV 的 v 须对齐世界竖直,否则层理斜躺;大形棱角靠几何/位移,此贴图管层理台阶/节理/棱脊;湿岩改 cavity-smooth 且 roughBase~.5;苔绿只在低洼,全绿即假。',
},

wood: {
zh: '木', keywords: ['木', '木头', '木材', '树干', '木板', '原木', '树桩', '木纹', 'wood', 'timber', 'trunk', 'plank', 'log', 'stump'],
color: 0x9a6b3f, roughness:.72, metalness: 0, envMapIntensity:.4, normalScale:.8,
height: (u, v, s = 0) => { // 年轮条纹(沿v,噪声弯折)+沿u长纤维细纹;晚材带略凸
const warp = fn(u, v, 3, 3, s) * 1.8;
const ring = Math.pow(.5 +.5 * Math.sin((7 * v + warp) * Math.PI * 2), 2.2);
const fiber = pn(u, v * 8, 16, s + 3); // u向低频/v向高频=长纤维(v向8倍子重复,细纹可接受)
return clamp01(ring *.55 + fiber *.3 + fn(u, v, 24, 2, s + 6) *.15);
},
tint: (u, v, s = 0) => { // 早材浅黄褐/晚材深褐条带与 height 同相,节疤深斑
const warp = fn(u, v, 3, 3, s) * 1.8;
const ring = Math.pow(.5 +.5 * Math.sin((7 * v + warp) * Math.PI * 2), 1.6);
const knot = sstep(.78,.95, fn(u, v, 4, 2, s + 15));
const base = mix3([.76,.58,.36], [.42,.26,.13], ring);
return mix3(base, [.24,.14,.07], knot *.7).map(clamp01);
},
roughBase:.72, roughAmp:.15, roughMode: 'cavity-rough',
note: '锯材/原木侧面默认(u=长轴);树皮另用 HEIGHT.bark,年轮横截面(树桩顶)需径向纹不在此;上漆木加 clearcoat.6 且 roughBase~.35。',
},
};
