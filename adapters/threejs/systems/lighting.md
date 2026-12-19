# lighting @bound

> 参考实现（可移植）：理论/参数见 spec/render-systems.md §1，本文件只留 Three.js 用法与验证记录。
来源: 用户判定"提升光照系统,阴影系统"(fresh3 v7); 评审短板主体剪影化/阴影发飘
精确度: @bound 参数有界(独立评审待定)

## 三件
1. **makeLightingRig** 三点布光 key(带影)/fill 半球/rim 轮廓 + 主体 accent spot
   (相机侧打主体正面治剪影化, decay=2 物理衰减, intensity=candela 量级,
   candelaFor(照度单位,距离) 可复算)。预设 nightCamp/dawnSnow/day/dusk。
   强度锚点: 太阳 3.4 单位≈90000lx(1 单位≈26500lx, 与 filament EV 同口径);
   月光为 artistic 抬升非物理真实, 已标注。
2. **fitShadow** 阴影紧框标定: 主体区中心+半径定 ortho 框, texelSize=2r/mapSize
   可复算审计, normalBias=1.5 texel, bias=-0.0002。enableShadows 默认 PCFSoft
   (radius 在 PCFSoft 下无效, 柔边靠 texel 密度)。
3. **contactShadow/addContactShadows** 径向渐变接触影贴片治接地发飘,
   与 post-system 顶点 AO 互补; 无方向性, opacity .32-.5 克制。

## 用法
```js
import {makeLightingRig, makeEnvIBL, addContactShadows, enableShadows} from '.../adapters/threejs/systems/lighting.js';
// IBL 必须接入: 传 scene 自动 apply, 或手动 .apply(scene); 漏 apply 静默无环境光(AB5 发暗根因)
makeEnvIBL(THREE, renderer, 'dusk', {sunDir: moonDir.toArray(), intensity: .7, scene});
enableShadows(THREE, renderer);
const rig = makeLightingRig(THREE, scene, 'nightCamp', {
  sunDir: moonDir.toArray(), target:[0,0,0],
  accentFrom:[6,7,16], accentTarget:[-2,1.2,4],       // 主体正面补光
  shadow:{center:[0,0,0], radius:26, mapSize:2048}}); // texel 2.5cm
addContactShadows(THREE, scene, [{x:-4,z:6,radius:2.2,opacity:.45}]);
```
失败模式: accent 过强洗掉夜景(看诊断帧主体/背景比); shadow radius 过大 texel 粗阴影糊,
过小主体出框无影; 接触影与方向影叠加过黑。
诚实边界: 无真 CSM 级联(three addons 无 CSM, 双光源分层重复计光);
紧框+接触影是主体区 <120m 尺度的实用替代, 远景靠雾/接触 AO。

## 2026-12-16 升级
- **makeEnvIBL**（P1 环境光主推）程序化 equirect(天空梯度+太阳盘+地平暗带+地面反弹)→PMREM,
  预设 dawn/day/dusk/reef/night; 治金属无环境=纯黑, 暗带给反射明暗交界。
  helpers/envmap-darkband 已降棚拍窗条专用档(固定 9 窗条+5 暗带,太阳位不可调),仅产品棚拍用。
- **EV 曝光** exposureFromEV100/applyEVExposure(+1EV 减半, EV12=1.0 锚),
  EV_ANCHORS 场景锚表(dawnPond 11.7/underwaterReef 11.8)。
- **方向接触影**（P1 合并）主实现 systems/contact-patch makeContactPatch/
  addContactPatches(bbox 投影扫掠);contactShadowDirectional/
  addDirectionalContactShadows 降 deprecated 兼容转发(几何改走扫掠;
  2026-12-19 默认合并单 draw,返回 [mergedMesh],name 不变,
  userData.shadowOffsets 与 spots 同序、shadowOffset=首个,
  {merged:false} 回逐件旧行为)。无光向接地压暗仍用径向 contactShadow。
- **auditLightBudget** key/fill/rim/ibl 占比审计, fill+ibl>0.85key 洗白警告。
- 新预设 pondDawn(暖晨阳+青绿 fill+粉 rim)/underwater(顶光青+深蓝+粉 rim)。
- 单测 tests/water-lighting.test.mjs 38/38(含旧 candelaFor 不回归)。

- **2026-12-17 AB5 发暗复盘**: makeEnvIBL 加 scene 选项自动 apply
  (+applied 标志可审计); accent 强度改 max(预设, accentIlluminance*d^2)
  距离标定(E 起始 0.4-0.8 单位 tuned)。物理推导链与分时段亮度门
  见 spec/color-and-light.md §13(范围/公式不定死值)。
- **2026-12-17 accent 地板 no-op 修复**: 旧 max(预设, E*d^2) 使显式
  调低 accentIlluminance 完全无效。现三路:`accentIntensity` 显式传值
  直接覆盖 candela(优先);`accentIlluminance` 显式传值精确 I=E*d^2
  不设地板(调低/调 0 如实生效);两者皆 null(默认)保持旧地板
  max(预设, 0.55*d^2) 兼容。显式值须有限 ≥0,否则 RangeError。
  rig 返回 `accentInfo{intensity,dist,source}` 可审计(source=
  accentIntensity/accentIlluminance/default-floor,无 accent 时为 null)。
  单测 tests/water-lighting.test.mjs 覆盖三路+旧默认不变。
