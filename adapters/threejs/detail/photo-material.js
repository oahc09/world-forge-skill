// detail/photo-material @approx
// 照片材质入场管线:真贴图/HDRI 不是下载即用。选材审计(尺度/平铺/去光照/
// 通道色彩空间/法线约定)、三平面投影、细节法线分层、粗糙耦合、HDRI 展现
// 审计、逐题材瓣选处方。包内 0 图:只登记 CC0 源与判据,资产包外按需取。
// 规格 spec/photo-material-mechanisms.md,台账 §171b,经验 R101B。
const clamp01 = x => Math.min(1, Math.max(0, x));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// 1. CC0 源审计:许可逐源核、计数带日期、资产不进包。计数会过期,
//    无 checkedDate 的计数不许引用;inPackage=true 直接 FAIL(包内 0 图)。
export function cc0SourceAudit({ source, license, assetCount, checkedDate, inPackage = false } = {}) {
  const issues = [];
  if (!source) issues.push('source unnamed: cannot re-verify');
  if (license !== 'CC0') issues.push('license!=CC0: per-asset check required, not blanket pass');
  if (!(assetCount > 0)) issues.push('assetCount unknown: do not quote a count');
  if (!checkedDate) issues.push('count without checkedDate: stale counts must not be cited');
  if (inPackage) issues.push('asset in package: violates zero-image rule, keep outside');
  return { pass: issues.length === 0, issues };
}

// 2. 真贴图选材审计。tileMeters=一张图覆盖的真实米数(物理尺度),
//    featureMeters=主体上该特征的真实尺寸;两者差 >4 倍读作尺度错。
//    albedo 烘了光影/阴影/AO 换光照必穿帮;diffuse 必须 sRGB、数据图必须
//    线性;法线约定与引擎不一致且未翻 Y 时凹凸反转。
export function textureIntakeAudit({
  tileMeters, featureMeters, seamless = true, albedoBakedLight = false,
  aoInAlbedo = false, diffuseSpace = 'srgb', dataSpace = 'linear',
  normalConvention = 'opengl+y', engineConvention = 'opengl+y', flipYApplied = false,
} = {}) {
  const issues = [];
  if (!(tileMeters > 0) || !(featureMeters > 0)) throw new Error('textureIntakeAudit: bad scale');
  const scaleRatio = tileMeters / featureMeters;
  if (scaleRatio > 4 || scaleRatio < 0.25) issues.push('scale ratio ' + scaleRatio.toFixed(2) + ': texture feature size mismatches subject');
  if (!seamless) issues.push('not seamless: tiling seam will read as a grid');
  if (albedoBakedLight) issues.push('albedo has baked light/shadow: relighting breaks');
  if (aoInAlbedo) issues.push('AO baked into albedo: double-darkening with runtime AO');
  if (diffuseSpace !== 'srgb') issues.push('diffuse not sRGB: washed/dark by gamma error');
  if (dataSpace !== 'linear') issues.push('normal/rough/AO not linear: silent channel error');
  if (normalConvention !== engineConvention && !flipYApplied) issues.push('normal Y convention mismatch without flip: bumps invert');
  return { pass: issues.length === 0, scaleRatio, issues };
}

// 3. 纹素密度:texel 覆盖的屏幕像素。ratio<1 糊(贴图不够),>4 浪费带宽
//    且 mips 把细节平均掉;甜区 1-2。mipLevel 给采样 LOD 预算。
export function texelDensityAudit({ texturePx, tileMeters, screenPxPerMeter } = {}) {
  if (!(texturePx > 0) || !(tileMeters > 0) || !(screenPxPerMeter > 0)) throw new Error('texelDensityAudit: bad input');
  const texelsPerScreenPx = texturePx / (tileMeters * screenPxPerMeter);
  const issues = [];
  if (texelsPerScreenPx < 1) issues.push('texel density <1: blurry at hero distance, raise resolution or shrink tile');
  if (texelsPerScreenPx > 4) issues.push('texel density >4: wasted bandwidth, mips average the detail away');
  return { pass: issues.length === 0, texelsPerScreenPx, mipLevel: Math.max(0, Math.log2(texelsPerScreenPx)), issues };
}

// 4. 平铺重复审计:repeat 高又无宏观变化层(第二尺度混合/顶点色调制/
//    随机旋转)时,人眼先认出周期再认出材质。repeat<=2 豁免。
export function tilingRepetitionAudit({ repeat, macroVariation = false, stochasticRotation = false } = {}) {
  if (!(repeat > 0)) throw new Error('tilingRepetitionAudit: bad repeat');
  const issues = [];
  if (repeat > 2 && !macroVariation && !stochasticRotation) issues.push('repeat>2 without macro variation: period reads before material');
  if (repeat > 6 && !stochasticRotation) issues.push('repeat>6: needs stochastic rotation/offset even with macro layer');
  return { pass: issues.length === 0, issues };
}

// 5. 三平面权重:w=|N|^k 归一。k 太小三面糊成一团,k 太大接缝硬。
//    物体空间投影防游泳;权重和恒=1 是不变量。
export function triplanarWeights(n, sharpness = 4) {
  const a = n.map(x => Math.pow(Math.abs(x), sharpness));
  const s = a[0] + a[1] + a[2];
  if (!(s > 0)) throw new Error('triplanarWeights: zero normal');
  return a.map(x => x / s);
}
export function triplanarBlend(values, weights) {
  return values.reduce((acc, v, i) => acc + v * weights[i], 0);
}

// 6. 细节法线分层:大形法线 + 微观细节法线。细节尺度须比大形小一个量级
//    以上,否则两层抢同一频段读作噪声;强度按尺度比衰减,平坦细节返回
//    大形法线(不变量)。用切线空间小角度叠加近似(approx)。
export function blendDetailNormal(base, detail, strength = 1) {
  const s = clamp01(strength);
  const v = [base[0] + detail[0] * s, base[1] + detail[1] * s, base[2]];
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return v.map(x => x / len);
}
export function detailNormalLayerAudit({ baseFeatureMeters, detailFeatureMeters, detailStrength = 1 } = {}) {
  if (!(baseFeatureMeters > 0) || !(detailFeatureMeters > 0)) throw new Error('detailNormalLayerAudit: bad scale');
  const ratio = baseFeatureMeters / detailFeatureMeters;
  const issues = [];
  if (ratio < 4) issues.push('detail scale too close to base: layers fight in same band');
  if (detailStrength > 1) issues.push('detailStrength>1: micro bumps overpower form');
  return { pass: issues.length === 0, ratio, suggestedStrength: clamp(0.35 + 0.1 * Math.log2(ratio), 0.35, 0.9), issues };
}

// 7. 粗糙耦合:粗糙不是独立噪声图。凹处积灰升粗糙、凸边磨损降粗糙、
//    湿润整体下压。符号反了(凹处更亮)读作塑料/油腻。
export function coupledRoughness({ base = 0.6, cavity = 0, wear = 0, wetness = 0 } = {}) {
  return clamp(base + 0.25 * clamp01(cavity) - 0.3 * clamp01(wear) - 0.35 * clamp01(wetness), 0.05, 1);
}
export function roughnessCouplingAudit({ cavityRough, flatRough, wornRough } = {}) {
  const issues = [];
  if (!(cavityRough > flatRough)) issues.push('cavity not rougher than flat: dirt logic inverted');
  if (!(wornRough < flatRough)) issues.push('worn edge not smoother than flat: polish logic inverted');
  return { pass: issues.length === 0, issues };
}

// 8. HDRI 展现审计:在 pbr-showcase env 健康带(DR>=15、亮区份额 2-10%)
//    之上加三条:亮区角尺寸(DR 大但亮区太小=只有针尖,粗金属读不出)、
//    预滤波守恒(模糊后球面平均漂移<=5%)、evsCap 声明(未声明的截断
//    HDRI 高光能量被砍,金属发闷查这里)。
export function hdriShowcaseAudit({ dynamicRange, highlightShare, brightAngularDeg, prefilterMeanDrift = 0, evsCapDeclared = true } = {}) {
  const issues = [];
  if (!(dynamicRange > 0) || !(highlightShare >= 0)) throw new Error('hdriShowcaseAudit: bad input');
  if (dynamicRange < 15) issues.push('dynamic-range<15: no readable highlight shape');
  if (dynamicRange > 60 && highlightShare < 0.06) issues.push('DR huge but highlight share small: near-black floods, expose for subject');
  if (highlightShare < 0.02) issues.push('highlight-share<2%: strips too weak');
  if (highlightShare > 0.10) issues.push('highlight-share>10%: highlight floods, contrast collapses');
  if (brightAngularDeg !== undefined && brightAngularDeg < 8) issues.push('bright region angular size <8deg: rough metal cannot read it');
  if (Math.abs(prefilterMeanDrift) > 0.05) issues.push('prefilter not energy-conserving: blur leaks/gains energy');
  if (!evsCapDeclared) issues.push('evsCap undeclared: clipped HDRI silently caps highlight energy');
  return { pass: issues.length === 0, issues };
}

// 9. 逐题材路由:哪类换真贴图、哪类程序化够、哪类靠瓣不靠图。
//    果冻/绒毛/金属的差距不在贴图分辨率,在瓣选与光向——换图救不了。
const ROUTES = {
  rustedMetal: { route: 'photo', maps: ['diffuse', 'normal', 'rough', 'metal'], lobes: ['ggx', 'dual-lobe-patina'], note: '锈蚀是照片级微观结构,程序噪声读作豹纹;metal 图须与锈区互斥(锈不导电)' },
  limestone: { route: 'photo', maps: ['diffuse', 'normal', 'rough'], lobes: ['ggx'], note: '层理+溶蚀坑靠真法线;大形层理带用程序条带调制真贴图' },
  sand: { route: 'photo', maps: ['diffuse', 'normal', 'rough'], lobes: ['ggx', 'glint'], note: '沙粒 glint 靠法线高频+足迹加宽,albedo 平涂即可' },
  asphalt: { route: 'photo', maps: ['diffuse', 'normal', 'rough'], lobes: ['ggx'], note: '湿路面降粗糙耦合+env 条纹,干图湿用要改 rough 不是改 albedo' },
  roofTile: { route: 'hybrid', maps: ['diffuse', 'normal', 'rough'], lobes: ['ggx'], note: '瓦垄几何/法线程序化保形,釉面微观换真贴图' },
  wheatField: { route: 'procedural', maps: [], lobes: ['sheen', 'transmission'], note: '麦田是密度与透光问题,地面贴图只垫底,主体靠实例+背光透射' },
  jelly: { route: 'procedural', maps: [], lobes: ['transmission', 'volume-absorption', 'clearcoat'], note: '果冻差距在折射/厚度/吸收,不在贴图;真贴图只会把表面弄脏' },
  plush: { route: 'hybrid', maps: ['diffuse', 'normal'], lobes: ['sheen'], note: '绒毛靠 sheen 瓣+边缘毛壳,真织物图只作微观底纹且须降对比' },
  machinedMetal: { route: 'procedural', maps: [], lobes: ['ggx', 'anisotropy', 'dual-lobe'], note: '机加工金属靠各向异性方向场+env 条纹,照片图的方向与形体对不上' },
  paintedMetal: { route: 'hybrid', maps: ['rough', 'normal'], lobes: ['clearcoat', 'ggx'], note: '漆面色程序化保色,掉漆/划痕用真 rough+normal 掩码' },
  comicStyle: { route: 'procedural', maps: [], lobes: ['ggx'], note: '漫画描边/网点是风格层,照片贴图直接破坏风格' },
};
export function materialRoute(kind) {
  const r = ROUTES[kind];
  if (!r) throw new Error('materialRoute: unknown kind ' + kind);
  return { kind, ...r };
}

// 10. 新10例照片材质处方(2026-12-27 polish20 后,供复跑逐例执行)。
//     verdict: photo=换真贴图为主 / hybrid=真图垫微观+程序保形保色 /
//     procedural=程序化够,换图无益或有害。expect 只写方向不写分数。
export const NEW10_PRESCRIPTIONS = [
  { case: 'vib3-dust-arena 废土战车', verdict: 'photo', kinds: ['rustedMetal', 'asphalt'], action: '车体锈蚀金属真图(rust 类,metal 与锈区互斥)+地面沥青/尘土真图三平面;棋盘起跑线保持程序化保锐', expect: '锈蚀微观与地面颗粒是当前最大材质墙,预期收益最高' },
  { case: 'vib3-combat-bikes 霓虹摩托', verdict: 'procedural', kinds: ['comicStyle', 'paintedMetal'], action: '不换照片图;湿路面只借 asphalt rough 掩码降粗糙,主体靠描边/网点风格层+漆面 clearcoat', expect: '换图破坏漫画风,收益在风格层不在材质' },
  { case: 'vib3coded-tropical-cove 石灰岩湾', verdict: 'photo', kinds: ['limestone', 'sand'], action: '崖面石灰岩真图(层理带程序调制)+沙滩真图;水面保持程序化,奶青问题查水床色不查贴图', expect: '崖面层理与沙粒是材质墙,水是光色墙分开治' },
  { case: 'diego-kansas-tornado 龙卷风', verdict: 'procedural', kinds: ['wheatField'], action: '不换主体图;麦田实例密度+背光透射,土路垫一张 dirt 真图即可', expect: '墙在体积云与密度,贴图只垫底' },
  { case: 'fini-kunlun-palace 昆仑天宫', verdict: 'hybrid', kinds: ['roofTile', 'limestone'], action: '瓦面真图垫釉面微观(瓦垄几何程序保形)+岛体岩面真图三平面;云海程序化', expect: '建筑密度是形体墙,材质只补瓦/岩微观' },
  { case: 'vib3coded-castle-jelly 果冻城堡', verdict: 'procedural', kinds: ['jelly'], action: '不换图;transmission+厚度梯度+体积吸收+clearcoat 针尖,岩层内芯可垫岩面真图', expect: '墙在真折射晃动,贴图无益' },
  { case: 'fini-puffer-jelly 果冻河豚', verdict: 'procedural', kinds: ['jelly'], action: '不换图;背部透亮靠厚度图(程序生成)+吸收系数,刺用 clearcoat+透射', expect: '墙在内透光与焦散,贴图无益' },
  { case: 'shmopix-plush-octopus 毛绒章鱼', verdict: 'hybrid', kinds: ['plush'], action: 'sheen 瓣为主+边缘毛壳;真织物图只作降对比微观底纹,吸盘程序化保语义', expect: '墙在绒毛瓣与形体,真图只垫底纹' },
  { case: 'fini-methalox-rocket 火箭发动机', verdict: 'hybrid', kinds: ['machinedMetal', 'paintedMetal'], action: '机加工面程序化各向异性+env 条纹 HDRI;管路/泵体掉漆划痕借真 rough 掩码', expect: '墙在机械密度与形体,材质补划痕与 env 形状' },
  { case: 'teshnizi-mechanical-iris 机械光圈', verdict: 'procedural', kinds: ['machinedMetal'], action: '不换图;叶片拉丝各向异性方向场+条纹 env,暗平问题查 env 高光份额与光向', expect: '墙在动画与孔口,材质靠瓣与 env 不靠图' },
];
export function prescriptionAudit(list = NEW10_PRESCRIPTIONS) {
  const issues = [];
  if (list.length !== 10) issues.push('prescriptions must cover exactly 10 cases, got ' + list.length);
  for (const p of list) {
    if (!['photo', 'hybrid', 'procedural'].includes(p.verdict)) issues.push(p.case + ': bad verdict');
    if (!p.kinds?.length) issues.push(p.case + ': no material kinds');
    for (const k of p.kinds || []) if (!ROUTES[k]) issues.push(p.case + ': unknown kind ' + k);
    if (!p.action || !p.expect) issues.push(p.case + ': missing action/expect');
  }
  return { pass: issues.length === 0, photo: list.filter(p => p.verdict === 'photo').length, hybrid: list.filter(p => p.verdict === 'hybrid').length, procedural: list.filter(p => p.verdict === 'procedural').length, issues };
}
