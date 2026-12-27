// detail/pbr-lobes-mapping @bound PBR 瓣全集与四格式映射纯核(无 THREE 依赖)
// 关联规格: spec/pbr-lobes-mapping-mechanisms.md(逐瓣表/映射矩阵/通道全表)。
// 分工:瓣公式与能量账归 filament-brdf / filament-openpbr / openpbr 三核,
//   本核只管「同一瓣在 glTF / Filament / OpenPBR / Three.js 各叫什么、
//   数值怎么换、换过去丢什么」+ 通道打包审计 + 逐瓣开关能量签名量测。
// 口径:颜色一律线性 RGB 数组;glTF factor 均为线性值(贴图才有 sRGB
//   编码,见 TEXTURE_CHANNELS);alpha=roughness^2;角度弧度;厚度 nm
//   (glTF/Three)↔ µm(OpenPBR thin_film_thickness)。
// 诚实边界:
//   - 映射是参数层等价,不是渲染等价:四家求值近似不同(IBL split-sum、
//     transmission 屏幕空间折射、sheen 分账),同参数不同引擎仍有差,
//     lossy 清单逐项标 severity(exact/approx/dropped),不静默。
//   - glTF 无 EON/F82/SSS/secondRoughness/bentNormal/coat 吸收与变暗/
//     体积散射:这些瓣从 glTF 出发只能给默认值并标 dropped/approx,
//     反向(Three/Filament→glTF)同理丢弃并明示,不编造等价参数。
//   - diffuseTransmission 是 Khronos release candidate(未 ratified,
//     2026-12-26 核对),字段名可能变;dispersion=20/Abbe 量纲。
//   - 能量签名是确定性数值积分(Hammersley 余弦采样)或解析份额,
//     同参同结果;窄高光(rough<0.2)余弦采样方差大,签名场景刻意
//     选 rough>=0.25,窄瓣只报方向不报精确值(见每行 method)。
import { evaluateFilamentBRDF, furnaceIntegral, f0FromIor, reflectanceFromF0 } from './filament-brdf.js';
import { evaluateUnifiedBRDF } from './filament-openpbr.js';

const PI = Math.PI;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const saturate = x => clamp(x, 0, 1);
function finite(name, x) {
  if (!Number.isFinite(x)) throw new TypeError(`${name} must be finite, got ${x}`);
  return x;
}
const rgb = (name, v, dflt) => {
  const a = v ?? dflt;
  if (!Array.isArray(a) || a.length < 3 || a.slice(0, 3).some(c => !Number.isFinite(c)))
    throw new TypeError(`${name} must be [r,g,b] finite`);
  return a.slice(0, 3);
};
const mean3 = a => (a[0] + a[1] + a[2]) / 3;

// ---- 颜色空间 @exact(sRGB 分段传递函数,非 gamma 2.2 近似) ----
// 纪律:只有颜色贴图(baseColor/emissive/sheenspecularColor 等,见通道表)
// 存 sRGB 编码,采样后解码一次进线性空间做全部光照数学;数据贴图
// (roughness/metallic/normal/AO/厚度/强度)恒线性,误标 sRGB 会把
// 0.5 粗糙度解成 0.214(过亮湿塑料)、法线 (0.5,0.5,1) 被掰歪。
// tone mapping 在线性 HDR 累加之后、输出编码之前,只做一次;
// 材质参数/factor 不参与 tone mapping,emissiveStrength>1 靠它滚降。
export const srgbToLinear = c => {
  finite('srgb', c);
  const x = clamp(c, 0, 1);
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
};
export const linearToSrgb = c => {
  finite('linear', c);
  const x = Math.max(0, c);
  return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
};
export const srgbRgbToLinear = v => rgb('srgbRgb', v).map(srgbToLinear);
export const linearRgbToSrgb = v => rgb('linearRgb', v).map(linearToSrgb);

// ---- 瓣全集登记(18 瓣;规格逐瓣表与此同源,单测钉死 id 集合) ----
// 每瓣:principle 物理一句话 / formula 公式骨架 / sweet 参数甜区 /
// energy 能量账位置 / failure 失效长相 / 四格式表达 / lossy 映射丢什么。
export const LOBES = Object.freeze([
  { id: 'lambert', name: 'Lambert 漫反射', principle: '光进介质多次散射后各向同性出射,出射只跟入射余弦有关',
    formula: 'f=albedo/π;Lo=albedo/π·NoL·Li', sweet: 'albedo 线性 0.02–0.9(>0.95 非自然)',
    energy: 'diffuse 份额=(1-metallic)(1-E_spec)(1-transmission)(1-dt),界面先拿走 Fresnel 份额',
    failure: '粉体掠射不回升(该 EON);albedo 烘进阴影再打光双重变暗',
    gltf: 'baseColorFactor+baseColorTexture(sRGB),metallic=0 侧', filament: 'baseColor,metallic=0',
    openpbr: 'base_color+base_metalness=0(base_diffuse_roughness=0 时)', three: 'color+map,metalness=0',
    lossy: 'exact:四家同义;注意 baseColor 双义——金属侧是 f0 谱不是 albedo' },
  { id: 'eon', name: 'EON 粗糙漫反射', principle: '粗糙粉体微面元互相遮挡,正面变暗、掠射压平回升',
    formula: 'f_ON=ρ/π(A+B·s/t),A=1/(1+(1/2−2/3π)σ),B=σA;+补偿项保白炉=1',
    sweet: 'σ=base_diffuse_roughness 0.5–1(雪/沙/石膏/未釉陶)', energy: '替换 Lambert 形状,分账因子不变;补偿项回收 ON 丢能',
    failure: 'σ>0 配光滑 specular 自相矛盾;与 (1−F) 补偿叠开双扣',
    gltf: '无(只有 Lambert)', filament: '无原生(本包统一核 diffuseRoughness)',
    openpbr: 'base_diffuse_roughness', three: 'diffuseRoughness(新版 MeshPhysicalMaterial)',
    lossy: 'glTF/Filament 方向 dropped:掠射压平丢失,σ 须另标定' },
  { id: 'ggx', name: 'GGX 镜面(D/V/F 三件)', principle: '表面是朝向分布的微镜面集合,D 管朝向概率、V 管遮蔽、F 管界面份额',
    formula: 'f=D_GGX(α)·V_SmithCorrelated·F_Schlick;α=roughness²',
    sweet: 'roughness 0.089–1(Filament 下限);金属 0.2–0.6、塑料 0.3–0.7',
    energy: '单次散射粗糙时丢能(E(1,1)≈0.31),靠 multiscatter 回收补满',
    failure: 'roughness<0.089 高光别名/D 峰爆炸;无 env 高光形状时金属塑料(与 BRDF 无关)',
    gltf: 'roughnessFactor+metallicRoughnessTexture.G', filament: 'perceptualRoughness(下限 0.089)',
    openpbr: 'specular_roughness', three: 'roughness+roughnessMap(G)',
    lossy: 'approx:roughness<0.089 进 Filament 被钳;D/V 近似各家不同(Kelemen vs Smith 等)' },
  { id: 'multiscatter', name: '多重散射回收(Kulla-Conty)', principle: '微面元间多次反弹的光不该消失,粗糙金属发灰就是这笔账没补',
    formula: 'f_ms=(1−E_o)(1−E_i)/(π(1−E_avg))·F_avg²E_avg/(1−F_avg(1−E_avg))',
    sweet: 'rough>0.5 的金属/电介质必开', energy: 'F=1 时方向积分恒补满 1−E_o;电介质 f0 小自动回收小',
    failure: '与 Turquin 缩放(1+f0(1/dfg.y−1))叠开双补超能;关掉粗金属白炉只剩三成',
    gltf: '规范不规定实现(渲染器自选)', filament: '官方 Turquin 缩放近似',
    openpbr: '规范要求实现应处理(Heitz/KC/Turquin)', three: '无显式开关(内置近似)',
    lossy: 'approx:参数层无对应物,是求值层差异,跨引擎粗糙端亮度差主要来源' },
  { id: 'metal-f82', name: '金属 F0 染色与 F82 边缘色', principle: '导体无 diffuse,baseColor 即正入射反射谱;82° 附近真实金属有反射凹陷与去饱和',
    formula: 'f0=baseColor(metallic=1);F82=Schlick−μ(1−μ)⁶/(μ̄(1−μ̄)⁶)·(Schlick(μ̄)−edge·Schlick(μ̄)),μ̄=1/7',
    sweet: '铜/金/钛近景;edgeColor≤1 防非物理亮边', energy: '只改 F 形状不新增能量;掠射仍→1',
    failure: 'edgeColor 未标定编数值;Schlick 单调升给不出边缘凹陷(铜发假)',
    gltf: 'baseColorFactor(metallic=1 侧);无 F82', filament: 'baseColor+metallic;无 F82(本包统一核 edgeColor)',
    openpbr: 'base_color+base_metalness=1;specular_color=82° 边缘分数', three: 'color+metalness=1;无 F82',
    lossy: 'F82 三家 dropped:边缘色丢失,正入射色 exact' },
  { id: 'clearcoat', name: 'Clearcoat 双层', principle: '透明罩光层盖在基底上,两层高光粗糙度差拉开才读得出双层',
    formula: 'f=f_coat(GGX+Kelemen,F0≈0.04)+T²·(1−E_coat)·f_base;coat 下 base f0 重算',
    sweet: 'coat rough 0–0.25、base rough 差 ≥3 倍(车漆粗底+镜面罩)',
    energy: '上层先拿 E_coat 份额,base 双程衰减;OpenPBR 另有吸收/变暗/粗糙化三件',
    failure: '两层粗糙相同=单层加亮;只叠加不衰减 base 掠射超能',
    gltf: 'KHR_materials_clearcoat:clearcoatFactor/RoughnessFactor+独立法线',
    filament: 'clearCoat/clearCoatRoughness(F0 固定 0.04,无色)',
    openpbr: 'coat_weight/roughness/color(吸收)/ior(默认1.6)/darkening',
    three: 'clearcoat/clearcoatRoughness/clearcoatNormalMap',
    lossy: 'coat_color 吸收/coat_darkening/coat_ior≠1.5 在 glTF/Filament/Three dropped;独立 coat 法线 Filament 无一等公民' },
  { id: 'sheen', name: 'Sheen Charlie 绒光', principle: '纤维/绒毛逆反射:掠射最亮、正入射为零,与 GGX 形状相反',
    formula: 'f=D_Charlie(α=r²)·V_Neubelt·sheenColor;D 在 NoH=1 为 0',
    sweet: '底近黑+颜色放 sheen(丝绒);sheenRoughness 0.3–0.8',
    energy: '分账衰减 base(方向反照率账);Charlie+Neubelt 掠射本身超能须归一/钳 r≥0.089',
    failure: '亮底叠 sheen 只洗白;窄 sheen(r<0.089)白炉超能 1.42',
    gltf: 'KHR_materials_sheen:sheenColorFactor(sRGB 贴图)+sheenRoughnessFactor(A 通道)',
    filament: 'sheenColor/sheenRoughness(Charlie+Neubelt)',
    openpbr: 'fuzz_weight/color/roughness(LTC 微片体积层,模型不同)',
    three: 'sheen(强度)+sheenColor+sheenRoughness',
    lossy: 'approx:sheen↔fuzz 瓣形/分账不同(fuzz 灰透射可压暗,sheen 只加亮);Three sheen 强度与颜色相乘,glTF 只有颜色' },
  { id: 'anisotropy', name: 'Anisotropy 拉丝', principle: '微沟槽让粗糙度分方向,高光拉成带;方向场错全废',
    formula: 'D_GGXAniso(αt,αb);glTF αt=mix(α,1,s²),αb=α;OpenPBR αt=α√(2/(1+(1−a)²)),αb=(1−a)αt;Filament αt=α(1+a_f),αb=α(1−a_f)',
    sweet: 'strength 0.5–0.95(拉丝金属);必须声明 tangent 来源',
    energy: '只改 D/V 形状不新增能量(签名 Δ≈0,峰值方向变)',
    failure: '无切线场/切线不连续高光带乱跳;三家参数化直抄数值必错',
    gltf: 'KHR_materials_anisotropy:strength+rotation+贴图 RG 方向 B 强度',
    filament: 'anisotropy∈[−1,1](负值交换切线/副切线)',
    openpbr: 'specular_roughness_anisotropy∈[0,1]+geometry_tangent',
    three: 'anisotropy+anisotropyRotation+anisotropyMap(RG 方向 B 强度)',
    lossy: 'approx:保 αt/αb 比换算,绝对 α 均值三家不同(glTF 只拉长一向,OpenPBR 保 αt²+αb²=2α²,Filament 保均值 α);rotation 非 0/90° 进 Filament 丢' },
  { id: 'iridescence', name: 'Iridescence 薄膜干涉', principle: '百纳米膜上下界面反射光程差随角度选波长,颜色随视角漂移',
    formula: 'F 薄膜栈(三波长近似)替换 Schlick F;厚度 0 恒等回 f0、掠射→1',
    sweet: 'thickness 100–400nm、film ior 1.3(油膜/泡/珍珠母)',
    energy: 'F 替换不进加法账;相消暗带是真丢能方向不是 bug',
    failure: '厚度贴图误标 sRGB 彩虹位置全错;金属基底直用薄膜 F 谱色被抹灰',
    gltf: 'KHR_materials_iridescence:factor/ior/thicknessMin/Max(nm)+贴图 R/G',
    filament: 'iridescence/thickness/ior(本包核同口径)',
    openpbr: 'thin_film_weight/thickness(µm!)/ior',
    three: 'iridescence/iridescenceIOR/iridescenceThicknessRange[nm]',
    lossy: 'exact(单位换算 nm↔µm);RGB 三波长近似 vs 谱积分是求值层差' },
  { id: 'transmission', name: 'Transmission 透射与折射', principle: '光穿过界面按 Snell 折射进介质,份额从 diffuse 拆走不是叠加',
    formula: 'sinθt=sinθi/ior;diffuse 份额 ×(1−transmission);折射方向归宿主采样',
    sweet: 'transmission 0.9–1+ior 1.33 水/1.5 玻璃/2.42 钻石',
    energy: '反射+透射联合白炉才算闭合;只验反射侧不算过炉',
    failure: '用 opacity 冒充透射(越透明越不反射,假);屏幕空间折射边缘漏背景',
    gltf: 'KHR_materials_transmission:transmissionFactor(R 贴图)+KHR_materials_ior',
    filament: 'transmission/ior(折射采样归宿主)',
    openpbr: 'transmission_weight+specular_ior(体积 slab)',
    three: 'transmission+ior+thickness(屏幕空间折射)',
    lossy: 'approx:参数 exact,折射实现三家不同(屏幕空间 vs 真 BTDF);ior>2.333 进 Three 被钳' },
  { id: 'volume', name: 'Volume 吸收散射', principle: '光在体积里走多远被吸收多少,颜色随厚度加深(Beer-Lambert)',
    formula: 'T=attenuationColor^(thickness/attenuationDistance);μt=−ln(T)/λ,μs=S/λ,μa=μt−μs',
    sweet: 'attenuationDistance 与模型尺度同量级(声明单位!)',
    energy: '吸收是真丢能(变热);散射份额须进联合白炉',
    failure: '单位不声明(cm vs 世界单位)颜色深浅差百倍;λ=0 是常数染色非物理模式',
    gltf: 'KHR_materials_volume:thicknessFactor(G 贴图)/attenuationDistance/attenuationColor',
    filament: 'thickness/attenuationColor/attenuationDistance(同 three 口径)',
    openpbr: 'transmission_color/depth/scatter/scatter_anisotropy(蜂蜜/乳白玻璃)',
    three: 'thickness/attenuationColor/attenuationDistance',
    lossy: 'transmission_scatter 体积散射 glTF/Filament/Three dropped;dispersion 量纲:glTF=20/Abbe,Three 0–1 另标定' },
  { id: 'diffuse-transmission', name: 'Diffuse transmission 漫透射', principle: '薄片背光漫射穿透(叶/纸/蜡),份额从正面 diffuse 拆',
    formula: '出射=dt·color·max(0,−NoL)/π;正面 diffuse ×(1−dt)',
    sweet: 'dt 0.3–0.7(叶背光);与 wrap 不叠加双算',
    energy: '正/背联合白炉:拆份额不造能',
    failure: '只加背光不扣正面超能;与 SSS wrap 同开双算透入',
    gltf: 'KHR_materials_diffuse_transmission(RC 未 ratified):factor(A)/colorFactor(sRGB 贴图)',
    filament: 'diffuseTransmission/diffuseTransmissionColor',
    openpbr: 'thin_walled 薄壁 SSS 漫透射分配(模型不同)',
    three: '无一等公民(靠透射/自定义注入近似)',
    lossy: 'Three dropped;OpenPBR 薄壁语义 approx;glTF 字段名 RC 可能变' },
  { id: 'sss', name: 'SSS 次表面(wrap vs 真 BSSRDF)', principle: '光进表面横向扩散再出射,出射点≠入射点;wrap 只是把 NoL 终结线推过背面',
    formula: 'wrap:g(NoL)=max(0,(NoL+w)/(1+w)²);真 BSSRDF:剖面 R(r) 扩散核(Burley/随机游走)',
    sweet: 'wrap 0.3–0.6(皮肤/蜡近似);真 SSS radius 按材质 mm 级',
    energy: 'wrap 不是真 BRDF(替换 NoL 因子),背面份额单独记账防双加',
    failure: 'wrap 冒充真 SSS:无横向扩散,耳廓透光/玉石内发光做不出;w>1 归一破 π',
    gltf: '无 SSS 扩展(靠 diffuse_transmission 近似薄片)',
    filament: 'subsurfaceColor/wrap(近似档)',
    openpbr: 'subsurface_weight/color(观测色)/radius/radius_scale/scatter_anisotropy',
    three: '无一等公民(thickness+transmission 近似/自定义)',
    lossy: 'dropped/approx:glTF/Three 无真 SSS;wrap↔radius 无标定映射,半径须另给并声明单位' },
  { id: 'specular', name: 'Specular 强度/颜色(电介质 F0 控制)', principle: '电介质正入射反射由 IOR 定,specular 因子缩放这份份额、颜色染 F0',
    formula: 'f0=min(((ior−1)/(ior+1))²·specularColor,1)·specularFactor;f90=specularFactor',
    sweet: 'specularFactor 0–1(0=纯 diffuse);ior 1.5→f0=0.04',
    energy: 'fresnel_mix:layer 权重 w·F、base 权重 1−w·max(F),守恒',
    failure: 'specularColor 当金属边缘色混账;只缩放 f0 不改 f90 掠射过亮',
    gltf: 'KHR_materials_specular:specularFactor(A 贴图)/specularColorFactor(sRGB 贴图)+KHR_materials_ior',
    filament: 'reflectance(f0=0.16r²)/specularColor/specularIntensity 近似',
    openpbr: 'specular_weight(反解等效 IOR,折射随之变)/specular_color(电介质只染首次反射)',
    three: 'specularIntensity/specularColor+ior',
    lossy: 'approx:OpenPBR weight 改折射方向、Filament/Three 只缩放 f0;specular_color 金属侧语义=F82 与电介质不同,按金属度分流' },
  { id: 'emissive', name: 'Emissive 自发光', principle: '表面自己发光,是源项不是 BRDF,不进白炉反射账',
    formula: 'Lo+=emissiveFactor·emissiveTexture(sRGB)·emissiveStrength',
    sweet: 'strength>1 靠 tone mapping 滚降(霓虹/屏幕);≤1 只是亮色',
    energy: '源项单独记账;OpenPBR 发射在 coat 之下被吸收染色(单程 T)',
    failure: '用 emissive 假装高光;strength 与曝光一起调双算',
    gltf: 'emissiveFactor+emissiveTexture(sRGB)+KHR_materials_emissive_strength',
    filament: 'emissive(强度另乘)',
    openpbr: 'emission_luminance(cd/m² 物理单位)/emission_color',
    three: 'emissive+emissiveMap(sRGB)+emissiveIntensity',
    lossy: 'approx:OpenPBR 物理亮度 vs 其余无量纲倍数,须声明曝光基准;coat 下染色三家多不做' },
  { id: 'occlusion', name: 'Occlusion/AO 环境遮蔽', principle: '凹处天光进不来,只该压间接光不该压直射光',
    formula: '间接项 ×lerp(1,ao,occlusionStrength);直射项不动',
    sweet: 'strength 0.5–1;ao 烘焙半径与场景尺度匹配',
    energy: '只扣间接份额;与 bent normal 二选一或分工,不双扣',
    failure: 'AO 烘进 baseColor 再乘 aoMap 双重变暗;AO 压直射高光发脏',
    gltf: 'occlusionTexture(R 通道,线性)+occlusionStrength',
    filament: 'aoMap/ambientOcclusion(间接项)',
    openpbr: '无 AO 参数(几何可见性归渲染器)',
    three: 'aoMap(R)+aoMapIntensity(需 uv1/第二 UV 通道注意)',
    lossy: 'OpenPBR dropped(非材质参数);ORM 打包时 R=AO 与 metallicRoughness 同图共享' },
  { id: 'normal', name: 'Normal 扰动与 bent normal', principle: '法线贴图改每像素朝向不改几何;bent normal 指向未遮挡天光方向',
    formula: 'n=TBN·(2·texel−1),+Y 切线空间(glTF/Three);bent:间接采样方向偏向未遮挡锥',
    sweet: 'normalScale 0.5–1.5;切线来源声明(MikkTSpace/导数)',
    energy: '只重分配方向不新增能量(签名 Δ≈0,高光位置变);法线方差应转粗糙度(抗走样)',
    failure: '绿通道翻转(+Y/−Y)光从下方来;误标 sRGB 法线掰歪;远处法线闪烁不转 roughness',
    gltf: 'normalTexture(线性切线空间)+normalScale;clearcoatNormalTexture 独立',
    filament: 'normalMap+normalScale;bent normal 归 IBL 层',
    openpbr: 'geometry_normal/coat_normal/tangent/coat_tangent(独立 coat 法线/切线)',
    three: 'normalMap+normalScale(Vector2);clearcoatNormalMap',
    lossy: 'bent normal 四家均非材质参数(dropped,归烘焙/IBL);coat 独立切线多家 dropped' },
  { id: 'second-roughness', name: 'Second roughness 双瓣', principle: '两种粗糙度微面元共存(包浆/复合材料),高光=窄核+雾裙',
    formula: 'f=(1−w2)·GGX(α1)+w2·GGX(α2),同 f0;双瓣各自多重散射回收',
    sweet: 'w2 0.2–0.5、α2 明显大于 α1',
    energy: '凸组合不新增能量;只按主瓣回收白炉掉到 0.71',
    failure: '双瓣粗糙接近=单瓣;w2>0.5 主次颠倒',
    gltf: '无', filament: 'secondRoughness/secondRoughnessWeight',
    openpbr: '无直接对应(coat 粗糙化是另一机制)',
    three: '无(clearcoat 双层近似形状不同)',
    lossy: 'glTF/OpenPBR/Three dropped:雾裙高光丢失,只能并入单一 roughness 近似' },
]);
export const LOBE_IDS = Object.freeze(LOBES.map(l => l.id));

// ---- 贴图通道全表(19 槽;glTF 口径,Three 同名槽通道一致处注明) ----
// colorspace:'sRGB'=颜色贴图采样解码一次;'linear'=数据贴图恒线性。
export const TEXTURE_CHANNELS = Object.freeze([
  { slot: 'baseColorTexture', channels: 'RGBA', colorspace: 'sRGB', factor: 'baseColorFactor', note: 'RGB 颜色 sRGB,A 覆盖率线性;Three map' },
  { slot: 'metallicRoughnessTexture', channels: 'G=roughness,B=metallic', colorspace: 'linear', factor: 'roughnessFactor/metallicFactor', note: 'R 未用,可与 occlusion 同图成 ORM(R=AO,G=rough,B=metal);Three roughnessMap 读 G、metalnessMap 读 B' },
  { slot: 'normalTexture', channels: 'RGB=XYZ', colorspace: 'linear', factor: 'normalScale', note: '切线空间 +Y;Three normalMap' },
  { slot: 'occlusionTexture', channels: 'R', colorspace: 'linear', factor: 'occlusionStrength', note: '白=无遮蔽;可与 metallicRoughness 同图(ORM);Three aoMap 读 R' },
  { slot: 'emissiveTexture', channels: 'RGB', colorspace: 'sRGB', factor: 'emissiveFactor×emissiveStrength', note: 'Three emissiveMap' },
  { slot: 'clearcoatTexture', channels: 'R', colorspace: 'linear', factor: 'clearcoatFactor', note: 'Three clearcoatMap 读 R' },
  { slot: 'clearcoatRoughnessTexture', channels: 'G', colorspace: 'linear', factor: 'clearcoatRoughnessFactor', note: 'Three clearcoatRoughnessMap 读 G' },
  { slot: 'clearcoatNormalTexture', channels: 'RGB=XYZ', colorspace: 'linear', factor: 'clearcoatNormalScale', note: '独立 coat 法线;Three clearcoatNormalMap' },
  { slot: 'sheenColorTexture', channels: 'RGB', colorspace: 'sRGB', factor: 'sheenColorFactor', note: 'Three sheenColorMap' },
  { slot: 'sheenRoughnessTexture', channels: 'A', colorspace: 'linear', factor: 'sheenRoughnessFactor', note: '注意 A 通道;Three sheenRoughnessMap 读 A' },
  { slot: 'specularTexture', channels: 'A', colorspace: 'linear', factor: 'specularFactor', note: '注意 A 通道;Three specularIntensityMap 读 A' },
  { slot: 'specularColorTexture', channels: 'RGB', colorspace: 'sRGB', factor: 'specularColorFactor', note: 'F0 颜色;Three specularColorMap' },
  { slot: 'transmissionTexture', channels: 'R', colorspace: 'linear', factor: 'transmissionFactor', note: 'Three transmissionMap 读 R' },
  { slot: 'thicknessTexture', channels: 'G', colorspace: 'linear', factor: 'thicknessFactor', note: 'Three thicknessMap 读 G' },
  { slot: 'iridescenceTexture', channels: 'R', colorspace: 'linear', factor: 'iridescenceFactor', note: 'Three iridescenceMap 读 R' },
  { slot: 'iridescenceThicknessTexture', channels: 'G', colorspace: 'linear', factor: 'thicknessMin→Max(nm) lerp', note: 'Three iridescenceThicknessMap 读 G' },
  { slot: 'anisotropyTexture', channels: 'RG=方向[-1,1],B=强度', colorspace: 'linear', factor: 'anisotropyStrength×B,rotation 叠加', note: '默认 texel (1,0.5,1)=+X 方向;Three anisotropyMap 同口径' },
  { slot: 'diffuseTransmissionTexture', channels: 'A', colorspace: 'linear', factor: 'diffuseTransmissionFactor', note: 'RC 扩展;Three 无对应槽' },
  { slot: 'diffuseTransmissionColorTexture', channels: 'RGB', colorspace: 'sRGB', factor: 'diffuseTransmissionColorFactor', note: 'RC 扩展;Three 无对应槽' },
]);

// 通道打包/解包审计:ORM 与 metallicRoughness 往返 + 槽位声明检查。
export function packORM({ occlusion = 1, roughness = 1, metallic = 0 } = {}) {
  return [saturate(finite('occlusion', occlusion)), saturate(finite('roughness', roughness)),
    saturate(finite('metallic', metallic))];
}
export function unpackORM(texel) {
  const t = rgb('ormTexel', texel);
  return { occlusion: t[0], roughness: t[1], metallic: t[2] };
}
// slots: {slotName: {colorspace, channels?}} 声明表;返回 issues(空=过)。
// 负对照:数据贴图标 sRGB、颜色贴图标 linear、未知槽名都必须报错。
export function auditTextureChannels(slots = {}) {
  const issues = [];
  const bySlot = new Map(TEXTURE_CHANNELS.map(s => [s.slot, s]));
  for (const [slot, decl] of Object.entries(slots)) {
    const spec = bySlot.get(slot);
    if (!spec) { issues.push(`${slot}:未知槽名(不在 19 槽全表,先登记再用)`); continue; }
    if (decl?.colorspace && decl.colorspace !== spec.colorspace)
      issues.push(`${slot}:colorspace=${decl.colorspace} 应为 ${spec.colorspace}` +
        (spec.colorspace === 'linear' ? '(数据贴图误标 sRGB:0.5→0.214,粗糙度/法线全错)' : '(颜色贴图未解码:整体发灰发暗)'));
    if (decl?.channels && decl.channels !== spec.channels)
      issues.push(`${slot}:channels=${decl.channels} 应为 ${spec.channels}`);
  }
  return issues;
}

// ---- 各向异性三家参数化 @exact(保 αt/αb 比换算,绝对值差标 lossy) ----
export function gltfAnisotropicAlphas(roughness, strength) {
  const a = saturate(finite('roughness', roughness)) ** 2;
  const s = saturate(finite('strength', strength));
  return { alphaTangent: a + (1 - a) * s * s, alphaBitangent: a };
}
export function openPBRAnisotropicAlphas(roughness, anisotropy) {
  const a = saturate(finite('roughness', roughness)) ** 2;
  const k = saturate(finite('anisotropy', anisotropy));
  const at = a * Math.sqrt(2 / (1 + (1 - k) ** 2));
  return { alphaTangent: at, alphaBitangent: at * (1 - k) };
}
export function filamentAnisotropicAlphas(roughness, anisotropy) {
  const a = Math.max(saturate(finite('roughness', roughness)), 0.089) ** 2;
  const k = clamp(finite('anisotropy', anisotropy), -1, 1);
  return { alphaTangent: Math.max(a * (1 + k), 0.007921), alphaBitangent: Math.max(a * (1 - k), 0.007921) };
}
// 由 αt/αb 比 r 反解各家强度(方向已对齐切线时):glTF 还依赖 α 本身。
export const alphaRatioToFilament = r => (finite('ratio', r) - 1) / (r + 1);
export const alphaRatioToOpenPBR = r => 1 - 1 / Math.max(1e-9, finite('ratio', r));
export function alphaRatioToGltfStrength(roughness, r) {
  const a = saturate(roughness) ** 2;
  if (a >= 1) return 0;
  // αt=r·α=mix(α,1,s²) → s=sqrt(α(r−1)/(1−α)),钳 [0,1]
  return saturate(Math.sqrt(Math.max(0, a * (r - 1) / (1 - a))));
}

// ---- glTF 电介质 F0 @exact(KHR_materials_specular+ior 公式) ----
export function gltfDielectricF0({ ior = 1.5, specularFactor = 1, specularColorFactor = [1, 1, 1] } = {}) {
  finite('ior', ior);
  const base = ior === 0 ? 1 : f0FromIor(Math.max(1, ior)); // ior=0 是 spec-gloss 兼容档:F=1 全由 specularColor 控制
  const col = rgb('specularColorFactor', specularColorFactor);
  const w = saturate(finite('specularFactor', specularFactor));
  return { f0: col.map(c => Math.min(base * Math.max(0, c), 1) * w), f90: w };
}

// ---- glTF → Filament / OpenPBR / Three 映射(逐字段 lossy) ----
// 输入:扁平 glTF factor 字段(线性颜色),未知字段 fail-closed 不静默吞。
const GLTF_KEYS = new Set(['baseColorFactor', 'metallicFactor', 'roughnessFactor',
  'emissiveFactor', 'emissiveStrength', 'normalScale', 'occlusionStrength',
  'ior', 'specularFactor', 'specularColorFactor', 'clearcoatFactor',
  'clearcoatRoughnessFactor', 'sheenColorFactor', 'sheenRoughnessFactor',
  'anisotropyStrength', 'anisotropyRotation', 'iridescenceFactor',
  'iridescenceIor', 'iridescenceThicknessMinimum', 'iridescenceThicknessMaximum',
  'transmissionFactor', 'thicknessFactor', 'attenuationDistance', 'attenuationColor',
  'dispersion', 'diffuseTransmissionFactor', 'diffuseTransmissionColorFactor',
  'alphaMode', 'alphaCutoff', 'doubleSided']);
export function mapGltfMaterial(g = {}) {
  for (const k of Object.keys(g))
    if (!GLTF_KEYS.has(k)) throw new TypeError(`unknown glTF material field ${k}:不静默吞,先登记映射`);
  const lossy = [];
  const mark = (field, target, severity, reason) => lossy.push({ field, target, severity, reason });
  const baseColor = rgb('baseColorFactor', g.baseColorFactor, [1, 1, 1]).map(saturate);
  const metallic = saturate(g.metallicFactor ?? 1);
  const roughness = saturate(g.roughnessFactor ?? 1);
  const ior = g.ior ?? 1.5;
  const specularFactor = saturate(g.specularFactor ?? 1);
  const specularColor = rgb('specularColorFactor', g.specularColorFactor, [1, 1, 1]);
  const { f0 } = gltfDielectricF0({ ior, specularFactor, specularColorFactor: specularColor });
  const sheenColor = rgb('sheenColorFactor', g.sheenColorFactor, [0, 0, 0]).map(saturate);
  const anisoStrength = saturate(g.anisotropyStrength ?? 0);
  const anisoRotation = g.anisotropyRotation ?? 0;
  const { alphaTangent, alphaBitangent } = gltfAnisotropicAlphas(roughness, anisoStrength);
  const ratio = alphaBitangent > 0 ? alphaTangent / alphaBitangent : 1;
  const filamentAniso = alphaRatioToFilament(ratio);
  const openPBRAniso = alphaRatioToOpenPBR(ratio);
  if (roughness < 0.089) mark('roughnessFactor', 'filament', 'approx', `roughness=${roughness}<0.089 被 Filament 下限钳制,高光变宽`);
  if (anisoStrength > 0) {
    mark('anisotropyStrength', 'filament/openpbr', 'approx', '保 αt/αb 比换算,绝对 α 均值不同(glTF 只拉长切线向),高光宽度有差');
    const rotDeg = Math.abs(((anisoRotation * 180 / PI) % 180 + 180) % 180);
    if (rotDeg > 1 && Math.abs(rotDeg - 90) > 1)
      mark('anisotropyRotation', 'filament', 'dropped', `rotation=${anisoRotation}rad 非 0/90°,Filament 只有切线符号,方向丢失(须转切线场)`);
  }
  if (specularColor.some(c => Math.abs(c - 1) > 1e-6) || specularFactor !== 1)
    mark('specularFactor/specularColorFactor', 'openpbr', 'approx', 'OpenPBR specular_weight 反解等效 IOR 并改变折射方向,glTF/Filament/Three 只缩放 f0/f90');
  if ((g.dispersion ?? 0) > 0)
    mark('dispersion', 'three/filament', 'approx', 'glTF dispersion=20/Abbe 量纲,Three dispersion 0–1 须按材质另标定,不直抄');
  if ((g.diffuseTransmissionFactor ?? 0) > 0)
    mark('diffuseTransmissionFactor', 'three', 'dropped', 'Three 无漫透射一等公民;OpenPBR 走薄壁语义 approx;glTF 扩展本身是 RC 未 ratified');
  if ((g.clearcoatFactor ?? 0) > 0)
    mark('clearcoatFactor', 'openpbr', 'approx', 'OpenPBR coat 默认 ior=1.6/带吸收变暗,映射钉 coat_ior=1.5/coat_color=白/darkening=0 保 glTF 外观');
  if (sheenColor.some(c => c > 0))
    mark('sheenColorFactor', 'openpbr', 'approx', 'sheen(Charlie 只加亮)→fuzz(LTC 灰透射可压暗)模型不同');
  if ((g.occlusionStrength ?? 1) !== 1)
    mark('occlusionStrength', 'openpbr', 'dropped', 'OpenPBR 无 AO 参数(几何可见性归渲染器)');
  if (ior > 2.333) mark('ior', 'three', 'approx', `ior=${ior}>2.333 被 Three 钳制(钻石 2.42 折射角有差)`);
  mark('base_diffuse_roughness(EON)', 'gltf->all', 'dropped', 'glTF 无粗糙漫反射信息,σ=0 退 Lambert,粉体须另标定');
  mark('subsurface(SSS)', 'gltf->all', 'dropped', 'glTF 无 SSS,wrap/radius 须另给;diffuseTransmission 不是 SSS');
  mark('secondRoughness/F82/coat吸收变暗/体积散射/bentNormal', 'gltf->all', 'dropped', 'glTF 无此五瓣信息,目标格式取默认值,不编造');
  const emissive = rgb('emissiveFactor', g.emissiveFactor, [0, 0, 0]);
  const emissiveStrength = g.emissiveStrength ?? 1;
  const thicknessNm = g.iridescenceThicknessMaximum ?? 400;
  const filament = {
    baseColor, metallic, perceptualRoughness: Math.max(roughness, 0.089),
    reflectance: clamp(reflectanceFromF0(mean3(f0) / Math.max(specularFactor, 1e-6)), 0, 1),
    specularColor: f0, specularFactor,
    clearCoat: saturate(g.clearcoatFactor ?? 0), clearCoatRoughness: saturate(g.clearcoatRoughnessFactor ?? 0),
    sheenColor, sheenRoughness: saturate(g.sheenRoughnessFactor ?? 0),
    anisotropy: filamentAniso, iridescence: saturate(g.iridescenceFactor ?? 0),
    iridescenceThicknessNm: thicknessNm, iridescenceIor: g.iridescenceIor ?? 1.3,
    transmission: saturate(g.transmissionFactor ?? 0), ior,
    thickness: g.thicknessFactor ?? 0,
    attenuationColor: rgb('attenuationColor', g.attenuationColor, [1, 1, 1]),
    attenuationDistance: g.attenuationDistance ?? Infinity,
    diffuseTransmission: saturate(g.diffuseTransmissionFactor ?? 0),
    diffuseTransmissionColor: rgb('diffuseTransmissionColorFactor', g.diffuseTransmissionColorFactor, [1, 1, 1]),
    emissive: emissive.map(c => c * emissiveStrength),
    normalScale: g.normalScale ?? 1, occlusionStrength: g.occlusionStrength ?? 1,
  };
  const fuzzWeight = Math.max(...sheenColor);
  const openpbr = {
    base_color: baseColor, base_metalness: metallic, base_diffuse_roughness: 0,
    specular_roughness: roughness, specular_roughness_anisotropy: openPBRAniso,
    specular_ior: ior === 0 ? 1.5 : ior, specular_weight: specularFactor,
    specular_color: specularColor.map(saturate),
    coat_weight: saturate(g.clearcoatFactor ?? 0), coat_roughness: saturate(g.clearcoatRoughnessFactor ?? 0),
    coat_color: [1, 1, 1], coat_ior: 1.5, coat_darkening: 0,
    fuzz_weight: fuzzWeight,
    fuzz_color: fuzzWeight > 0 ? sheenColor.map(c => saturate(c / fuzzWeight)) : [1, 1, 1],
    fuzz_roughness: saturate(g.sheenRoughnessFactor ?? 0),
    thin_film_weight: saturate(g.iridescenceFactor ?? 0),
    thin_film_thickness: thicknessNm / 1000, thin_film_ior: g.iridescenceIor ?? 1.3,
    transmission_weight: saturate(g.transmissionFactor ?? 0),
    transmission_color: rgb('attenuationColor', g.attenuationColor, [1, 1, 1]),
    transmission_depth: g.thicknessFactor ?? 0,
    transmission_dispersion_abbe_number: (g.dispersion ?? 0) > 0 ? 20 / g.dispersion : 20,
    transmission_dispersion_scale: (g.dispersion ?? 0) > 0 ? 1 : 0,
    emission_color: emissive, emission_luminance: emissiveStrength,
    geometry_opacity: 1, geometry_thin_walled: false,
  };
  const sheenStrength = Math.max(...sheenColor);
  const three = {
    color: baseColor, metalness: metallic, roughness,
    emissive, emissiveIntensity: emissiveStrength,
    normalScale: g.normalScale ?? 1, aoMapIntensity: g.occlusionStrength ?? 1,
    ior: Math.min(Math.max(ior === 0 ? 1.5 : ior, 1), 2.333),
    specularIntensity: specularFactor, specularColor: specularColor.map(saturate),
    clearcoat: saturate(g.clearcoatFactor ?? 0), clearcoatRoughness: saturate(g.clearcoatRoughnessFactor ?? 0),
    sheen: sheenStrength,
    sheenColor: sheenStrength > 0 ? sheenColor.map(c => saturate(c / sheenStrength)) : [0, 0, 0],
    sheenRoughness: saturate(g.sheenRoughnessFactor ?? 0),
    anisotropy: anisoStrength, anisotropyRotation: anisoRotation,
    iridescence: saturate(g.iridescenceFactor ?? 0), iridescenceIOR: g.iridescenceIor ?? 1.3,
    iridescenceThicknessRange: [g.iridescenceThicknessMinimum ?? 100, thicknessNm],
    transmission: saturate(g.transmissionFactor ?? 0), thickness: g.thicknessFactor ?? 0,
    attenuationColor: rgb('attenuationColor', g.attenuationColor, [1, 1, 1]),
    attenuationDistance: g.attenuationDistance ?? Infinity,
    dispersion: g.dispersion ?? 0,
  };
  return { filament, openpbr, three, lossy };
}

// Three → glTF(往返用;Three 独有瓣丢弃明示)
const THREE_KEYS = new Set(['color', 'metalness', 'roughness', 'emissive', 'emissiveIntensity',
  'normalScale', 'aoMapIntensity', 'ior', 'specularIntensity', 'specularColor',
  'clearcoat', 'clearcoatRoughness', 'sheen', 'sheenColor', 'sheenRoughness',
  'anisotropy', 'anisotropyRotation', 'iridescence', 'iridescenceIOR',
  'iridescenceThicknessRange', 'transmission', 'thickness', 'attenuationColor',
  'attenuationDistance', 'dispersion', 'diffuseRoughness', 'retroreflectivity']);
export function mapThreeToGltf(t = {}) {
  for (const k of Object.keys(t))
    if (!THREE_KEYS.has(k)) throw new TypeError(`unknown Three material field ${k}:不静默吞,先登记映射`);
  const lossy = [];
  if ((t.diffuseRoughness ?? 0) > 0) lossy.push({ field: 'diffuseRoughness', target: 'gltf', severity: 'dropped', reason: 'glTF 无 EON,退 Lambert' });
  if ((t.retroreflectivity ?? 0) > 0) lossy.push({ field: 'retroreflectivity', target: 'gltf', severity: 'approx', reason: 'glTF retroreflection 是 RC 扩展,字段未定版' });
  const sheenW = saturate(t.sheen ?? 0);
  const sheenCol = rgb('sheenColor', t.sheenColor, [0, 0, 0]);
  return {
    gltf: {
      baseColorFactor: rgb('color', t.color, [1, 1, 1]),
      metallicFactor: saturate(t.metalness ?? 0), roughnessFactor: saturate(t.roughness ?? 1),
      emissiveFactor: rgb('emissive', t.emissive, [0, 0, 0]), emissiveStrength: t.emissiveIntensity ?? 1,
      normalScale: t.normalScale ?? 1, occlusionStrength: t.aoMapIntensity ?? 1,
      ior: t.ior ?? 1.5, specularFactor: saturate(t.specularIntensity ?? 1),
      specularColorFactor: rgb('specularColor', t.specularColor, [1, 1, 1]),
      clearcoatFactor: saturate(t.clearcoat ?? 0), clearcoatRoughnessFactor: saturate(t.clearcoatRoughness ?? 0),
      sheenColorFactor: sheenCol.map(c => saturate(c) * sheenW),
      sheenRoughnessFactor: saturate(t.sheenRoughness ?? 0),
      anisotropyStrength: saturate(t.anisotropy ?? 0), anisotropyRotation: t.anisotropyRotation ?? 0,
      iridescenceFactor: saturate(t.iridescence ?? 0), iridescenceIor: t.iridescenceIOR ?? 1.3,
      iridescenceThicknessMinimum: t.iridescenceThicknessRange?.[0] ?? 100,
      iridescenceThicknessMaximum: t.iridescenceThicknessRange?.[1] ?? 400,
      transmissionFactor: saturate(t.transmission ?? 0), thicknessFactor: t.thickness ?? 0,
      attenuationColor: rgb('attenuationColor', t.attenuationColor, [1, 1, 1]),
      attenuationDistance: t.attenuationDistance ?? Infinity,
      dispersion: t.dispersion ?? 0,
    },
    lossy,
  };
}

// ---- 白炉判据 @bound ----
// 白炉:均匀白光入射,出射/入射方向反照率 <=1+tol(不超能);
// 白材质(albedo/f0=1)还应 >=1-tol(不丢能)。反射侧用 filament 核
// furnaceIntegral(MIS 采样);透射/漫透射须联合账,单验反射不算过。
export function whiteFurnaceAudit(params = {}, { NoV = 1, samples = 16384, tol = 0.02, white = false } = {}) {
  const albedo = furnaceIntegral(params, { NoV, samples });
  const over = albedo.some(c => c > 1 + tol);
  const under = white && albedo.some(c => c < 1 - Math.max(tol, 0.05));
  return { albedo, NoV, pass: !over && !under, over, under,
    note: '只验反射侧;transmission/diffuseTransmission/SSS 须联合白炉(正+背)才算闭合' };
}

// ---- 逐瓣开关能量签名 @bound(确定性积分/解析份额,数值可复现) ----
// 每行:同一场景开/关一瓣的方向反照率(均值 RGB)差。delta≈0 的瓣
// (anisotropy/normal/secondRoughness/iridescence)是形状瓣:能量守恒、
// 分布变,签名看峰值/方向不看总量——这正是它们不能靠调亮度冒充的原因。
const radicalInverse2 = i => { let f = 0.5, r = 0; while (i > 0) { r += f * (i & 1); i >>= 1; f *= 0.5; } return r; };
function furnaceUnified(params, NoV, N = 16384) {
  const V = [Math.sqrt(Math.max(0, 1 - NoV * NoV)), 0, NoV];
  const s = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const u1 = (i + 0.5) / N, u2 = radicalInverse2(i);
    const r = Math.sqrt(u1), phi = 2 * PI * u2;
    const L = [r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(Math.max(0, 1 - u1))];
    let H = [L[0] + V[0], L[1] + V[1], L[2] + V[2]];
    const hl = Math.hypot(...H); H = H.map(x => x / hl);
    const f = evaluateUnifiedBRDF(params, {
      NoV, NoL: L[2], NoH: H[2], LoH: L[0] * H[0] + L[1] * H[1] + L[2] * H[2],
      ToH: H[0], BoH: H[1], ToV: V[0], BoV: 0, ToL: L[0], BoL: L[1],
    });
    for (let c = 0; c < 3; c++) s[c] += f.total[c] * PI / N;
  }
  return s;
}
export function lobeEnergySignatures() {
  const rows = [];
  const uni = (lobe, scenario, NoV, on, off, note) => {
    const a = mean3(furnaceUnified(on, NoV)), b = mean3(furnaceUnified(off, NoV));
    rows.push({ lobe, scenario, NoV, on: a, off: b, delta: a - b, method: 'furnace-unified', note });
  };
  const fil = (lobe, scenario, NoV, on, off, note) => {
    const a = mean3(furnaceIntegral(on, { NoV, samples: 16384 }));
    const b = mean3(furnaceIntegral(off, { NoV, samples: 16384 }));
    rows.push({ lobe, scenario, NoV, on: a, off: b, delta: a - b, method: 'furnace-filament', note });
  };
  const ana = (lobe, scenario, on, off, note) =>
    rows.push({ lobe, scenario, NoV: null, on, off, delta: on - off, method: 'analytic-share', note });
  uni('lambert', '电介质 albedo0.8 rough0.6,关=albedo0', 1,
    { baseColor: [0.8, 0.8, 0.8], perceptualRoughness: 0.6 },
    { baseColor: [0, 0, 0], perceptualRoughness: 0.6 }, 'delta=diffuse 份额(界面分账后)');
  uni('eon', '粉体 albedo0.5 σ0.9 rough0.9 正入射,关=EON off 退 Lambert', 1,
    { baseColor: [0.5, 0.5, 0.5], perceptualRoughness: 0.9, diffuseRoughness: 0.9 },
    { baseColor: [0.5, 0.5, 0.5], perceptualRoughness: 0.9, diffuseRoughness: 0.9, eon: false },
    'delta 为负=正面变暗;掠射(NoV0.15)差收窄到约 -0.01 追回,白 albedo 时两边都≈1 看不见签名');
  uni('ggx', '白金属 rough0.35,关=f0 归零(base0)', 1,
    { baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 0.35 },
    { baseColor: [0, 0, 0], metallic: 1, perceptualRoughness: 0.35 }, 'delta=镜面总份额(含回收)');
  uni('multiscatter', '白金属 rough1.0,关=multiscatter off', 1,
    { baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 1 },
    { baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 1, multiscatter: false },
    '关掉只剩约三成=粗糙金属发灰的账');
  uni('metal-f82', '铜 base[.95,.64,.54] edge[.85,.65,.55] rough0.3 82°附近,关=F82 off', 0.14,
    { baseColor: [0.95, 0.64, 0.54], metallic: 1, perceptualRoughness: 0.3, edgeColor: [0.85, 0.65, 0.55] },
    { baseColor: [0.95, 0.64, 0.54], metallic: 1, perceptualRoughness: 0.3, edgeColor: [0.85, 0.65, 0.55], f82: false },
    'delta 为负=F82 凹陷(边缘比 Schlick 暗),量级小但近景可读');
  uni('clearcoat', 'base0.5 rough0.6+coat1/coatRough0.25 掠射(darkening 关,glTF 口径),关=coat0', 0.15,
    { baseColor: [0.5, 0.5, 0.5], perceptualRoughness: 0.6, clearCoat: 1, clearCoatRoughness: 0.25, coatDarkening: 0 },
    { baseColor: [0.5, 0.5, 0.5], perceptualRoughness: 0.6 },
    '掠射 delta 为正=罩光 Fresnel 项;正入射净 delta≈-0.01(coat 份额大半从 base 衰减扣回);开 OpenPBR darkening 另有强变暗');
  uni('sheen', '近黑底+sheen[.8,.2,.2] rough0.5 掠射,关=sheen0', 0.15,
    { baseColor: [0.05, 0.05, 0.05], perceptualRoughness: 0.8, sheenColor: [0.8, 0.2, 0.2], sheenRoughness: 0.5 },
    { baseColor: [0.05, 0.05, 0.05], perceptualRoughness: 0.8 }, 'delta 集中在掠射 rim,正入射≈0');
  uni('anisotropy', '白金属 rough0.35 aniso0.85,关=aniso0', 0.7,
    { baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 0.35, anisotropy: 0.85, tangentField: 'declared' },
    { baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 0.35 },
    '理想守恒形状瓣;统一核 aniso 多重散射用等效各向同性 α 近似,实测丢约 3%(签名带此近似账)');
  fil('iridescence', '电介质 rough0.3 薄膜400nm,关=iridescence0', 0.5,
    { baseColor: [0.5, 0.5, 0.5], perceptualRoughness: 0.3, iridescence: 1, iridescenceThicknessNm: 400 },
    { baseColor: [0.5, 0.5, 0.5], perceptualRoughness: 0.3 },
    '均值 delta≈0:能量在波长间重分配(颜色漂移),逐通道差才是签名');
  fil('transmission', '白电介质 rough0.9 transmission0.9,关=transmission0(只看反射侧)', 1,
    { baseColor: [1, 1, 1], perceptualRoughness: 0.9, transmission: 0.9 },
    { baseColor: [1, 1, 1], perceptualRoughness: 0.9 },
    '反射侧 delta 为负=份额拆给透射;联合白炉须加透射出射');
  ana('volume', 'attenuationColor[.9,.5,.2] thickness=attenuationDistance,T=颜色^(d/λ) 均值',
    mean3([0.9, 0.5, 0.2]), 1, 'delta 为负=体积吸收真丢能,厚度翻倍指数加深');
  ana('diffuse-transmission', 'dt0.6 白色薄片背光出射份额 dt·color(正面 diffuse 同步扣 0.6)',
    0.6, 0, '正/背联合账:正面少 0.6 份额、背面多 0.6,不造能');
  fil('sss', '白电介质 rough0.9 wrap0.5,关=wrap0(含背面透入份额)', 1,
    { baseColor: [1, 1, 1], perceptualRoughness: 0.9, wrap: 0.5 },
    { baseColor: [1, 1, 1], perceptualRoughness: 0.9 },
    'wrap 总量近守恒,签名是终结线越过背面;真 BSSRDF 另有横向扩散');
  uni('specular', '电介质 rough0.3 specularFactor1,关=specularFactor0', 0.5,
    { baseColor: [0.5, 0.5, 0.5], perceptualRoughness: 0.3, specularFactor: 1 },
    { baseColor: [0.5, 0.5, 0.5], perceptualRoughness: 0.3, specularFactor: 0 },
    '关掉=纯 diffuse,份额回 diffuse 分账');
  ana('emissive', 'emissive[1,0.5,0.2]×strength3 均值(源项,不进反射白炉)',
    mean3([3, 1.5, 0.6]), 0, 'delta>1 合法:源项靠 tone mapping 滚降,不是超能');
  ana('occlusion', '间接光份额 albedo0.8×ao0.4,关=ao1(只扣间接项)',
    0.8 * 0.4, 0.8, 'delta 为负只作用于间接项,直射项不动');
  ana('normal', '法线扰动 30°:总量守恒,高光峰方向移 30°(bent normal 改间接采样方向)',
    1, 1, 'delta=0 形状瓣:签名是方向不是总量');
  uni('second-roughness', '白金属 rough0.25+second0.9/w0.4,关=无第二瓣', 1,
    { baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 0.25, secondRoughness: 0.9, secondRoughnessWeight: 0.4 },
    { baseColor: [1, 1, 1], metallic: 1, perceptualRoughness: 0.25 },
    'delta≈0(双瓣各自回收):签名是雾裙形状,不是总量');
  return rows;
}
export { evaluateFilamentBRDF };
