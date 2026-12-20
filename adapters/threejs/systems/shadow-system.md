# shadow-system @bound

> 参考实现（可移植）：理论/参数见 spec/render-systems.md §4，本文件只留 Three.js 用法与验证记录。
来源: lighting 紧框后仍等宽硬边(PCFSoft 固定核、radius 无效, r160 源码核实);
径向接触影无方向性。纯函数核 node 单测 60/60(tests/shadow.test.mjs),
THREE 注入。独立评审待定。

## 选型声明: PCSS, 不选 VSM
VSM 的 shadow.radius/blurSamples 在 three 里可用, 但漏光穿薄几何、caster
须同时 receive, 风格化场景漏光比硬边更显假。PCSS 只多采样深度图:
blocker search 平均遮挡深度 -> penumbra 半径 -> 变半径 PCF,
接触处锐利、远离遮挡处柔和, 这是硬边 PCF 给不了的层次。

## 三件
1. **PCSS 注入** `enablePCSSShadows` + `calibrateDirectionalShadow` +
   `applyPCSS/applyPCSSToScene`: onBeforeCompile 把
   shadowmap_pars_fragment 的 getShadow 改名保留、追加同签名 PCSS 实现
   (黄金角螺旋采样, blocker 12 + filter 16 tap 默认, hash 旋转防环带,
   无 blocker 早退全亮)。链式保留已有 onBeforeCompile, 可与
   filament-system 叠加; customProgramCacheKey 带 tap 数。
   约束: shadowMap.type 须 PCFShadowMap(Basic 亦可), **禁 VSM**
   (深度打包是分布矩, 与 unpackRGBAToDepth 不兼容);
   shadow.radius 语义变更为 penumbra 倍率(clamp .25..4, 标定值=1),
   按 PCF 语义调过 radius 的场景迁移须重置。
   标定按方向光 ortho 线性深度推导; spot 深度非线性只保证单调变软;
   point 光走 getPointShadow 未改, 无 PCSS。
2. **方向性接触影贴片** `makeContactPatch/addContactPatches`
   （P1 主实现抽 systems/contact-patch.js，本文件转发导出旧路径不变；
   lighting.contactShadowDirectional 同轮降 deprecated 转发）:
   按物件 bbox + toLight 投影扫掠出拉长贴片(顶面平移
   height*horiz/ly, 长宽含 penumbra 扩散), 头部基座浓、尾部淡
   (contactPatchAlpha 纯函数), 非径向圆斑。低角度光拉长封顶
   maxStretch(返回值 capped 声明截断)。opacity .3-.55 与真影叠加
   防双黑。color 色偏已生效(2026-12-19 修:白贴图+合并版顶点
   烘 linear 色;色偏替代纯黑会使贴片变亮,亮色偏 opacity
   宜 +0.05~0.07 补偿压暗,见 systems/contact-patch.md)。
   与 lighting.contactShadow 分工: 径向版留给无明确光向的接地压暗,
   有光向一律用本贴片。新代码 import systems/contact-patch.js。
   addContactPatches 默认合并单 draw(2026-12-19,merged:false 逐件;
   mergedContactPatchGeometry/makeMergedContactPatches 同经本文件
   转发),量测见 systems/contact-patch.md。
3. **半径标定** `shadowCalibration` + 纯函数:
   texelWorld=extent/mapSize; penumbra 全宽=2*gap*tan(theta/2);
   半径 texel=半宽/texelWorld; normalBias=1.5 texel;
   bias=-0.5*texel/depthRange; blocker eps=texel/depthRange。
   光源角直径 LIGHT_ANGULAR: sun .0093/moon .0090 真实值
   (gap 5m penumbra 仅 4.6cm, 风格化不可读), stylized .05 默认,
   soft .12; 有限光源用 angularDiameter(尺寸,距离)=2atan(s/2d)。
   maxRadius 由 maxGapWorld 推导并封顶 40 texel(perf 与长影截断声明)。

## 用法
```js
import {enablePCSSShadows,calibrateDirectionalShadow,applyPCSSToScene,
        addContactPatches,LIGHT_ANGULAR} from '.../adapters/threejs/systems/shadow-system.js';
enablePCSSShadows(THREE,renderer);
const cal=calibrateDirectionalShadow(rig.key,{center:[0,0,0],radius:30,
  mapSize:2048,angular:LIGHT_ANGULAR.stylized,maxGapWorld:18});
// cal.texelWorld/maxRadiusTexels 可审计; cast/receive 按场景标
applyPCSSToScene(THREE,scene,cal);
addContactPatches(THREE,scene,[{bbox:{min:[-2,0,-1],max:[2,3,1]},
  toLight:sunDir,groundY:0,opacity:.42}]);
```

## 验证(check/bypass, SwiftShader)
- 对照场景 validation/shadow-system-check（未随包）: 同场景悬浮箱(gap 大)+贴地箱,
  PCSS 影边过渡中位 4px/max 16px, PCFSoft bypass 中位 1px;
  悬浮箱宽柔边、贴地箱锐边同帧可见(变半径成立, 非等宽模糊)。
- 应用 validation/versus3/ice-cathedral-skill2（未随包）: 见该目录 declare.md
  (压曝+PCSS 自阴影+水面方向性贴片, 指标对照原版/skill 版)。
失败模式: angular 过大影糊成雾(maxRadius 封顶兜底); blocker 搜索圈
=maxRadius, 圈外遮挡不计平均深度, 极端长影 penumbra 被截断;
SwiftShader 下 tap 成本显著(冰教堂 960x600 单帧截图等待 ~70s 量级,
真实 GPU 帧时间 UNVERIFIED), 移动端建议 blocker 8/filter 12 起步。
