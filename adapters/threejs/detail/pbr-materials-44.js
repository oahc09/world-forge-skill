// detail/pbr-materials-44 @approx
// 44 类 PBR 材质逐类审计纯核:参数表转录自 materials/material-router CATALOG
// (nature/built/organic/extended 四组源文件,2026-12-26 脚本导出+单测逐项对账,
// 不许手改数;源变了先重导出再改判定)。审计口径:spec/pbr-materials-44-mechanisms.md,
// 展现纪律 spec/pbr-showcase-mechanisms.md(§158),口径债 spec/filament-openpbr-
// mastery-mechanisms.md §4(§155)。F0 语义按 three r186 源码核实:
// specularColor(F0)=((ior-1)/(ior+1))^2 * specularColor * specularIntensity,
// 即 specularIntensity 是乘在 ior-F0 上的倍率,不是独立的 0.04*spec(仅 ior=1.5
// 默认时两者相等);reflectance 不进 three,存 physicalExtras 供宿主,f0=0.16r^2。
// 判定:pass=甜区内可直接用,warn=可用但有口径债/展现条件,fail=参数自相矛盾。

export const MATERIALS44 = [
  {"name":"sky","zh":"天空","group":"nature","color":"#7fb2dd","roughness":1,"metalness":0,"env":0,"normalScale":0,"roughBase":1,"roughAmp":0,"roughMode":"cavity-rough","physical":{},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[120,60]},
  {"name":"grass","zh":"草地","group":"nature","color":"#547038","roughness":0.95,"metalness":0,"env":0.35,"normalScale":0.9,"roughBase":0.95,"roughAmp":0.08,"roughMode":"cavity-rough","physical":{"sheen":0.4,"sheenRoughness":0.75,"sheenColor":"#aec97e"},"masks":[],"maskMean":{},"side":"double","translucency":0.35,"tileMeters":[2,2]},
  {"name":"ice","zh":"冰","group":"nature","color":"#8fc3d8","roughness":0.32,"metalness":0,"env":1,"normalScale":0.55,"roughBase":0.32,"roughAmp":0.3,"roughMode":"cavity-rough","physical":{"transmission":0.45,"thickness":1.2,"ior":1.31,"specularIntensity":1,"attenuationColor":"#9fd4e8","attenuationDistance":1.8},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[6,6]},
  {"name":"snow","zh":"雪","group":"nature","color":"#f0f5fa","roughness":0.85,"metalness":0,"env":0.55,"normalScale":0.35,"roughBase":0.85,"roughAmp":0.1,"roughMode":"cavity-rough","physical":{"sheen":0.4,"sheenRoughness":0.6,"ior":1.31,"sheenColor":"#dcecf8"},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[4,4]},
  {"name":"water","zh":"水","group":"nature","color":"#14505e","roughness":0.08,"metalness":0,"env":1.25,"normalScale":0.8,"roughBase":0.08,"roughAmp":0.07,"roughMode":"cavity-smooth","physical":{"transmission":0.85,"thickness":0.6,"ior":1.33,"specularIntensity":1,"attenuationColor":"#2e7d8c","attenuationDistance":2.5},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[8,8]},
  {"name":"leaf","zh":"叶片","group":"nature","color":"#4a7a34","roughness":0.55,"metalness":0,"env":0.5,"normalScale":0.6,"roughBase":0.55,"roughAmp":0.18,"roughMode":"cavity-rough","physical":{"clearcoat":0.3,"clearcoatRoughness":0.5,"sheen":0.35,"sheenRoughness":0.7,"transmission":0.18,"thickness":0.03,"ior":1.4,"sheenColor":"#a8c686","attenuationColor":"#5d8f3a","attenuationDistance":0.12},"masks":[],"maskMean":{},"side":"double","translucency":0.5,"tileMeters":[0.5,0.5]},
  {"name":"sand","zh":"沙","group":"nature","color":"#d9bd8f","roughness":0.93,"metalness":0,"env":0.4,"normalScale":0.7,"roughBase":0.93,"roughAmp":0.06,"roughMode":"cavity-rough","physical":{},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[3,3]},
  {"name":"mud","zh":"泥","group":"nature","color":"#4a3524","roughness":0.38,"metalness":0,"env":0.7,"normalScale":0.8,"roughBase":0.38,"roughAmp":0.28,"roughMode":"cavity-smooth","physical":{"clearcoat":0.45,"clearcoatRoughness":0.25,"ior":1.4},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[2.5,2.5]},
  {"name":"stone","zh":"石","group":"nature","color":"#7a766c","roughness":0.88,"metalness":0,"env":0.45,"normalScale":1.1,"roughBase":0.88,"roughAmp":0.12,"roughMode":"cavity-rough","physical":{},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[3,3]},
  {"name":"wood","zh":"木","group":"nature","color":"#9a6b3f","roughness":0.72,"metalness":0,"env":0.4,"normalScale":0.8,"roughBase":0.72,"roughAmp":0.15,"roughMode":"cavity-rough","physical":{},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[1.2,2.4]},
  {"name":"wall","zh":"墙面灰泥","group":"built","color":"#e8e2d4","roughness":0.92,"metalness":0,"env":0.5,"normalScale":0.8,"roughBase":0.92,"roughAmp":0.16,"roughMode":"cavity-rough","physical":{},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[2,2]},
  {"name":"brick","zh":"砖墙","group":"built","color":"#9a5540","roughness":0.9,"metalness":0,"env":0.5,"normalScale":1.2,"roughBase":0.9,"roughAmp":0.14,"roughMode":"cavity-rough","physical":{},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[1.2,1.2]},
  {"name":"tile","zh":"瓦/瓷砖","group":"built","color":"#9a5a44","roughness":0.68,"metalness":0,"env":0.7,"normalScale":1.5,"roughBase":0.68,"roughAmp":0.14,"roughMode":"cavity-rough","physical":{},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[1.5,1.5]},
  {"name":"concrete","zh":"混凝土","group":"built","color":"#9b9b97","roughness":0.94,"metalness":0,"env":0.45,"normalScale":1,"roughBase":0.94,"roughAmp":0.14,"roughMode":"cavity-rough","physical":{},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[2.5,2.5]},
  {"name":"asphalt","zh":"沥青路面","group":"built","color":"#2e2e30","roughness":0.96,"metalness":0,"env":0.35,"normalScale":1.2,"roughBase":0.96,"roughAmp":0.1,"roughMode":"cavity-rough","physical":{},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[4,4]},
  {"name":"marble","zh":"大理石","group":"built","color":"#dedbd6","roughness":0.24,"metalness":0,"env":1,"normalScale":0.3,"roughBase":0.24,"roughAmp":0.08,"roughMode":"cavity-rough","physical":{"clearcoat":0.35,"clearcoatRoughness":0.18},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[2,2]},
  {"name":"metal","zh":"金属","group":"built","color":"#b8bcc2","roughness":0.32,"metalness":1,"env":1.25,"normalScale":0.25,"roughBase":0.32,"roughAmp":0.1,"roughMode":"cavity-rough","physical":{"anisotropy":0.85},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.6,0.6]},
  {"name":"rust","zh":"锈蚀金属","group":"built","color":"#7a4a30","roughness":0.88,"metalness":0.15,"env":0.6,"normalScale":1.4,"roughBase":0.88,"roughAmp":0.18,"roughMode":"cavity-rough","physical":{},"masks":["metalness"],"maskMean":{"metalness":0.502},"side":"front","translucency":0,"tileMeters":[1,1]},
  {"name":"glass","zh":"玻璃","group":"built","color":"#f2f7f7","roughness":0.05,"metalness":0,"env":1.6,"normalScale":0.1,"roughBase":0.05,"roughAmp":0.03,"roughMode":"cavity-smooth","physical":{"clearcoat":1,"clearcoatRoughness":0.05,"transmission":1,"thickness":0.4,"ior":1.5,"specularIntensity":1,"attenuationColor":"#cfe8e4","attenuationDistance":2.5},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[1,1]},
  {"name":"plastic","zh":"塑料","group":"built","color":"#d4d9de","roughness":0.38,"metalness":0,"env":0.8,"normalScale":0.3,"roughBase":0.38,"roughAmp":0.08,"roughMode":"cavity-rough","physical":{"clearcoat":0.25,"clearcoatRoughness":0.4},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.4,0.4]},
  {"name":"rubber","zh":"橡胶","group":"built","color":"#1c1c1e","roughness":0.95,"metalness":0,"env":0.4,"normalScale":0.8,"roughBase":0.95,"roughAmp":0.06,"roughMode":"cavity-rough","physical":{},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.5,0.5]},
  {"name":"ceramic","zh":"陶瓷","group":"built","color":"#f4f1ec","roughness":0.18,"metalness":0,"env":1.1,"normalScale":0.25,"roughBase":0.18,"roughAmp":0.06,"roughMode":"cavity-smooth","physical":{"clearcoat":1,"clearcoatRoughness":0.08,"ior":1.5},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.6,0.6]},
  {"name":"fabric","zh":"织物","group":"organic","color":"#9a8f82","roughness":0.92,"metalness":0,"env":0.35,"normalScale":0.6,"roughBase":0.92,"roughAmp":0.12,"roughMode":"cavity-rough","physical":{"sheen":0.55,"sheenRoughness":0.72,"sheenColor":"#fff2e0"},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.3,0.3]},
  {"name":"skin","zh":"皮肤","group":"organic","color":"#c68863","roughness":0.55,"metalness":0,"env":0.5,"normalScale":0.35,"roughBase":0.55,"roughAmp":0.18,"roughMode":"cavity-smooth","physical":{"sheen":0.25,"sheenRoughness":0.6,"thickness":0.6,"ior":1.4,"specularIntensity":0.6,"sheenColor":"#ffd9c0","attenuationColor":"#d96a4a","attenuationDistance":0.8},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.25,0.25]},
  {"name":"hair","zh":"毛发","group":"organic","color":"#2b1d16","roughness":0.42,"metalness":0,"env":0.7,"normalScale":0.8,"roughBase":0.42,"roughAmp":0.2,"roughMode":"cavity-rough","physical":{"sheen":0.8,"sheenRoughness":0.35,"anisotropy":0.7,"sheenColor":"#c9a17a"},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.2,0.3]},
  {"name":"fur","zh":"兽毛","group":"organic","color":"#7a5a3d","roughness":0.85,"metalness":0,"env":0.4,"normalScale":1,"roughBase":0.85,"roughAmp":0.15,"roughMode":"cavity-rough","physical":{"sheen":1,"sheenRoughness":0.6,"sheenColor":"#e8d0a8"},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.3,0.3]},
  {"name":"leather","zh":"皮革","group":"organic","color":"#6e4526","roughness":0.62,"metalness":0,"env":0.6,"normalScale":0.9,"roughBase":0.62,"roughAmp":0.22,"roughMode":"cavity-rough","physical":{"clearcoat":0.25,"clearcoatRoughness":0.5,"sheen":0.15,"sheenRoughness":0.7,"sheenColor":"#d9b48c"},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.5,0.5]},
  {"name":"paper","zh":"纸","group":"organic","color":"#f2ead8","roughness":0.95,"metalness":0,"env":0.3,"normalScale":0.4,"roughBase":0.95,"roughAmp":0.08,"roughMode":"cavity-rough","physical":{"sheen":0.15,"sheenRoughness":0.8,"sheenColor":"#ffffff"},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.3,0.4]},
  {"name":"feather","zh":"羽毛","group":"organic","color":"#d8d3c8","roughness":0.6,"metalness":0,"env":0.6,"normalScale":0.7,"roughBase":0.6,"roughAmp":0.18,"roughMode":"cavity-rough","physical":{"sheen":0.7,"sheenRoughness":0.45,"iridescence":0.3,"iridescenceIOR":1.3,"sheenColor":"#dfe8ff","iridescenceThicknessRange":[100,350]},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.15,0.3]},
  {"name":"bone","zh":"骨/角","group":"organic","color":"#e6dcc4","roughness":0.5,"metalness":0,"env":0.5,"normalScale":0.5,"roughBase":0.5,"roughAmp":0.2,"roughMode":"cavity-rough","physical":{"clearcoat":0.15,"clearcoatRoughness":0.6,"sheen":0.1,"sheenRoughness":0.7,"sheenColor":"#fff6e0"},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.3,0.3]},
  {"name":"shell","zh":"贝壳珍珠母","group":"organic","color":"#f0e6da","roughness":0.28,"metalness":0,"env":1.1,"normalScale":0.45,"roughBase":0.28,"roughAmp":0.14,"roughMode":"cavity-smooth","physical":{"clearcoat":0.6,"clearcoatRoughness":0.25,"iridescence":0.9,"iridescenceIOR":1.35,"ior":1.5,"specularIntensity":1,"iridescenceThicknessRange":[120,480]},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.2,0.2]},
  {"name":"wax","zh":"蜡/玉石半透","group":"organic","color":"#e8d9b0","roughness":0.38,"metalness":0,"env":0.7,"normalScale":0.25,"roughBase":0.38,"roughAmp":0.12,"roughMode":"cavity-smooth","physical":{"clearcoat":0.3,"clearcoatRoughness":0.4,"sheen":0.3,"sheenRoughness":0.6,"thickness":1.2,"ior":1.45,"sheenColor":"#ffe8c0","attenuationColor":"#e8a860","attenuationDistance":1.5},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.3,0.3]},
  {"name":"gem","zh":"宝石","group":"extended","color":"#bfd9e8","roughness":0.089,"metalness":0,"env":1.6,"normalScale":0.35,"roughBase":0.089,"roughAmp":0.04,"roughMode":"cavity-smooth","physical":{"transmission":1,"thickness":0.02,"ior":2.42,"specularIntensity":1,"reflectance":0.95,"dispersion":5,"attenuationColor":"#9fd0e8","specularColor":"#ffffff","attenuationDistance":0.08},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.05,0.05]},
  {"name":"carbonFiber","zh":"碳纤维","group":"extended","color":"#17181a","roughness":0.38,"metalness":0,"env":1.1,"normalScale":0.7,"roughBase":0.38,"roughAmp":0.14,"roughMode":"cavity-rough","physical":{"clearcoat":1,"clearcoatRoughness":0.12,"anisotropy":0.8,"specularIntensity":1,"reflectance":0.5},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.12,0.12]},
  {"name":"carPaint","zh":"车漆","group":"extended","color":"#8a1420","roughness":0.24,"metalness":0.55,"env":1.3,"normalScale":0.06,"roughBase":0.24,"roughAmp":0.06,"roughMode":"cavity-smooth","physical":{"clearcoat":1,"clearcoatRoughness":0.05,"specularIntensity":1,"reflectance":0.5,"specularColor":"#ffffff"},"masks":["metalness","clearcoatRoughness"],"maskMean":{"metalness":0.259,"clearcoatRoughness":0.81},"side":"front","translucency":0,"tileMeters":[0.5,0.5]},
  {"name":"eye","zh":"眼睛","group":"extended","color":"#f0ede8","roughness":0.12,"metalness":0,"env":0.9,"normalScale":0.2,"roughBase":0.12,"roughAmp":0.05,"roughMode":"cavity-smooth","physical":{"clearcoat":1,"clearcoatRoughness":0.05,"transmission":0.18,"thickness":0.01,"ior":1.38,"specularIntensity":0.6,"reflectance":0.39,"attenuationColor":"#e8d8c8","specularColor":"#ffffff","attenuationDistance":0.05},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.03,0.03]},
  {"name":"teeth","zh":"牙齿","group":"extended","color":"#f2ead6","roughness":0.28,"metalness":0,"env":0.8,"normalScale":0.3,"roughBase":0.28,"roughAmp":0.1,"roughMode":"cavity-smooth","physical":{"clearcoat":0.6,"clearcoatRoughness":0.18,"transmission":0.12,"thickness":0.008,"ior":1.6,"specularIntensity":1.4,"reflectance":0.6,"attenuationColor":"#e8c898","specularColor":"#ffffff","subsurfaceColor":"#f5e3c0","attenuationDistance":0.03},"masks":["transmission"],"maskMean":{"transmission":0.583},"side":"front","translucency":0,"tileMeters":[0.04,0.04]},
  {"name":"nail","zh":"指甲","group":"extended","color":"#e8b8ae","roughness":0.22,"metalness":0,"env":0.8,"normalScale":0.3,"roughBase":0.22,"roughAmp":0.08,"roughMode":"cavity-smooth","physical":{"clearcoat":0.8,"clearcoatRoughness":0.12,"transmission":0.18,"thickness":0.0015,"ior":1.45,"specularIntensity":0.8,"reflectance":0.45,"attenuationColor":"#e89a8a","subsurfaceColor":"#f0b8a8","attenuationDistance":0.01},"masks":["transmission"],"maskMean":{"transmission":0.4},"side":"front","translucency":0,"tileMeters":[0.02,0.02]},
  {"name":"fruitSkin","zh":"果皮","group":"extended","color":"#b8321e","roughness":0.42,"metalness":0,"env":0.7,"normalScale":0.55,"roughBase":0.42,"roughAmp":0.16,"roughMode":"cavity-smooth","physical":{"clearcoat":0.7,"clearcoatRoughness":0.25,"sheen":0.2,"sheenRoughness":0.6,"specularIntensity":1,"reflectance":0.5,"diffuseTransmission":0.35,"sheenColor":"#ffe0c0","subsurfaceColor":"#e86a3a","diffuseTransmissionColor":"#d94f30"},"masks":["clearcoat"],"maskMean":{"clearcoat":0.719},"side":"front","translucency":0.25,"tileMeters":[0.12,0.12]},
  {"name":"oilFilm","zh":"油膜","group":"extended","color":"#14161c","roughness":0.089,"metalness":0,"env":1.4,"normalScale":0.15,"roughBase":0.089,"roughAmp":0.03,"roughMode":"cavity-smooth","physical":{"iridescence":1,"iridescenceIOR":1.3,"ior":1.45,"specularIntensity":1,"reflectance":0.5,"opacity":0.55,"specularColor":"#ffffff","iridescenceThicknessRange":[100,800],"transparent":true},"masks":["iridescence"],"maskMean":{"iridescence":0.474},"side":"front","translucency":0,"tileMeters":[0.4,0.4]},
  {"name":"soapBubble","zh":"肥皂泡","group":"extended","color":"#eef4f8","roughness":0.089,"metalness":0,"env":1.5,"normalScale":0.1,"roughBase":0.089,"roughAmp":0.02,"roughMode":"cavity-smooth","physical":{"iridescence":1,"iridescenceIOR":1.33,"transmission":0,"thickness":0.001,"ior":1.33,"specularIntensity":1,"reflectance":0.4,"opacity":0.28,"specularColor":"#ffffff","iridescenceThicknessRange":[100,600],"transparent":true,"depthWrite":false},"masks":["iridescence"],"maskMean":{"iridescence":0.484},"side":"double","translucency":0,"tileMeters":[0.15,0.15]},
  {"name":"silk","zh":"丝绸","group":"extended","color":"#d8c8e8","roughness":0.38,"metalness":0,"env":0.6,"normalScale":0.14,"roughBase":0.38,"roughAmp":0.08,"roughMode":"cavity-rough","physical":{"sheen":1,"sheenRoughness":0.35,"anisotropy":0.6,"specularIntensity":0.81,"reflectance":0.45,"sheenColor":"#fff4e0"},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.3,0.3]},
  {"name":"velvet","zh":"天鹅绒","group":"extended","color":"#6e1423","roughness":0.85,"metalness":0,"env":0.3,"normalScale":0.5,"roughBase":0.85,"roughAmp":0.1,"roughMode":"cavity-rough","physical":{"sheen":1,"sheenRoughness":0.55,"specularIntensity":0.49,"reflectance":0.35,"sheenColor":"#d98a9a"},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.3,0.3]},
  {"name":"denim","zh":"牛仔","group":"extended","color":"#2e4a72","roughness":0.88,"metalness":0,"env":0.35,"normalScale":0.65,"roughBase":0.88,"roughAmp":0.1,"roughMode":"cavity-rough","physical":{"sheen":0.4,"sheenRoughness":0.7,"specularIntensity":0.64,"reflectance":0.4,"sheenColor":"#bfd0e8"},"masks":[],"maskMean":{},"side":"front","translucency":0,"tileMeters":[0.25,0.25]},
];

const byName = Object.fromEntries(MATERIALS44.map(m => [m.name, m]));
export const GROUPS = ['nature', 'built', 'organic', 'extended'];

const srgbToLinear = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export function albedoLuminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255].map(srgbToLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const f0FromIor = ior => Math.pow((ior - 1) / (ior + 1), 2);
export const f0FromReflectance = r => 0.16 * r * r;
// three 实际生效 F0:ior 缺省 1.5,specularIntensity 缺省 1(乘性)
export function effectiveF0(m) {
  const p = m.physical;
  return f0FromIor(p.ior ?? 1.5) * (p.specularIntensity ?? 1);
}

// 逐类人工判定层:机械规则抓不到的瓣缺失/误开/展现条件/修复值。
// sev: 1=warn 2=fail;showcase=[env 形状, 光向, 占幅建议];fix=给协调者的修复值(未回写 catalog)。
export const CURATED = {
  sky: { showcase: ['自身即 env', '—', '全屏背景'], note: '非 PBR 声明类,不进材质账;glTF 走 unlit/环境图,不占材质位' },
  grass: { sev: 1, issues: ['sheen+translucency 双开背光份额未拆账'], showcase: ['大块天光+地面反弹', '侧逆光出透光', '地面大面,近景须几何草簇'], fix: { sheenRoughness: 0.6 } },
  ice: { sev: 1, issues: ['transmission 0.45 是薄冰档,默认值套整座冰山必假(备注已声明,靠使用者置 0)', 'roughAmp 0.3 使粗糙图跨 0.02-0.62,霜/镜面同图打架'], showcase: ['条纹/窗 env 出裂纹高光', '侧光+背光透边', '中景,大体积关 transmission'], fix: { transmission: '按厚度分档:薄冰 0.45/冰山 0' } },
  snow: { sev: 1, issues: ['靠 tint 蓝灰凹部拉均值才不爆曝', '粉体 EON sigma 未开,掠射不回升;闪点无 glint 瓣'], showcase: ['蓝天 env+暖阳', '低角度侧光出闪点', '大面,曝光按雪面定'], fix: { color: '#e8f0f8', eonSigma: '0.5-1(estimated)' } },
  water: { sev: 1, issues: ['transmission 0.85 大水面排序穿帮,默认应走反射资产'], showcase: ['天空梯度+太阳盘 env', '掠射角看反射', '大面用 Reflector,小水池才 transmission'], fix: { roughness: 0.089 } },
  leaf: { sev: 1, issues: ['transmission 0.18+translucency 0.5+router 注入 diffuseTransmission 0.5 三路透光未拆账'], showcase: ['天光 env', '背光命门(透光)', '叶簇占幅靠密度不靠单叶'], fix: { clearcoatRoughness: 0.25, transmission: 0 } },
  sand: { showcase: ['天光 env', '低侧光出波纹', '大面'], note: '粉体 EON 未开为已知缺口,干沙档其余在甜区' },
  mud: { sev: 1, issues: ['水膜 clearcoatRoughness 0.25 太糙,水膜应近镜面'], showcase: ['窗/条纹 env 反射水膜', '掠射看积水', '地面中景'], fix: { clearcoatRoughness: 0.08 } },
  stone: { showcase: ['天光+地面反弹', '侧光出层理', '大面'], note: 'normalScale 1.1 偏高但岩面可接受' },
  wood: { showcase: ['柔光窗 env', '侧光顺纹', '中景'], note: '上漆/清漆变体只有备注无 variant;各向异性未开,顺纹高光靠 tint' },
  wall: { showcase: ['漫射天光', '侧光出麻面', '大面背景'], note: 'env 0.5 是相对压暗,统一 env 后须靠 albedo 本身' },
  brick: { showcase: ['天光', '侧光出缝深', '大面'], note: 'normalScale 1.2 缝深靠法线,近景穿帮' },
  tile: { sev: 1, issues: ['normalScale 1.5 全表最高,无坡度标定,近景浮雕感', 'ceramicTile variant clearcoat 0.6/0.12 与 base 0.22 比值 1.83,釉面双层弱'], showcase: ['条纹 env(瓷砖档)', '掠射看釉光', '屋面大面/室内中景'], fix: { normalScale: 1.0, 'variant.ceramicTile.clearcoatRoughness': 0.06 } },
  concrete: { showcase: ['天光', '侧光', '大面'], note: '清水混凝土档只有备注' },
  asphalt: { showcase: ['天光', '掠射看骨料闪点', '大面'], note: '湿沥青档只有备注;albedo 0.027 在物理带内' },
  marble: { sev: 1, issues: ['clearcoat 0.35/0.18 与 base 0.24 比值 1.33,抛光双层读不出', 'SSS 半径未声明,背光台面死'], showcase: ['条纹 env 出抛光带', '掠射', '台面/柱中景'], fix: { clearcoatRoughness: 0.08 } },
  metal: { showcase: ['条纹/窗 env 必备,无形状 env 必灰塑料', '英雄面转到眼与窗角平分', '主体占幅'], note: 'rough 0.32 拉丝档在甜区下沿;chrome variant 0.06 无 env 死黑;铜/金 F82 边缘色未开(增强项非缺陷);八种 F0 色表齐' },
  rust: { sev: 1, issues: ['metalness 掩码均值 0.502:一半面积裸金属,对锈蚀件偏多', 'catalog 表格未标 masks,读表者以为 0.15 均匀中间值(§155 债一半是文档债)'], showcase: ['窗 env,裸金属斑出高光、锈斑不出', '侧光', '中景'], fix: { 'mask.metalnessMean': '0.25-0.35(阈值上移)', catalog: 'physical 列补 masks:metalness' } },
  glass: { sev: 1, issues: ['clearcoat 1/0.05 与 base 0.05 同糙:第二份高光,transmission 已给界面反射,清漆冗余', 'roughness 0.05 低于下限 0.089', 'env 1.6 全表最高,统一光照下抢高光预算'], showcase: ['条纹 env 出倒影形状', '背光看透射+侧光看反射', '主体或窗面'], fix: { clearcoat: 0, roughness: 0.089, envTrim: 1.25 } },
  plastic: { sev: 1, issues: ['clearcoatRoughness 0.4 比 base 0.38 还糙,清漆读作第二份塑料高光'], showcase: ['柔光条 env', '正面侧光', '主体'], fix: { clearcoatRoughness: 0.15 } },
  rubber: { sev: 1, issues: ['albedo 线性亮度 0.012 低于物理带下沿 0.02,备注说忌纯黑但数值就是近黑,形体靠 env 救'], showcase: ['大块窗 env 勾轮廓', 'rim 光分离', '中景'], fix: { color: '#2e2e30' } },
  ceramic: { showcase: ['条纹 env', '掠射看釉面双高光', '主体'], note: '白釉亮度税 -32%(§158):albedo 已 0.882,开 coat 变暗前先算账;比值 2.25 接近可读' },
  fabric: { sev: 1, issues: ['sheenRoughness 0.72 超可用带,sheen 主瓣太散', 'anisotropy 未开(配方亚麻 0.9/丝 0.85),织向高光缺'], showcase: ['柔光窗', '正面/侧光(sheen 背光熄火)', '中景'], fix: { sheenRoughness: 0.55, anisotropy: 0.5 } },
  skin: { sev: 1, issues: ['F0 双重折扣:ior 1.4 给 0.0278,specularIntensity 0.6 再乘到 0.0167,低于皮肤实测 ~0.028', 'thickness/attenuation 无 transmission 时在 three 是死参数,SSS 靠 sheen+备注'], showcase: ['大柔光窗+暖 rim', '侧光出 wrap 界线', '脸部主体'], fix: { specularIntensity: 1.0 } },
  hair: { showcase: ['条纹 env 拉高光带', '背侧光出 rim 带', '主体'], note: 'sheen 0.8+aniso 0.7 双瓣分工已声明;albedo 0.015 深发色靠 sheen 勾形,浅发色须同步改 sheenColor' },
  fur: { sev: 1, issues: ['sheen=1 贴天花板(§155 三类之一),掠射压没 base,剂量无上调余量'], showcase: ['柔光窗', '侧逆光出绒边', '主体'], fix: { sheen: 0.85 } },
  leather: { sev: 1, issues: ['clearcoatRoughness 0.5 与 base 0.62 比值 1.24,油蜡层读不出'], showcase: ['窗 env', '掠射看油光', '中景'], fix: { clearcoatRoughness: 0.3 } },
  paper: { showcase: ['漫射天光', '正面光', '中景'], note: 'diffuseTransmission 未开,背光纸面死黑(增强项);sheen 0.15 低剂量粗糙度出带无碍' },
  feather: { showcase: ['窗 env', '侧逆光出虹彩', '主体'], note: 'sheen 0.7/0.45 在可用带内,iridescence 0.3 剂量克制' },
  bone: { sev: 1, issues: ['clearcoat 0.15/0.6 比 base 0.5 还糙且剂量低,瓣开了等于没开'], showcase: ['柔光窗', '侧光', '中景'], fix: { clearcoatRoughness: 0.3 } },
  shell: { sev: 1, issues: ['clearcoatRoughness 0.25 与 base 0.28 近同糙,珍珠母光泽层读不出', 'env<1 虹彩发灰,展现条件苛刻'], showcase: ['条纹 env 必备', '掠射扫虹彩', '主体特写'], fix: { clearcoatRoughness: 0.12 } },
  wax: { sev: 1, issues: ['clearcoatRoughness 0.4 比 base 0.38 还糙', 'thickness 1.2 无 transmission 是死参数,透光靠备注手动开'], showcase: ['暗背景+点光源', '背光命门,厚度梯度出边芯比', '主体'], fix: { clearcoatRoughness: 0.2, transmission: '蜡烛档 0.4-0.6 显式 variant' } },
  gem: { sev: 2, issues: ['F0 三口径打架:ior 2.42→0.1724,reflectance 0.95→0.1444,specularIntensity 1 乘性中性;reflectance 上限 1 也给不出 0.1724(Filament cap 0.16),宿主按 reflectance 走必错', 'dispersion=5 是 three 口径,glTF/Filament 口径钻石 0.36,直喂错一个量级', 'thickness 0.02 与 attenuationDistance 0.08 只配小宝石,大颗必假'], showcase: ['高对比条纹 env,无 env 必黑', '多点光出火彩', '特写主体'], fix: { reflectance: '删除(ior 为唯一源)', dispersion: '标注 three 口径,导出 glTF 换 0.36', thickness: '按实物米制' } },
  carbonFiber: { showcase: ['条纹 env', '掠射扫编织', '主体'], note: 'clearcoat 比值 3.17 全表唯二过 3 倍线;albedo 0.009 近黑靠清漆勾形,是碳纤维本色' },
  carPaint: { sev: 1, issues: ['metalness 掩码均值 0.259 与标量 0.55 对不上:router 把标量抬到 1 后有效均值 0.259,金属漆片份额比声明少一半', 'env 1.3 抢高光预算,素色漆档只有备注'], showcase: ['窄条纹 env(§158 车漆梯度 strips 最高)', '英雄面转到条纹反射角', '主体'], fix: { metalness: '标量改声明为掩码均值 0.26,或掩码阈值下移使均值≈0.55' } },
  eye: { sev: 1, issues: ['F0 双重折扣:specularIntensity 0.6 按 4r^2 推导(假定 ior 1.5),但 ior 已设 1.38,生效 F0 0.0153 比 reflectance 目标 0.0243 低 37%'], showcase: ['窗 env 出角膜高光点', '正面光', '特写'], fix: { specularIntensity: 0.95 } },
  teeth: { sev: 1, issues: ['F0 双重计算:specularIntensity 1.4 按 4r^2 推导,ior 1.6 已给 0.0533,生效 0.0747 比目标 0.0576 高 30%,reflectance 0.6 本已贴 §158 带上沿'], showcase: ['柔光窗', '正面光', '特写'], fix: { specularIntensity: 1.08 } },
  nail: { sev: 1, issues: ['F0 双重折扣同 eye:生效 0.0270 比目标 0.0324 低 17%'], showcase: ['窗 env', '掠射', '特写'], fix: { specularIntensity: 0.96 } },
  fruitSkin: { sev: 1, issues: ['diffuseTransmission 0.35 与 translucency 0.25 双路背光未拆账', 'clearcoat 掩码均值 0.719×标量 0.7=0.50 有效剂量,声明值偏高'], showcase: ['窗 env+暖背光', '背光看透光边', '主体'], fix: { translucency: '与 diffuseTransmission 二选一拆账' } },
  oilFilm: { sev: 1, issues: ['reflectance 0.5→F0 0.04 与 ior 1.45→0.0337 不一致,宿主按 reflectance 走高 19%', 'opacity 0.55+transparent 排序靠渲染层,材质本身救不了'], showcase: ['条纹 env 出虹彩带', '掠射', '叠水面/湿地面'], fix: { reflectance: 0.46 } },
  soapBubble: { sev: 1, issues: ['reflectance 0.4→0.0256 与 ior 1.33→0.0201 不一致(高 27%)', 'thickness 0.001 在 transmission=0 时是死参数'], showcase: ['条纹 env+暗背景', '逆光看膜色', '主体'], fix: { reflectance: 0.35, thickness: '删除或注明宿主用' } },
  silk: { sev: 1, issues: ['sheen=1 贴天花板', 'anisotropy 0.6 低于配方丝档 0.85,缎面带不够窄;sheenRoughness 0.35 贴可用带下沿'], showcase: ['窄条纹 env', '侧光扫缎面带', '主体'], fix: { sheen: 0.85, anisotropy: 0.85, sheenRoughness: 0.3 } },
  velvet: { showcase: ['柔光窗', '正面/侧光,边缘泛光', '主体'], note: 'sheen=1 但底色暗(0.039)、色放 sheen 层,是教科书档,天花板剂量在此成立' },
  denim: { showcase: ['漫射天光', '侧光出斜纹', '中景'], note: 'F0 口径精确(spec=4r^2);sheenRoughness 0.7 出带但剂量 0.4 低,影响小' },
};

// glTF 映射:核心 metallic-roughness 能表达的字段与需要的 KHR 扩展。
// lossy=glTF 无对应或语义不同,导出必丢/必换算,逐项明报不静默。
const GLTF_EXT = {
  clearcoat: 'KHR_materials_clearcoat', sheen: 'KHR_materials_sheen',
  transmission: 'KHR_materials_transmission', thickness: 'KHR_materials_volume',
  attenuationColor: 'KHR_materials_volume', attenuationDistance: 'KHR_materials_volume',
  ior: 'KHR_materials_ior', specularIntensity: 'KHR_materials_specular',
  specularColor: 'KHR_materials_specular', iridescence: 'KHR_materials_iridescence',
  anisotropy: 'KHR_materials_anisotropy', dispersion: 'KHR_materials_dispersion(值须换算:three 5→glTF 0.36)',
};
export function gltfMapping(m) {
  const core = ['baseColorFactor/Texture(sRGB)', 'metallicFactor', 'roughnessFactor',
    'metallicRoughnessTexture(G=rough,B=metal)', 'normalTexture+normalScale',
    'occlusionTexture(R)', 'doubleSide'];
  const ext = new Set(), lossy = ['envMapIntensity(场景级,glTF 材质无此字段)',
    'roughBase/roughAmp/roughMode 程序化场(须烘焙成图)', 'tintMode/tileMeters(米制标定无对应,KHR_texture_transform 只有 UV 变换)'];
  for (const k of Object.keys(m.physical)) if (GLTF_EXT[k]) ext.add(GLTF_EXT[k]);
  const p = m.physical;
  if (p.reflectance !== undefined) lossy.push('reflectance(Filament 档,须换算 specular/ior)');
  if (p.diffuseTransmission !== undefined) lossy.push('diffuseTransmission(KHR_materials_diffuse_transmission 仍是 Release Candidate 未 ratified)');
  if (p.subsurfaceColor !== undefined) lossy.push('subsurfaceColor/SSS(glTF 无 ratified SSS 扩展)');
  if (m.translucency > 0) lossy.push('translucency 背光透射注入(同 diffuse_transmission RC)');
  if (p.transparent) lossy.push('transparent/opacity→alphaMode BLEND(排序语义丢失)');
  if (p.depthWrite !== undefined) lossy.push('depthWrite(glTF 无对应)');
  if (m.masks.includes('anisotropy')) lossy.push('anisotropy 掩码只有强度,glTF 方向图 RG 缺失');
  if (m.name === 'sky') return { core: ['KHR_materials_unlit 或环境图'], extensions: [], lossy: ['非 PBR 类,不进 metallic-roughness'] };
  return { core, extensions: [...ext], lossy };
}

// 三图与掩码:全 44 类 height/tint 同源派生 base/normal/rough/AO(router makeMaterial);
// 通道语义:base sRGB,normal OpenGL +Y,rough 灰度(three 读 G),AO 灰度(three 读 R),
// 掩码灰度写满 RGBA 通道安全但费带宽;glTF 须打包 ORM(R=AO,G=rough,B=metal)。
export function mapAudit(m) {
  return {
    base: true, normal: true, roughness: true, ao: true,
    masks: m.masks, maskMean: m.maskMean,
    channelNote: '掩码灰度全通道,three 按各 Map 固定通道读不串;导出 glTF 须重打包',
  };
}

export function auditMaterial(name) {
  const m = byName[name];
  if (!m) throw new Error('unknown material: ' + name);
  const p = m.physical, issues = [];
  const add = (sev, text) => issues.push({ sev, text });
  if (m.roughness < 0.089 && name !== 'sky') add(1, `roughness ${m.roughness} 低于 Filament 下限 0.089`);
  if (m.metalness > 0 && m.metalness < 1 && !m.masks.includes('metalness'))
    add(2, `metalness ${m.metalness} 半值且无掩码:漫反射洗边(§158)`);
  if (p.clearcoat && p.clearcoatRoughness >= m.roughness)
    add(1, `clearcoatRoughness ${p.clearcoatRoughness} >= base roughness ${m.roughness}:清漆比底还糙`);
  else if (p.clearcoat >= 0.3 && m.roughness / p.clearcoatRoughness < 1.5)
    add(1, `clearcoat/base 粗糙比 ${(m.roughness / p.clearcoatRoughness).toFixed(2)} <1.5:双层读不出(可读线 ~3)`);
  // F0 三口径一致性:生效值(ior×spec) vs reflectance 目标,差 >25% 报
  const f0 = effectiveF0(m);
  if (p.reflectance !== undefined) {
    const target = f0FromReflectance(p.reflectance);
    if (Math.abs(f0 / target - 1) > 0.25)
      add(name === 'gem' ? 2 : 1, `F0 口径不一致:生效 ${f0.toFixed(4)} vs reflectance 目标 ${target.toFixed(4)}`);
  }
  if (p.sheen >= 0.4 && (p.sheenRoughness < 0.35 || p.sheenRoughness > 0.6) && name !== 'denim')
    add(1, `sheenRoughness ${p.sheenRoughness} 超 §158 可用带 0.35-0.6 且 sheen 剂量 ${p.sheen} 是主瓣`);
  if (p.thickness && !p.transmission && name !== 'soapBubble')
    add(1, `thickness ${p.thickness} 无 transmission:three 侧死参数(SSS 近似声明)`);
  const lum = albedoLuminance(m.color);
  if (lum > 0.9 && name !== 'glass') add(1, `albedo 线性亮度 ${lum.toFixed(3)} >0.9 物理带上沿`);
  if (lum < 0.02 && !['carbonFiber', 'oilFilm', 'hair'].includes(name))
    add(1, `albedo 线性亮度 ${lum.toFixed(3)} <0.02 物理带下沿`);
  if (m.normalScale > 1.2) add(1, `normalScale ${m.normalScale} >1.2 且无坡度标定`);
  const cur = CURATED[name] || {};
  for (const t of cur.issues || []) if (!issues.some(i => i.text === t)) add(cur.sev || 1, t);
  const sev = Math.max(0, ...issues.map(i => i.sev));
  return {
    name, zh: m.zh, group: m.group,
    verdict: sev === 2 ? 'fail' : sev === 1 ? 'warn' : 'pass',
    issues, f0: +f0.toFixed(4), albedoLum: +lum.toFixed(3),
    clearcoatRatio: p.clearcoat ? +(m.roughness / p.clearcoatRoughness).toFixed(2) : null,
    envTrim: Math.min(1.25, Math.max(0.7, m.env)),
    gltf: gltfMapping(m), maps: mapAudit(m),
    showcase: cur.showcase || null, fix: cur.fix || null, note: cur.note || null,
  };
}

export function auditAll() {
  const rows = MATERIALS44.map(m => auditMaterial(m.name));
  const dist = { pass: 0, warn: 0, fail: 0 };
  const byGroup = {};
  for (const r of rows) {
    dist[r.verdict]++;
    byGroup[r.group] ??= { pass: 0, warn: 0, fail: 0, total: 0 };
    byGroup[r.group][r.verdict]++; byGroup[r.group].total++;
  }
  const envs = MATERIALS44.filter(m => m.name !== 'sky').map(m => m.env);
  return {
    total: rows.length, dist, byGroup, rows,
    env: { distinct: new Set(envs).size, min: Math.min(...envs), max: Math.max(...envs) },
    clearcoatRougher: rows.filter(r => r.clearcoatRatio !== null && r.clearcoatRatio <= 1).map(r => r.name),
    clearcoatReadable: rows.filter(r => r.clearcoatRatio >= 3).map(r => r.name),
    sheenCeiling: MATERIALS44.filter(m => m.physical.sheen >= 1).map(m => m.name),
    masked: MATERIALS44.filter(m => m.masks.length).map(m => m.name),
    coreOnlyGltf: rows.filter(r => r.gltf.extensions.length === 0 && r.name !== 'sky').map(r => r.name),
  };
}
