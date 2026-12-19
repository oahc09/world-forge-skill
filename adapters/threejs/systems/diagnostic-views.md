# diagnostic-views @approx

> 参考实现（可移植）：十模式表/逐层定位流程/信息丢失签名表见
> spec/diagnostic-views.md，本文件只留 Three.js 用法与验证记录。
> 服务 spec/object-analysis.md §4 关 4 信息保留关：灰模重要形体
> 在最终帧仍可见才 PASS，FAIL 用本件逐层定位、回对应层修。

## API（一句话）
`makeDiagnosticViews(THREE,{scene,camera,renderer?,onSetBloom?})`
返回控制器 `{modes, apply(mode,opts)->restore, restore(), current()}`，
apply 新模式先 restore 旧模式、`apply('final')` 全恢复；或单次
`applyDiagnosticMode(THREE,scene,mode,opts)->restore`（重载
`applyDiagnosticMode(scene,mode,{THREE,...opts})`），restore 幂等
且附 `.mode`/`.info`（approx 账：shader 精确数/标准近似数/
未声明基础色数/隐藏 bloom 数）。模式接受 1–10/`'02'`/key/中文名。
出帧由宿主负责：apply → render 截图 → restore，本件不接管渲染循环。

## 十模式实现
- 01–05 通用：隐藏 bloom 标记、Points/Line/Sprite 与
  `userData.diag='backdrop'` 布景件（`opts.keepBackdrop`
  保留），关 scene.environment 与雾、换诊断背景。
- 01 轮廓：逐 mesh 换 `MeshBasicMaterial` 单色（保留原 side）。
  透明件成实心剪影，只判外形不判最终可见强度。
- 02 灰模：换统一灰 `MeshStandardMaterial`（roughness 1），
  原灯隐藏、临时环境+方向中性光，restore 移除。曝光近似，
  只判形体分层不判光色。
- 03 法线：`MeshNormalMaterial`，view 空间几何法线→RGB；
  法线贴图细节不进（approx 声明）。
- 04 深度：`MeshBasicMaterial` + onBeforeCompile 注入
  `-mvPosition.z` 线性化（近亮远暗），near/far 默认按主体
  包围球距相机范围自动拟合（`opts.near/far` 显式或
  `depthFit=false` 回 camera 值），gamma 预编码抵消 sRGB
  抬白，传 `opts.renderer` 时临时关宿主 tonemapping；
  蒙皮/实例化/morph 的 define 保留；范围外钳制纯白/纯黑。
- 05 基础色：无光照 albedo，取 mesh/material
  `userData.diagBaseColor`（hex/数组）> uniform
  `uBaseColor/uColor/uAlbedo` > `material.color`；
  无声明显品红并计数（信号不是错误），贴图 albedo 须自声明
  平均色（approx）；vertexColors 保留相乘。
- 06/07/08 分量隔离：声明 `uniforms.uDiagMode` 的 ShaderMaterial
  注入 1/2/3 精确选取（GLSL 片段 `DIAGNOSTIC_GLSL` 导出：
  uniformDecl/componentSelect/normalColor/linearDepth）；
  标准材质近似隔离——06 关 scene.environment+envMapIntensity/
  emissiveIntensity/transmission 置零、透射件 diffuse 按
  (1-transmission) 缩放、basic 无光照材质压黑（含直接光
  镜面高光，approx 声明），07 非金属 color 压黑
  （金属 color 是反射染色保留）+关自发光/透射、环境保留，
  08 非透射 mesh 换中性灰卡作透射源（灰卡实心=无透射
  信号，`opts.hideNonTransmissive` 改隐藏）、透射件保留
  color 染色（压黑=透射全黑）+metalness/env/自发光置零。
  原地改属性+精确 restore，诊断期间材质不得并发渲染他场景。
- 09 无辉光：隐藏 `userData.diag='bloom'|'additive'` 标记对象，
  bloom pass 本身靠宿主 `opts.onSetBloom(enabled)` 回调关；
  未传回调只藏标记，info.notes 明说（approx）。
- 10 最终：不改场景，恢复靠 restore 上一模式。

## 纯函数核（单测 106）
`DIAGNOSTIC_MODES` 模式表、`resolveDiagnosticMode`、
`componentMask` 分量掩码、`diagModeUniformValue`、
`normalToRGB`、`linearDepth01`/`viewDistanceFromDepth01`
（解析互逆+透视压缩实证）、`baseColorOf` 声明优先级、
`informationRetentionVerdict`（分母=灰模可见件，空分母
UNVERIFIED 不冒充 PASS）、`localizeInformationLoss`
（geometry/base-color/lighting-components/bloom-dependent/
final-composite 五层定位+fixAt 指回修层）。
fake THREE 覆盖材质替换/side 保留/uDiagMode 注入/bloom 与
backdrop 隐藏/深度注入与自动拟合/未声明品红/restore 精确
幂等/控制器切换与 info 附带。

## 边界（approx，不冒充 RenderDoc 级）
- 标准材质分量隔离是关环境/压 diffuse 的近似，不是逐光源逐
  BRDF 分量真值；alpha 透明≠透射；自发光在 06–08 一律排除。
- 01–05 材质替换不保留顶点位移 shader 与自定义 onBeforeCompile
  注入（位移形体在诊断帧会回未位移形，须声明）；Points/Line/
  Sprite 默认隐藏（`opts.keepNonMesh` 保留则不诊断）。
- 实渲验证（2026-12-17）：玻璃琴 final 场景（透射碗+
  bloom 标记辉光/火焰/尘）+自定义 shader 球四类接入约定
  全覆盖，SwiftShader headless 十帧逐帧核图+像素统计，
  restore 与初始帧像素级一致（平均绝对差 0）。首跑缺陷
  01/02/04/05/06/08 六类已修并补回归（单测 90→106）。
  证据 validation/diag-views-realrender-20261217/（包外，
  含修复前/后拼图与统计）。残留 UNVERIFIED：真 GPU、
  真实 bloom pass（场景无 post 链，onSetBloom 调用已验）、
  蒙皮/实例化/morph 场景、alpha 透明件 08 灰卡信号的
  第二场景复核。
