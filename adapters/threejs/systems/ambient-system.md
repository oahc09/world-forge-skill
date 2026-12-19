# ambient-system @approx 环境光系统层

> 参考实现（可移植）：理论/参数见 spec/render-systems.md §3，本文件只留 Three.js 用法与验证记录。

病灶: 全场统一 `envMapIntensity=1` + HemisphereLight 再叠一份 = 双份环境光,
粗糙漫反射面(草地/墙面)洗成荧光平色, 阴影侧与受光侧同亮。
`ambient-system.js` + 纯函数核单测 `ambient-system.test.mjs` 13/13, THREE 注入。
精确度 @approx: 标定表为单场景(dreamcore-horror-skill2)验证的经验带, 独立评审待定。

## 三件 + 预算纪律

1. **半球多段梯度** `HEMI_PRESETS`(day/overcast/dusk/night/snow):
   五段停靠点(天顶/上空/地平/地面反弹/深地)色+强度, `hemiGradientAt(preset, ny)`
   线性空间 smoothstep 插值。地平段强度峰、地面段带场景主地面色
   (草地反弹偏绿, 阴影侧带环境色而非死灰)。
   - `makeHemiEnv(THREE, renderer, preset, {scale})`: equirect float 数据纹理
     (`hemiEquirectData` 纯函数) PMREM 成 IBL。无场景内容(反射只有梯度),
     与 post-system `sceneCubemapIBL` 二选一为主环境, 不要叠加。
     独立作昼景主环境时 `scale≈2-3`(默认 1 是保守填充量级, 粗糙面会偏暗)。
   - `hemiLightParams(preset)` / `makeHemiLight`: 梯度采样降级为 HemisphereLight
     两色+强度, 不是另编一组色。
2. **IBL 逐材质标定** `ENV_INTENSITY_TABLE` 14 类 + `envIntensityFor({roughness,
   metalness, type})` 连续公式(无类型: 电介质 0.62-0.34r, 金属 1.18-0.38r)。
   地面/植被 0.22-0.24、墙面 0.36、石/瓦 0.42、塑料 0.48、水 1.05、玻璃 1.25、
   金属 0.82-1.30、自发光 0.12。`calibrateEnvIntensity(scene, {base})` 全场遍历
   (类型推断: `userData.ambientType` > 透明 > 强 emissive > 金属度 > 名字关键词 >
   公式; `userData.envIntensityLock` 手工标定不动), 返回 byType/min/max/mean 审计。
3. **环境遮蔽烘焙** `bakeAmbientAO(THREE, scene, opts)`: 顶点因子 =
   高度带(自身 bbox 底部) × 法线天空可见度 × 邻近 bbox 遮蔽(立体角代理 +
   地面接触带 + 檐下带, 概率并集封顶 0.45), 烘进 vertexColors(乘入不覆盖)。
   升级 post-system `bakeContactAO`(只压自身底部): 地面标
   `userData.ambientAO='receive'` 可作接收面(屋墙根/栅栏脚/树下压暗,
   自身高度带自动关), 实例化物件按实例原点乘 instanceColor,
   小件(diag<0.45)不作遮蔽物, 空间网格加速, 已烘几何防重复乘。
   顶点色乘全部光照(含直射)而非只乘间接光, 烘焙按 `applyScale=0.7` 打折。

**预算纪律**: `splitAmbientBudget(total, iblShare)` 环境总量先行分账
(昼景 total 0.35-0.55, 有 env 时 iblShare 0.7-0.85, 半球光只补地面反弹色);
`ambientWashCheck({key, hemi, envMean})` 环境/主光比 >0.30 判洗白(昼景)。

## 用法(顺序重要)
```js
const {splitAmbientBudget, hemiLightParams, bakeAmbientAO, calibrateEnvIntensity}
  = await import(A + 'ambient-system.js');
const budget = splitAmbientBudget(0.5, 0.72);
const hp = hemiLightParams('day');
rig.fill.color.setHex(hp.sky); rig.fill.groundColor.setHex(hp.ground);
rig.fill.intensity = budget.hemi;              // 不再 hemi .55 + env 1.0 双份
terrainMat.userData.ambientType = 'terrain';   // 关键大面显式标类型
terrain.userData.ambientAO = 'receive';        // 地面接收邻近遮蔽
bakeAmbientAO(THREE, scene, { radius: 6 });    // 先烘焙
sceneCubemapIBL(THREE, renderer, scene, {...});// 再捕获(环境含 AO 后场景)
calibrateEnvIntensity(scene, { base: 1 });     // 最后逐材质标定
```

## dreamcore-horror-skill2 验证(2026-12-16, 同构图/同曝光/同固有色, 只换环境光层)
- 审计数: budget hemi 0.55→0.14; env 193 材质 mean 1.0→0.313(min 0.175/max 1.264,
  玻璃/金属保留); wash ratio 0.126(阈 0.30); AO baked 459/occluders 306/
  vertices 146952/meanFactor 0.742。
- 区域均值(960×600 同框): 前景草 #6ec949→#66bf37, 屋边草 #7ed850→#6ec73b,
  屋顶 #927275→#735255(参考采样 #795152), 天空不变 #6db0dd。
- 首轮 meanFactor 0.535 全场压黑(低模角点采样+多部件并集累积)→ 遮蔽封顶/
  小件排除/applyScale/墙面档上调后 0.742, 房屋恢复薰衣草紫且饱和度高于基线。
- 残留短板(诚实): 前景草仍偏荧光平色——直射 key+accent+固有色主导,
  环境光只占其辐照度约一成, 本件只能去掉洗白分量; 下一杠杆在地形固有色/
  accent 锥避开前景/草簇密度, 不在本件范围。
- pixel-assert: 基线 PASS; skill2 FAIL subject 0.987>0.98(代理指标: 草地变深后
  与边框中位色距离普遍 >48, 单色背景估计失效), 已记录 waiver 理由, 不调图迎合门。
  真实 GPU 帧时间 UNVERIFIED(SwiftShader)。

## 失败模式/边界
- 标定表假设 env 辐射为昼景量级(scene.environmentIntensity=1); env 本身偏暗/
  偏亮时用 `base` 全局校正, 不要逐材质改表。
- bbox 遮蔽是立体角近似非射线烘焙; 凹凸细节 AO 靠 pbr-texture aoMap;
  低模盒子只有角点采样, 遮蔽梯度分辨率受几何密度限(地面顶点间距 >2m 时
  接触带欠采样)。
- 与 filament-system specAO/horizon 叠加: 本件压顶点色(全光照), 那件压间接镜面,
  机制不同可共存; 与 post-system bakeContactAO 二选一, 不要双烘。

## AO 进深衰减 + 室内外过渡(2026-12-16 gi-depth 验证)
`depthSkyVisibility/transitionWeight/depthAOFactor/applyDepthAO`:
开口高/宽决定可见度衰减尺度, 近顶暗近地补, 室内强度可 >1 压回半球
漏光, 阈值带 smoothstep + 色温漂移(tint 均值≈1), 区 maxDepth 交接
防双份, 门口地面亮斑 patch。实测室内后墙/檐下墙亮度比 2.91→
ao0.55 1.74→ao0.8 1.05, 室外受光对照 Δ=0。规格见
spec/render-systems.md §9.3, 单测 18/18。

## 檐下连续衰减 heightDecay + 过渡带宽结论(2026-12-16 gi-depth2)
`depthAOFactor` 新增 heightDecay(仰角尺度 gap=ceiling-y 与旧尺度
混合, 与 strength 分账) + zone ceilingHeight。实测墙 low/up
1.108->hd1 1.218, 盲评正面四档同分、hd0.5 起始档; 过渡带宽斜
机位扫 0.15-1.8 差分<=0.002 不可辨, 带宽非感知杠杆取 0.45-0.9。
规格见 spec/render-systems.md §9.4, 单测 19/19。
