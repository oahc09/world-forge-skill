# 移动 TBDR 规格（引擎无关）

> 定位：移动 GPU 的**带宽与片上内存**唯一事实源——tile 模型、
> load/store 动作、MSAA/HSR 边界、格式与压缩选型、带宽账与
> declare 预算判据。Pass 账与帧时间分账在
> spec/engine-architecture.md，静态预算三档在
> spec/first-draft-protocol.md，色彩出口在
> spec/color-management.md。本文件回答「这一帧的像素流量
> 花在哪、哪些桌面直觉在移动端反着来」。
>
> **证据边界（先说清）**：本机无移动 GPU、无真机帧时间/
> 带宽计数器数据。机制描述为 TBDR 通行架构知识
> （厂商实现细节各异，见 §1 厂商差异声明）；全部数值带
> 为 `estimated` 起始带，真机 **UNVERIFIED**，须以目标
> 设备 profiler 数据回填后才升格。数值分级同
> color-management.md：`measured/derived/estimated/tuned/
> artistic`；格式字节数、ASTC bpp 为定义值标 `derived`，
> 其余带宽/预算数字一律 `estimated`。

## 1. Tile 内存模型

TBDR（Tile-Based Deferred Rendering）两阶段：

1. **分箱（binning/tiling）**：顶点处理后，图元按屏幕
   tile 归属写入参数缓冲（parameter buffer，存图元/顶点
   数据引用）。全屏图元进每个 tile 的清单——全屏三角形
   的分箱成本随 tile 数涨，不是免费的。
2. **逐 tile 光栅**：一次取一个 tile，在片上内存
   （tile memory）里完成深度/模板/颜色的全部混合，
   tile 画完才把结果写回系统内存（store）。片上内存
   带宽远高于外部 DRAM（量级差，`estimated`），且
   深度/混合流量不出片——这是 TBDR 省电省带宽的根源。

推论（后面各节的共同前提）：

- **中间结果不出片 = 免费，出片 = 全价**。同一 render
  pass 内 tile 里的颜色/深度读写不占外部带宽；一旦
  pass 结束 store 到内存、下一 pass 再 load 回来，
  按 §8 公式全额计费。Pass 边界就是带宽边界。
- **tile 尺寸不是常数**：随厂商/芯片/附件格式与数量变
  （附件越多、格式越宽，tile 越小或片上压力越大；
  常见量级 16×16 至 64×64 像素一带，`estimated`，
  不许写死进算法）。代码只许依赖「tile 存在」，
  不许依赖其尺寸。
- **厂商差异声明**：PowerVR（HSR 隐藏面消除）、Mali
  （tile + early-z / fragment prepass 类机制）、Adreno
  （FlexRender，可在 tile 与直绘间切换）、Apple GPU
  （TBDR + imageblock）机制细节互不相同。本文件写
  四者共同成立的纪律；凡厂商专有机制（尤其 §4 HSR）
  标注归属，不许把一家行为当全平台保证。

## 2. Load/Store 动作与中间 RT 存活成本

每个附件（颜色/深度/模板）在 pass 开始（load）与结束
（store）各有一个动作，declare 必须逐附件写明
（引擎无关语义，移植时映射到 Vulkan loadOp/storeOp、
Metal loadAction/storeAction 或等价物）：

| 动作 | 语义 | 带宽 |
|---|---|---|
| load = clear | tile 以清屏值初始化 | 0（不读内存） |
| load = dontcare | tile 内容未定义，须被全覆盖绘制 | 0 |
| load = load | 从内存读回上一 pass 结果进 tile | 全额读（§8） |
| store = store | tile 结果写回内存 | 全额写（§8） |
| store = dontcare | 结果丢弃（深度/模板用完即弃的常态） | 0 |
| store = resolve | MSAA tile 内解析后写回单采样结果 | 单采样全额写（§3） |

- **默认动作是带宽陷阱**：许多引擎/API 默认 load+store
  全部附件。深度附件每 pass 默认 store，一帧多 pass
  就是多次全屏深度写回——而深度在 pass 外通常无人读。
  纪律：深度/模板 store 默认 `dontcare`，颜色 load
  默认 `clear/dontcare`，改默认须在 declare 说明谁读它。
- **中间 RT 存活成本**：中间结果被后续 pass 采样
  （后处理链、SSR、模糊）必然 store+load 一轮，
  成本 = 分辨率 × 格式字节 × 2（§8 算例）。降本
  手段按序：① 合并 pass（同 pass 内子 pass / 输入
  附件 / framebuffer fetch 类机制读 tile 内结果，
  免出片——可用性厂商/API 依赖，`estimated`，
  须查目标平台）；② 中间 RT 降分辨率（模糊/bloom
  类天然可降）；③ 换窄格式（§6）；④ 减少中间 RT
  个数（链式后处理每多一级多一轮存活）。
- **瞬态附件**：只在 pass 内生死的附件（深度、MSAA
  颜色、G-buffer 类）声明为 transient / memoryless
  类语义，允许驱动只放片上不分配内存。声明了却被
  pass 外采样 = 未定义行为，先查存活图再声明。
- **check**：declare 附附件表（格式/分辨率/load/store/
  谁读它），与 §8 带宽账逐项对账；任一 store 无读者
  即 FAIL。
- **bypass**：把一处无读者的 store 改 dontcare 出帧，
  像素必须逐位一致；不一致说明真有隐藏读者，存活图
  是错的，先修图。

## 3. MSAA Tile 内 Resolve 边界

- **成立时**：MSAA 采样点全在 tile 内存里，混合/深度
  按采样点算，pass 结束在片上 resolve 成单采样再
  store——外部带宽与无 MSAA 相同（只写 resolve 结果），
  代价在片上容量与光栅/混合算力。这是移动端
  「4x MSAA 便宜」的准确含义：**带宽便宜，算力与
  片上容量不免费**（附件变宽使 tile 变小、分箱与
  溢出成本涨，`estimated`）。
- **边界（任一成立，MSAA 成本模型失效）**：
  ① 需要读 MSAA 附件本身（采样未 resolve 的深度/
  颜色做后处理）→ 采样数据必须出片或走专用路径；
  ② store 多采样结果（不 resolve）→ 写回量 ×采样数；
  ③ sample-rate shading（逐采样着色）→ fragment
  算力 ×采样数，MSAA 退化为 SSAA 成本；
  ④ alpha-to-coverage 依赖采样掩码的材质与
  alpha test 混用时覆盖率语义变化，须单独验收；
  ⑤ 后处理链在 resolve 后的 LDR/HDR 图上做 AA
  （FXAA/TAA）与 MSAA 叠加——两套 AA 付两份钱，
  declare 须写明谁是主 AA（与 particles-and-post
  链序对账）。
- 选型起始带（`estimated`）：移动档 4x MSAA + tile 内
  resolve 为默认候选；背屏档（§9）2x 或无 MSAA +
  便宜后处理 AA 先行，真机帧时间回填后定。

## 4. HSR 与破坏条件：alpha test / discard / 透明

HSR（Hidden Surface Removal）是 PowerVR 的机制名：
tile 内先做可见性判定，被遮挡 fragment 不执行着色，
与绘制顺序无关。其他厂商有功能相近的 early-z /
深度预拒绝机制，但保证强度不同——**纪律按最弱
保证写**：只能假设「不透明、深度可提前判定」的
fragment 有机会被提前拒绝，不能假设必然。

破坏提前拒绝的条件（任一成立，该物体按全额
fragment 成本记账）：

| 条件 | 为什么破坏 |
|---|---|
| alpha test / discard | fragment 是否写深度取决于采样结果，深度不可提前判定 |
| 透明混合（alpha blend） | 必须按序混合且通常关深度写，可见性判定无从下手 |
| fragment 写深度（gl_FragDepth 类） | 深度值着色后才知道 |
| 深度测试关 / 深度写关（不透明物） | 提前拒绝失去依据或污染后续判定 |
| stencil 副作用依赖 fragment 执行 | 跳过着色会改变模板结果 |

- 推论：alpha test 植被/镂空材质在移动端是双重成本
  （overdraw + 提前拒绝失效），桌面上「alpha test
  便宜」的直觉不成立。降本：几何镂空代替 alpha
  test（低面数轮廓）、alpha test 物体排序靠后并
  收紧包围、mip alpha 覆盖率修正防远景消失与
  闪烁（与 vegetation 规格对账）。
- 透明物体 overdraw 全额计费且不可提前拒绝：
  §8 公式里透明层 overdraw 系数单独记，不许与
  不透明层平均掩盖。
- **check**：declare 列 alpha test / 透明物体清单与
  屏幕覆盖估计；覆盖大且在主体区者须有降本说明。
- **bypass**：同机位关 alpha test（改不透明）出帧
  对比帧时间（真机）或 fragment 计数（可用时）；
  本机无真机，此 check 标 UNVERIFIED 待回填。

## 5. 深度预通道：Tiler 反直觉结论

桌面 IMR 直觉：深度预通道（depth prepass）先写深度，
主通道 early-z 拒绝被遮挡 fragment，贵 fragment
场景净赚。**TBDR 上结论反转（`estimated`，机制
推导）**：

- tile 内可见性本就由硬件提前判定（§4），预通道
  想买的拒绝硬件已在做；
- 预通道却要付全价：几何再提交一遍、分箱再做
  一遍、深度附件若跨 pass 存活还要 store+load
  一轮（§2）；
- 净结果通常为负：多付几何/分箱/带宽，换不到
  额外拒绝。

仍可能值得的例外（须逐项举证，不许默认开）：
fragment 极贵且 alpha test/透明占比使提前拒绝
大面积失效（§4）；预通道深度被其他效果复用
（软粒子、SSR、景深——此时它不是预通道而是
深度生产 pass，按 §2 存活成本记账）；目标厂商
机制经实测证明受益。判据：真机 A/B 帧时间，
无数据不开（UNVERIFIED 不开新 pass）。

## 6. 格式带宽：RGBA16F vs R11G11B10F 等

| 格式 | B/px（`derived`） | 范围/精度 | 定位 |
|---|---|---|---|
| RGBA8 | 4 | [0,1] 8bit/通道 | LDR 颜色、UI、最终输出 |
| RGB10A2 | 4 | [0,1] 10bit RGB + 2bit A | LDR 广色域/防色带，alpha 需求低时 |
| R11G11B10F | 4 | 浮点 HDR，无符号、无 alpha | HDR 中间 RT 首选候选：带宽同 RGBA8 |
| RGBA16F | 8 | 浮点 HDR，含 alpha，精度高 | HDR 中间 RT（需 alpha/负值/高精度时） |
| 深度24+模板8 类 | 4 | — | 深度附件（store dontcare 时带宽 0，§2） |

- RGBA16F vs R11G11B10F：同分辨率 load+store 一轮，
  1080p 前者 33.18 MB/帧（60fps 约 1.99 GB/s），
  后者减半 16.59 MB/帧（约 1.00 GB/s）（`derived`
  算术，帧率假设 `estimated`）。HDR 后处理链多级
  中间 RT 时此差按级数叠加，是移动档第一带宽杠杆。
- R11G11B10F 代价：无 alpha（bloom 掩码等须另找
  通道）、无符号（负中间量被钳，色域外信号丢失，
  与 color-management §6 处置位置联动）、蓝通道
  10bit 尾数精度低（暗部色带风险，抖动兜底）。
  选它须 declare 这三项在本链不成立或已处置。
- 精度纪律：中间 RT 格式由动态范围决定不由习惯
  决定——tonemap 后 LDR 链继续用 16F 是纯浪费；
  tonemap 前用 RGBA8 钳死 HDR（lighting-theory
  §3 既有纪律）。

## 7. ASTC 块尺寸选型

ASTC 每块恒 128bit，块越大 bpp 越低、质量越差
（`derived`）：

| 块 | bpp | B/px | 起始用途（`tuned`） |
|---|---|---|---|
| 4×4 | 8.00 | 1.000 | 法线、主体 albedo、UI/文字图集 |
| 5×5 | 5.12 | 0.640 | 主体 albedo 备选 |
| 6×6 | 3.56 | 0.444 | 一般 albedo、粗糙度类数据图 |
| 8×8 | 2.00 | 0.250 | 背景/远景 albedo、环境贴图面 |
| 10×10 | 1.28 | 0.160 | 大面积低频（天空、地表远景） |
| 12×12 | 0.89 | 0.111 | 极低频/遮罩类，主体禁用 |

- 颜色图用 sRGB ASTC 变体（采样解码，color-management
  §3），数据图用 linear 变体；法线图优先双通道
  编码思路（ASTC 法线专用模式或 RG 打包重建 Z），
  块尺寸从 4×4/5×5 起，法线块伪影在高光下放大。
- HDR ASTC 模式存在但支持面与质量须查目标平台，
  环境贴图默认先按 LDR 编码 + 范围缩放或半浮点
  方案评估，不许假设 HDR ASTC 可用（UNVERIFIED）。
- 无 ASTC 的老设备回退 ETC2（Android）/ BC 类
  （桌面）须在 declare 写明回退链与包体代价；
  移动新设备 ASTC 为基线假设（`estimated`，
  上架前按目标机型清单复核）。
- **check**：贴图清单逐张声明块尺寸与变体
  （sRGB/linear），主体贴图 >6×6 须附对照图；
  mip 链完整（缺 mip 的采样带宽与闪烁双爆）。

## 8. 带宽账公式与 declare 预算判据

一帧外部带宽分两账，不许混算：

```
RT 账（出片流量） = Σ_pass Σ_附件 分辨率 × 格式B/px
                     × (load系数 + store系数)
  load系数: clear/dontcare=0, load=1
  store系数: dontcare=0, store/resolve=1（未resolve多采样=采样数）

Fragment 账（着色侧流量） = 分辨率 × overdraw × 每fragment字节
  overdraw = 不透明层 + alpha test 层 + 透明层（分开记，§4）
  每fragment字节 ≈ 贴图采样（压缩后 bpp/8 × 采样数，cache 命中打折）
                     + 附件混合（tile 内时不占外部带宽）
```

任务口径的合并式「分辨率 × 格式 × load/store 系数 ×
overdraw」只对 fragment 账成立；RT 账的 overdraw
系数在 tile 内恒为 1（画多少层只 store 一次），
这正是 TBDR 的价值——把 overdraw 乘进 RT 账会
系统性高估、把 load/store 系数漏掉会系统性低估，
两错都出现过，declare 必须分账写。

算例（`derived` 算术）：

| 场景 | RT 账一轮 load+store | 60fps |
|---|---|---|
| 背屏 364×384 RGBA16F | 2.24 MB/帧 | 约 0.13 GB/s |
| 背屏 364×384 R11G11B10F | 1.12 MB/帧 | 约 0.07 GB/s |
| 1080p RGBA16F | 33.18 MB/帧 | 约 1.99 GB/s |
| 1080p R11G11B10F | 16.59 MB/帧 | 约 1.00 GB/s |

declare 预算判据（起始带 `estimated`，真机回填后
修订；超带须降级或举证，不许改带迁就）：

| 项 | 背屏档 | 移动档 |
|---|---|---|
| RT 账总量 | ≤4 MB/帧 | ≤40 MB/帧 |
| 中间 RT 存活轮次 | ≤1 轮全屏 | ≤2 轮全屏等效 |
| overdraw（全层合计） | ≤2.0 | ≤2.5 |
| 透明层 overdraw | ≤0.5 | ≤1.0 |
| 全屏 pass 数（含后处理） | ≤3 | ≤5 |

- **check**：declare 带宽账与附件表（§2）逐项对账，
  五项判据逐项 PASS/FAIL 写入交付报告；账面达标
  不等于帧时间达标（算力/分箱/热限制另账，
  engine-architecture 帧时间分账）。
- **bypass**：逐项关一档（中间 RT 降半分辨率、
  格式 16F→11/11/10、store→dontcare）出帧，
  像素差与账面回收量对照；账面回收与实测回收
  （真机）差一倍以上说明模型错，先修模型。

## 9. 背屏 / 移动档起始带

| 项 | 背屏档（364×384 类） | 移动档（720p–1080p 类） |
|---|---|---|
| 主 RT 格式 | RGBA8 直出或 R11G11B10F 单级 HDR | R11G11B10F HDR 链，16F 须举证 |
| MSAA | 2x 或无（§3） | 4x tile 内 resolve |
| 后处理 | ≤1 级全屏（tonemap+编码合并） | bloom 降分辨率 + 输出级 |
| 深度预通道 | 关（§5） | 关，例外举证 |
| alpha test 覆盖 | 主体区禁用 | 清单声明（§4） |
| 贴图 | ASTC 6×6 起，主体 4×4 | ASTC 按 §7 表 |

（全表 `estimated` 起始带，真机 UNVERIFIED。背屏
分辨率小使 RT 账天然便宜，瓶颈更可能在 fragment
算力、overdraw 与功耗/热——带宽达标不许宣称
性能达标。移动档分辨率由渲染缩放决定，declare
写渲染分辨率不写屏分辨率，账按渲染分辨率算。）

## 10. 失败长相速查

| 症状 | 先查 |
|---|---|
| draw 不多但帧时间/功耗高 | load/store 默认动作、中间 RT 存活轮次（§2/§8） |
| 开深度预通道反而更慢 | §5，TBDR 反直觉项 |
| 植被场景移动端独爆 | alpha test 破坏提前拒绝 + overdraw（§4） |
| MSAA 开了带宽翻倍 | 未 resolve store 或读 MSAA 附件（§3 边界） |
| HDR 链移动端发烫 | 16F 多级中间 RT，换 11/11/10 评估（§6） |
| 远景贴图闪烁+带宽高 | mip 缺失 / ASTC 块过大（§7） |
| 账面达标真机不达标 | 分账漏项（分箱/fragment/热），模型回填（§8） |
