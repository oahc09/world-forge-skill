# 性能分档规格（Low / Medium / High，引擎无关）

> 定位：核心资产三档参数与场景预算档的**唯一事实源**——三角/draw/
> 阴影/反射/透明/后处理成本表、范围公式、降级顺序、declare 判据。
> 移动带宽账在 spec/mobile-tbdr.md，Pass/帧分账在
> spec/engine-architecture.md，渲染质量杠杆在 spec/render-quality.md，
> LOD 判据生成件 adapters/threejs/systems/lod-system.js。
> 本文件回答「同一场景在低端机上砍什么、砍多少、画质换多少」。
>
> **证据边界**：本机无真 GPU、无移动真机帧时间，全部帧时间
> **UNVERIFIED**；MAGE 真机 **UNVERIFIED**（无资料不编造，见
> spec/engine-adapter.md §6）。SwiftShader 截图墙钟不是帧时间。
> 依据分级每行标注：`physical`=公式/定义推导，`measured`=本包
> 实测（注明出处与口径），`tuned`=起始带待真机标定。范围公式
> 给带不给死值：declare 在带内选值并写明理由，超带须举证。

## 1. 命名映射（资产档 ≠ 预算档，两层分开）

| 资产档（生成件参数） | 场景预算档（declare/perf 门） | 目标设备类（tuned） |
|---|---|---|
| Low | `mobile-low` | 低端移动/背屏，渲染 ≤720p 等效 |
| Medium | `mobile-mid`（旧名 `mobile` 为别名） | 中端移动，渲染 ≤1080p×0.75 等效 |
| High | `desktop`（默认） | 桌面 Web |
| High+（例外声明） | `hero` | 特写/离线帧，须 declare 声明 |

- 资产档是**每件资产的三套参数**（段数/实例密度/贴图边长/开关），
  场景档是**整帧预算顶**。场景选 Medium 预算时，资产默认取
  Medium 参数，hero 物件可声明取 High 参数（预算内对账）。
- perf 门：`tools/first-draft-gate.mjs perf stats.json`，
  tier 枚举 `mobile-low|mobile-mid|mobile|desktop|hero`，
  异常输入（枚举外/负数/非有限/非整数 pass 数）判 INVALID。
- 硬门（声明了就判，超限 OVER 禁交付，Autonomous8）：
  `declaredBudget` 超 declare 自设顶、 `assets[]` bbox
  尺度出标定 0.4–2.5x 或单资产三角超预算顶、
  `camera.clearanceM≤0` 埋坡或 `subjectVisibleFrac`
  低于下限（默认 0.55）。schema 与处置见
  spec/first-draft-protocol.md §5。
- 降级只降采样/密度/分辨率，不降世界真实性（光向、构图、
  价值场、主体剪影不随档位变），与 SKILL.md §3 同纪律。

## 2. 成本模型（先分账，再谈档位）

一帧成本四账，档位表每行只动其中一账，混账是分档失效主因：

```
提交账  draw ≈ Σ_pass 可见 mesh 组数
        pass ∈ {主帧, 每级联影图, 深度预通道, 反射重绘, 探针捕获}
        (physical: 每 pass 重提交一遍可见集)
几何账  tris_submitted ≈ Σ_pass 可见三角 (同上, 影图只付顶点不付片元)
片元账  frag ≈ 渲染像素 × overdraw × 每片元着色成本
        overdraw = 不透明 + alphaTest + 透明 (分开记, mobile-tbdr §4)
带宽账  RT 流量 = Σ 附件 分辨率×格式B/px×(load+store 系数)
        (mobile-tbdr §8, tile 内混合不占外部带宽)
```

实测锚（measured）：合体场景几何提交约 6× mesh 数、per-mesh
draw 系数基线约 3.2、七系统合体 7.4–9.6（render-quality §4.2-4，
SwiftShader renderer.info 口径）；CSM 3 级联使 draw 145→419
（§4.3）。推论：**draw 预算先数 mesh×pass 系数，再谈三角**；
减 draw 的第一杠杆是合并 mesh/减 casters/减 pass，不是减面。

## 3. 场景预算档总表（顶 = perf 门 cap，带 = declare 起始范围）

| 项 | mobile-low (Low) | mobile-mid (Medium) | desktop (High) | hero | 依据 |
|---|---|---|---|---|---|
| 可见三角（主帧） | 150k–300k | 300k–600k | 0.8M–1.5M | ≤2.5M | tuned；顶沿用既有 mobile/desktop/hero，low 顶为 mid 之半 |
| draw call（全 pass） | 60–100 | 100–150 | 200–300 | ≤500 | tuned；AB5 B 版 measured 30–318（§7） |
| 纹理显存 | ≤64MB | ≤96MB | ≤256MB | ≤512MB | tuned；ASTC bpp 换算 physical（mobile-tbdr §7） |
| 渲染像素 | ≤0.92M（720p） | ≤1.6M | ≤3.7M | ≤6.7M | physical 像素数；缩放比 tuned |
| renderScale（相对屏） | 0.6–0.75 | 0.75–0.9 | 0.9–1.0（+DPR 封顶 2） | 1.0 | tuned；像素账 ∝ scale²（physical） |
| 方向影图边长 | 512–1024 | 1024–2048 | 2048（CSM 3×2048） | 2048–4096 | tuned；texel=影框宽/边长（physical），近景 texel 靶 ≤2cm（measured §4.3） |
| 影图级联 | 1（单紧框） | 1–2 | 1 或 CSM 3 | CSM 3–4 | tuned；每级联 +1 遍 caster 提交（physical） |
| PCSS tap（blocker+filter） | 关或 8/12 | 8/12 | 12/16 | 12/16 | tuned（render-quality #9 移动档） |
| 环境反射 | IBL 128²–256² 预计算 | IBL 256² | IBL 256²–512² | 512² | tuned；PMREM 一次捕获摊销 |
| 平面反射/SSR | 关（IBL 回退） | 关或半分辨率 SSR | SSR steps≤48 或 reflector 半分辨率 | 全开 | tuned；反射重绘 ≈ +1 遍场景提交×反射分辨率比（physical） |
| 透明层 overdraw | ≤0.5 | ≤1.0 | ≤2.0 | ≤2.5 | tuned（mobile-tbdr §8 背屏/移动带） |
| 透明物件数（大面积） | ≤2 层 | ≤4 层 | 按 overdraw 账 | 按账 | tuned；lod-system 预设同值 |
| 粒子（GPU 解析） | 关或 ≤500 | ≤2k | ≤10k | 按片元账 | tuned；成本 ∝ 覆盖像素非粒子数（physical） |
| 后处理全屏 pass | ≤3 | ≤5 | ≤8 | ≤12 | tuned（mobile-tbdr §8 全屏 pass 带） |
| bloom | 关或 1/4 分辨率 | 1/4–1/2 分辨率 | 1/2 分辨率 | 1/2 | tuned；成本 ∝ 像素×级数（physical） |
| AO（GTAO/SSAO） | 关（烘焙接触 AO 代替） | 半分辨率 GTAO 或关 | 半分辨率 GTAO | 半分辨率 | tuned；render-quality §4.1 半分辨率实测 |
| DOF/TAA/SSR/SSGI | 关 | 关（TAA 例外须差分验收） | 按 §4.1 决策表 | 按表 | measured 决策（render-quality §4.1/§4.2） |
| MSAA | 2x 或无+FXAA | 4x tile 内 resolve | 4x（HDR RT samples） | 4x | tuned（mobile-tbdr §3 边界） |
| 中间 RT 格式 | RGBA8 直出或 R11G11B10F 单级 | R11G11B10F | HalfFloat | HalfFloat | physical 字节数（mobile-tbdr §6） |
| 各向异性 | ≤4 | ≤8 | ≤16 | 16 | tuned |
| 单贴图边长上限 | 1024 | 2048 | 2048–4096 | 4096 | tuned；显存 = 边长²×bpp×1.33 mip（physical） |

读表纪律：**顶是门、带是起点**。declare 写选值与理由（如
「mobile-low 影图 1024 因影框 40m、texel 3.9cm 超 2cm 靶，
靠接触影补接地」），不许只写档名。超顶 perf 门 OVER，
降级阶梯见 §6；带内选值无对错，只有与画质靶的对账。

## 4. 核心资产三档参数表

每件核心资产须能按档取参；下表是**参数缩放律**（公式/范围），
资产 .md 声明本件实际三档值。缩放因子统一记
`f = {low:0.35–0.5, medium:0.65–0.8, high:1}`（tuned），
密度类参数乘 f、段数类参数乘 √f（面积守恒，physical：
段数 ∝ 边长、三角 ∝ 段数²）。

| 资产族 | Low | Medium | High | 缩放律/依据 |
|---|---|---|---|---|
| 水面 water-system | segments 48–64、glitter 关、泡沫单层 | 64–96、glitter 开 | 96–128 全光学 | 三角 ∝ segments²（physical）；反射走 IBL 不重绘（tuned） |
| 平面倒影 reflector | 关（IBL+水面近似） | 0.5× 分辨率、隔帧更新 | 0.5–1×、逐帧 | 重绘成本 ∝ 分辨率比（physical） |
| 植被 vegetation/grass | 实例数 ×0.35、alphaTest 覆盖收紧、草叶段数减半 | ×0.65 | 全密度 | 实例数 = 面积×密度×f（tuned）；alphaTest 破坏提前拒绝（mobile-tbdr §4） |
| 形体 forms/* | QEM 保留 15–25% | 40–55% | 原始 | 保留比 tuned；QEM 误差屏幕像素判据（engine-kernels，physical） |
| 建筑 forms/building | detail:'low' 瓦行带/十字棂/单片帘/只留水平分层线/材质组折叠，tri 保留 17–31%、draw 10–13/栋（measured，building.md 三档表） | detail:'medium' 瓦宽加倍/帘幕减半/分格缝疏半，tri 保留 54–61%、draw 14–18/栋 | detail:'high'（默认）全构件逐瓦，draw 15–21/栋 | draw ∝ 材质组数（physical）；构建期参数化，运行时 LOD 切不动合并栋（§7 复测） |
| 天空 skybox | 渐变+太阳盘（gradient-sky 降格档）或 fbm 2 倍频 | fbm 3–4 倍频 | 全云层+星空 | 片元成本 ∝ 倍频数×覆盖像素（physical） |
| 光照 lighting/IBL | IBL 128²、accent ≤1、点光 ≤2 | IBL 256²、点光 ≤4 | IBL 256²+、点光按账 | 每点光片元成本 ∝ 覆盖像素（physical） |
| 阴影 shadow/CSM/contact | 单图 512–1024、接触影保留 | 1024–2048 | PCSS 或 CSM 3×2048 | texel 公式（physical）；接触影便宜且接地收益大，三档全开（tuned） |
| 透明 transparent | transmission 关→opacity 近似+条光 | transmission 开、thickness 简化 | 真透射+色散 | transmission 触发场景重绘一遍（physical，three 实现）；Low 声明近似损失 |
| 粒子 particle | 关或单层 ≤500 | 双层 ≤2k | 三层视差全开 | 覆盖像素账（physical） |
| 后处理 post | tonemap+FXAA 合并 1 级 | +bloom 半分辨率 | 全链按决策表 | pass 数顶见 §3（tuned） |
| 机械/科技细节 | 齿数/引脚实例 ×0.5、刻字关 | ×0.8 | 全密度 | 实例化后 draw 不随件数涨（physical），三角随件数涨 |
| 生物 tissue | 毛发壳层 2–4 层、SSS 关 | 4–8 层 | 全层+SSS | 壳层 overdraw ∝ 层数×覆盖（physical） |
| GI gi-system | 关（ambient 分档代替） | 探针网格粗、捕获 simplify+hideSmall | 全探针 | 捕获成本单独记账，perf 门 probeCapture（measured 纪律） |

资产新增纪律：新资产进 catalog 前在 .md 写三档参数或声明
「单档资产 + 适用预算档」；无三档声明的资产默认只许
desktop/hero 场景用（防低端场景误装重资产）。

## 5. LOD 判据（距离 + 屏幕占比 + 迟滞）

生成件 systems/lod-system.js，纯核单测 tests/lod-system.test.mjs。

- 主判据屏占比：`diameterFrac = radius/(distance·tan(fovY/2))`
  （physical）；high ≥0.18、medium ≥0.05、low ≥0.012、以下
  culled（tuned：600px 高画面对应 108/30/7px，7px 以下形体
  不可读）。阈值随场景档收紧：Medium 场景 ×1.6、Low ×2.8
  （tuned，SCENE_TIER_PRESETS）。
- 距离只作上限闸（bands 起始 high≤40m/medium≤90m/low≤220m，
  tuned，按场景半径缩放：bands ∝ 场景半径/100m×上值），
  防远处巨物占高档；纯距离分档禁用。
- 迟滞 h=0.15（tuned）：升档越阈值×1.15、降档跌破×0.85，
  带内保持；逐帧调用传 prevTiers。check：阈值附近往返
  50 帧零切换（单测）；bypass：h=0 退化瞬时判据对照 popping。
- 小件投影闸：占比 <0.04（Medium）/<0.10（Low）不 castShadow
  （tuned）——小件影子小于影图 texel 不可读，却付整遍影图
  提交（physical 提交账）。接触影不受此闸（贴片便宜）。
- 预算估算 lodBudgetPlan：三角保留比 1/0.45/0.18/0（tuned），
  declare 阶段先估后建，超顶先调密度不砍主体。

## 6. 降级阶梯（超顶时按序砍，declare 预声明顺序）

桌面阶梯（既有）：pixelRatio → shadowMapSize → farDetail →
instanceCount → postPasses → heroDetail（最后）。
移动阶梯（TBDR 修正，perf 门 degrade 输出）：pixelRatio →
transparentLayers → shadowMapSize → reflectionScale →
farDetail → instanceCount → postPasses → heroDetail。
理由：透明 overdraw 与反射重绘在 tile GPU 上单位成本高于
几何（mobile-tbdr §4/§8，physical 机制 + tuned 排序）。
每步声明损失与保留项（detail/perf-budget DEGRADE_LADDER 口径）；
砍到 heroDetail 仍超顶 = 场景与档位不匹配，换档或改构图，
不许改预算口径过关。

## 7. 同渲染三档量测（measured，口径与边界）

AB5 B 版光照修复版（light-cal v2）选湖泊/古镇两题，同一场景
代码只换 `?tier=`（lod-system 预设 + renderScale
high 1 / medium 0.85 / low 0.7），960×600 SwiftShader，
renderer.info 三角/draw + target 口径亮度/edge/flat +
diff 对 High 的 MAD/changedFrac（画质损失代理）。
产物：包外研究目录
astra-theory-kb/validation/perf-tiers-20261217/（图 + report.md）。

| 题 | 档 | tri | draw | 像素 | 影图 | perf门 | meanL | edge | flat | MAD vs High | changedFrac | 墙钟ms |
|---|---|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|
| lake | high | 251830 | 128 | 576000 | 2048 | desktop:OK | 0.5593 | 0.1112 | 0.6402 | - | - | 7268 |
| lake | medium | 244666 | 126 | 416160 | 1024 | mobile-mid:TIGHT | 0.5601 | 0.0701 | 0.6257 | 3.0331 | 0.1452 | 4566 |
| lake | low | 175346 | 98 | 282240 | 512 | mobile-low:TIGHT | 0.5648 | 0.0576 | 0.6506 | 5.2345 | 0.2377 | 3224 |
| town | high | 295494 | 318 | 576000 | 2048 | desktop:OVER | 0.4521 | 0.1511 | 0.623 | - | - | 10672 |
| town | medium | 294438 | 312 | 416160 | 1024 | mobile-mid:OVER | 0.4515 | 0.1199 | 0.5909 | 4.0043 | 0.1986 | 8456 |
| town | low | 293982 | 304 | 282240 | 512 | mobile-low:OVER | 0.4512 | 0.1124 | 0.5873 | 5.1738 | 0.2509 | 7104 |

读数（measured）：

- **实例型场景（湖泊）运行时降级成立**：Low 相对 High 三角
  −30%、draw −23%、像素 −51%，perf 门 mobile-low TIGHT
  （draw 98/100 贴顶）；Medium mobile-mid TIGHT（draw 126/150）。
  meanL 三档 0.559/0.560/0.565 守恒，edge 保留 63%/52%
  （renderScale 上采样 + 远树隐藏），MAD 3.0/5.2。
- **合并细节型场景（古镇）运行时降级切不动 draw**：building
  按材质合并为约 20 mesh/栋、每层几何跨整栋（单栋约 31k
  三角实测），逐 mesh LOD 占比恒为整栋尺度，Low 只省
  draw −4%、三角 −0.5%，三档 perf 门全 OVER（draw
  318/312/304 对顶 300/150/100；三角 295k 在 mobile-low
  顶 300k 内）。像素 −51% 与影图 2048→512 是该题仅有的
  运行时杠杆。**结论：分档必须资产构建期参数化**（§4
  building 行：构件/细节密度三档），运行时 LOD 只救实例/
  克隆型场景；building 当前无 detail 档参数，列为资产
  三档化首要缺口。
- **登记小项 B 已修（2026-12-17 同日复测，measured）**：
  forms/building 加构建期 `detail:'low'|'medium'|'high'`
  （默认 high 逐件不变；low 瓦行带/十字棂/单片帘/材质组
  折叠，medium 瓦宽加倍/帘幕减半；细节组关 castShadow；
  单栋 tri 保留 low 17–31%/medium 54–61%，成本表与方法
  见 forms/building.md，单测 tests/building.test.mjs 53/53）。
  古镇同场景只给 building 传 detail=tier 复测（包外
  perf-tiers-20261217/town-detail.html，口径同上）：
  high 295494 tri/318 draw 与上表逐数相等（兼容实证）；
  medium 167474/279、low 69230/217。**三角进档**
  （low=mobile-low 顶 23%、medium=mobile-mid 顶 28%），
  **draw 仍 OVER**（217/100、279/150）：剩 13 栋×12
  材质组 mesh+街面/灯具独立 mesh+影图 caster 提交，
  下一杠杆是场景级跨栋合并/实例化，非单栋参数可解。
- **场景级合并已落地（2026-12-17 同日复测，measured）**：
  systems/scene-merge `mergeStaticScene`——applySceneTier 分档后
  静态冻结，按材质签名（roughness/metalness/emissive/贴图身份/
  透明等全进签名）+ 阴影/排序/层分桶，diffuse 色 bake 进顶点色
  跨栋同桶，透明/实例/shader 跳过审计，restore 可逆。古镇同
  场景同口径（包外 validation/town-merge-20261217/）：low
  draw 217→**36**（mobile-low 顶 36%，perf 门 OVER→OK）、
  medium 279→46（mobile-mid OK）、high 318→59（desktop OK）；
  三角全帧 +80~144（影图剔除粒度粗化，合并三角本身恒等）；
  同机位像素 MAD 0.021/255、变化像素 0.17%，restore 帧逐像素
  还原。顺序纪律：先分档后合并（合并后逐 mesh LOD 失效）；
  大场景桶跨度大时 keyFn 空间分格换剔除粒度。SwiftShader
  提交账实测，真机帧时间仍 UNVERIFIED。
- 透明上限曾误砍 shader 水面主体、留下雾层（亲眼抓获），
  已改为只 cap 无光照叠加层（MeshBasicMaterial）并回归
  锁定；表面透明成本走资产参数不走运行时隐藏。
- 墙钟 high→low 湖泊 7.3→3.2s、古镇 10.7→7.1s，含加载/
  构建且 high 先跑有预热混杂，只作相对代理不作帧时间。

边界：SwiftShader 墙钟含加载/构建，只作同机相对成本代理，
不是帧时间；两题无后处理链（直出 ACES）、无 transmission，
后处理/透射档位成本未被本量测覆盖（§3/§4 该行仍 tuned）；
画质代理是像素差不是感知评分，低档「可接受」须亲眼看图判。

- **2026-12-18 四热点实测补记（measured，SwiftShader 机制对照场
  960×600，同轮内比例可读、绝对 ms ±30% 方差不可靠，真 GPU/
  移动 TBDR UNVERIFIED；证据包外 validation/opt-20261218/perf/）**：
  云 raymarch 为压倒性大头（res1/steps64 约为海洋 N256 三级联
  13×），res0.5+steps32 省约 13×/MAD 0.0017，时序 alpha0.15+
  steps16 再省约 1.9×（分档表见 volumetric-cloud.md）；海洋
  N128 为默认上限、N256 特写档，IFFT pass 公式
  casc×(2×(2+2·log2N)+1)+1 进 draw 账（ocean-gpu.md）；天气
  雾 overdraw 占 medium 帧约 42%，降级先雾层后粒子
  （weather-system §9）；古镇合并 draw −95%/ms −28%，
  **renderScale 0.7 单项 ms −51%（MAD 0.0084）为最大杠杆**，
  关阴影 −57% 但 MAD 0.0154 接地感全失，影图 1024→512 在
  SwiftShader 无收益（真机 TBDR 可能不同，勿写成通用结论），
  构建期 LOD 远栋去细节 tri −23%/MAD 增量约 0.0005（本场
  三角少，真实大三角场景此轴更重要）。组合预算先给云/海洋
  分档，天气/古镇用现成分档+合并。帧计时方法坑见
  pitfalls「gl.finish 假同步」。

### 7.1 Canopy 红杉多机位性能账（2026-12-18，measured）

representation4 红杉 route C v5 同场景五机位（平视/仰视/
逆光/近景/横移序列）+性能分账，960×540 SwiftShader，
证据包外 validation/canopy-20261218/multicam-spec/
（report.md+对照图+逐机位 json），验收定义
spec/object-analysis.md §6.1/§6.2。真 GPU 帧时间
UNVERIFIED；帧时 readPixels 真同步、只读同轮比例。

- 主帧 139 draw/139,782 tri（平视/默认）；**info 不含
  影图**（three r160 info 在影图 pass 后 reset，源码
  核实）：影图 1 光 2048²（影框 96m、texel 4.7cm 超
  §3 近景 2cm 靶）、casters 115、caster 三角上界
  100,494，全 pass draw 上界 ≈254——只报 info 会把
  desktop 带误判为 mobile-mid 档。declare 性能账
  draw 必须分主帧/影图两账并声明 info 口径。
- 透明三账（加性累积分类 pass，depthTest 关=提交
  上界）：alphaTest 卡提交 cardQuad 2.68（平视）–
  6.18 层（仰视，覆盖 95.8% 像素），alpha 丢弃率
  66–73%；透明混合 blend 0.40（仰视）–1.79 层
  （近景）。§3 透明 overdraw 顶只对 blend 账：
  平视 0.82 进 mobile-mid、近景 1.79 超档；
  cardQuad 账单列，不并入该顶也不许省略。
- LOD 对象 0、无切换：横移 5 帧 draw 恒 139（末帧
  138）、帧差 MAD 16.7→16.0 平滑无 popping；代价是
  >35m 实例三角占实例三角 89%（105,770/119,214）
  全量提交，实例化整集包围球使视锥剔除近乎无效
  （仰视 draw 87、tri 仅 -0.9%）。枝条圆柱实例
  83,226 tri 占主帧 60%，远距降段/换卡是首要杠杆。
- 阴影代理：关影帧时中位 -14%（SwiftShader 同轮），
  帧差 MAD 8.09/变化像素 31.6%（接地损失）。
- 风场：原场景无风场；加顶点 sway 后位移可见
  （MAD 0.47）但 SwiftShader 帧时代理 +58%~+178%
  两对不一致未收敛，不作成本结论，真 GPU
  UNVERIFIED——风场账须声明方法与收敛性（§6.2）。

## 8. declare 模板与验收

```json
{ "tier": "mobile-mid", "tris": 0, "drawCalls": 0, "texMB": 0,
  "pixels": 0, "shadowMapSize": 1024, "postPasses": 4,
  "transparentOverdraw": 0.8 }
```

- declare 写：预算档 + §3 带内选值 + 资产档（hero 例外逐件）
  + 降级顺序 + LOD bands 缩放依据。
- 验收：perf 门不 OVER；三档（或目标档±一档）同机位截图
  亲眼对图（主体剪影/价值场/接地影不随档崩）；diff 对 High
  报 MAD/changedFrac；真机帧时间无数据标 UNVERIFIED，
  不许以 SwiftShader 墙钟或账面达标宣称性能达标。
- check/bypass：关一档机制（影图尺寸/透明上限/LOD 隐藏）
  出帧差分，账面回收与像素差对照；回收为零 = 机制假接线
  （如影图尺寸改了未 dispose、隐藏件本就 invisible）。

- 画廊回指针：运行时自适应画质（像素预算/非对称调速/低配判定/空闲停渲）见 spec/astra-gallery-mechanisms.md §5（生成件 systems/quality-governor，PARTIAL 单测/未实渲/未独立评审，无真机数据）；层级已裁决（画廊 §15 第 2 项）：本文件场景档顶是天花板，governor 运行时预算只在档顶与 declare 顶之内动态收放，画廊预算带只是顶内选初始工作点的描述性先验，不得互相冒充。governor
  slowMs 默认 20ms 实为约 50fps 目标（可配 slowMs≈1000/目标帧率，
  默认不改保标定），与本文件帧预算档（如 60fps 16.7ms）不是同一
  口径，勿把默认 slowMs 读成 60fps 保证（astra §5）。
