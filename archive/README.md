# 退役归档（2026-12-17，P0 资产退役）

本目录只存退役件原文证据，**不参与路由、不被代码 import**（退役前已 grep
确认 adapters/tests/tools 无代码 import 被退役件，仅注释/文档引用）。
新工作一律用替代件；查历史分数/参数时来此读原文。

| 归档件 | 退役理由 | 替代件 |
|---|---|---|
| archive/materials/presets/grass-tuft.{js,md} | 锥簇=深色尖刺重复感,已被 Bezier 叶 grass-system 取代 | systems/grass-system(大面积)+forms/grass-clump(近景簇) |
| archive/helpers/three-light.{js,md} | 固定三光无 accent/EV 标定/预算审计,已被 lighting 取代 | systems/lighting |
| archive/materials/presets/metal.{js,md} | 标量预设无程序化贴图/tile 标定,32 类路由已覆盖 | materials/material-router metal 类+systems/filament-system f0 查表+systems/lighting makeEnvIBL(envmap-darkband 已降棚拍窗条专用档) |
| archive/materials/presets/stone.{js,md} | canvas 噪点单图无层理/节理同源派生,路由 stone 类已覆盖 | materials/material-router stone 类+forms/rock+building-material stoneBase |
| archive/materials/presets/wood.{js,md} | canvas 木纹单图无 rough/normal/AO 同源,路由 wood 类已覆盖 | materials/material-router wood 类+building-material woodBeam |
| archive/materials/presets/glass.{js,md} | opacity 近似无折射/厚度衰减,真透射系统已覆盖 | systems/transparent-system(真透射)+building-material glassWindow(建筑窗) |
| archive/materials/presets/vegetation.{js,md} | 叶卡标量材质已被植被形体系+leaf 类覆盖;bambooGeo 先迁出再退役 | systems/vegetation-system(bambooGeo 已迁入保留导出)+materials/material-router leaf 类 |
| （已移出包）tech-detail-preview.png、tech-detail-pcb-closeup.png | 预览图非路由资产，2026-12-17 移出技能包至包外 evidence-archive/worldforge-package/，包内 0 图 | systems/tech-detail-system |

注：detail/vegetation.js 未退役，改名 detail/vegetation-audit.js
（审计/判据件，与 systems/vegetation-system 生成件分名防混）。
materials/presets/ 仅保留 water / water-curtain 两件在役。

## P1 降格登记（2026-12-17，不删出包、降出主路由，可回滚）

降格件仍在 adapters/ 原位、代码与导出不变（接触影除外，见合并行），
只是不再进主路由；回滚 = 恢复 asset-index/SKILL 路由行与各 .md 定位行。

| 降格件 | 降格理由（证据） | 主推替代件 | 保留档位 |
|---|---|---|---|
| helpers/gradient-sky | 纯四段渐变+太阳盘，无云/星/银河/月盘/预设；skybox.md 明记「替代 gradient-sky 纯色带壳」，且 sunDir 与 lighting 同源 | systems/skybox | 极简档：低预算/背景大半被遮 |
| materials/presets/water | 与 helpers/reflector 同源同分（水 4.0，cand/material-hero），本体=reflector+tint 固定参数罐装组合（512/clipBias .003/opacity .42），无波浪扰动（旧 .md「涟漪环」与代码不符，已修正）、无 Fresnel/Beer/泡沫/岸线 | 一般水面 systems/water-system（四场，盲评 bell 3.2→3.8/abyss 3.5→3.9）；真倒影 helpers/reflector（@exact 原语，自叠 tint/扰动） | 开箱双层近似：远景/快速原型 |
| helpers/envmap-darkband | 固定 9 窗条+5 暗带+固定太阳盘，无预设、太阳位不可调（自家失败模式「须与场景光向大致一致」却无参数）、只回贴图须自做 PMREM；makeEnvIBL 5 预设+sunDir 同源+地平暗带+PMREM 直出 | systems/lighting makeEnvIBL | 棚拍窗条专用档：产品/金属玻璃要窗条反射结构 |
| systems/lighting contactShadowDirectional/addDirectionalContactShadows（双实现合并） | 径向纹理拉长+0.55·height 近似偏移，无单测；shadow-system 版 bbox 投影扫掠+penumbra 扩散+拉长封顶 capped 声明+纯函数核单测 tests/shadow.test.mjs | systems/contact-patch makeContactPatch/addContactPatches（唯一主实现，新抽文件断 lighting↔shadow-system 循环 import；shadow-system 转发导出保旧路径） | deprecated 兼容转发：签名/name/userData.shadowOffset 不变，几何改走扫掠 |
