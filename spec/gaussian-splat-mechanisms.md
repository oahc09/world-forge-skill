# 3DGS 机制（文件提取/格式/投影合成）

来源与证据：用户 2026-12-23 发 splat-model.deepmint.studio
（`?look=emerald-velvet-3d`）并令「3dgs 文件提取出来」。
文本抓取只有 JS 空壳；2026-12-23 浏览器实测补齐关键事实：
资产是 `.spz`，且切换 `look` 换的是资产本身——一族模型，
不是同一模型换着色参数。资产文件未下载入包（第三方资产
只分析不分发），具体字节数/高斯数/许可证未带回，仍未证实。本规格补的是
包内真缺口（此前只有 explicit-api「3DGS 确定性边界」一段，
无解析/投影/排序/合成纯核），依据公开规范：Kerbl et al.
SIGGRAPH 2023、antimatter15 `.splat` 32B 布局、Niantic SPZ
（MIT）NGSP 头、PlayCanvas SOG。原创实现，未复制任何站点
资产；提取到的第三方资产只作分析，不进包、不分发。

## 1. 提取协议（拿到 live browser 时照此执行）

1. 打开目标 URL，浏览器网络面板按类型过滤，找大体积
   二进制请求；候选扩展名 `.ply/.splat/.spz/.ksplat/.sog/
   .rad`，也可能是无扩展名的 CDN 对象或 `meta.json`+WebP
   （SOG 清单式）。记录完整 URL、Content-Type、字节数、
   是否带签名参数（签名 URL 不落盘进报告，只记主机与路径
   形状）。
2. `look` 类参数先在页面内切换外观，对比网络请求差异：
   换 look 若只换 uniform/调色参数，说明外观是着色层不是
   新资产；若换资产 URL，才是多模型。这一步决定「提取
   一个文件还是提取一族」——本目标站实测为后者（.spz
   资产族）。判定机械化：detail/gaussian-splat
   `classifyLookSwitch`（assetKey 变=资产族/只 uniformHash
   变=着色层/都变=mixed），提取范围随判定走。
3. 下载后先嗅探再解析（§2）：magic 与扩展名不一致按坏
   文件/改名处理，不按扩展名硬解。记 sha256、字节数、
   高斯数、SH 阶数、bbox（detail/gaussian-splat
   `sniffSplatFormat/parsePlyHeader/auditSplats`）。
4. 许可证未声明的资产：只本地分析机制与量测，不入包、
   不转发、不当自有资产复用；报告写明来源与未证实项。

## 2. 格式账（识别强度分级）

| 格式 | 识别 | 每高斯 | SH | 关键坑 |
|---|---|---|---|---|
| PLY（训练输出） | magic `ply`+头解析 | deg3 时 248B（62 float） | 有 | 值是激活前：opacity=logit、scale=log、f_dc 是 SH 系数非 RGB；直接当 RGB/alpha 用全错 |
| `.splat`（antimatter15） | 无 magic，扩展名+32 整除双证 | 32B | 无（烘焙 DC） | scale 已 exp、quat 已量化 (b-128)/128；整除只是形状像，不能单独冒充识别 |
| SPZ（Niantic, MIT） | v4 明文 `NGSP` 头；v1-3 gzip 内 NGSP | 约 PLY 1/10 | 有（0-4 阶） | gzip 头本身不算证实，须解压复嗅；坐标 RUB（OpenGL/three 约定）与训练系转换要声明 |
| SOG（PlayCanvas） | zip 内 `meta.json`+WebP | 约 PLY 1/15-1/20 | 有 | PK 头只算候选；清单式时资产是一组文件不是一个文件 |
| KSPLAT（GaussianSplats3D） | 仅扩展名（弱证据） | 随压缩级 | 有 | 分桶压缩，解析器与版本强绑定，提取后优先转 PLY/SPZ 再审计 |

激活换算（纯核已实现并测）：`opacity=sigmoid(logit)`、
`scale=exp(logScale)`、`rgb=0.5+SH_C0*f_dc`
（SH_C0=0.2820948，不钳制，超域是数据事实要报）。

## 3. 渲染机制（纯核 detail/gaussian-splat）

- 协方差不直接存：`Σ=R·S·Sᵀ·Rᵀ`，构造恒半正定；
  四元数 wxyz 归一化后建 R。
- EWA 投影：`Σ′=J·W·Σ·Wᵀ·Jᵀ+0.3I`，J 为透视除法
  雅可比（fx/tz, -fx·tx/tz²…），相机系 +z 向前、
  tz≤near 剔除。0.3 低通是参考实现起始带（防亚像素
  闪烁），不是物理常数，标定按分辨率声明。
- 像素 alpha：`min(0.99, o·exp(-½ dᵀΣ′⁻¹d))`，
  足迹半径 `ceil(3√λmax)`。
- 排序是正确性不是优化：前到后合成顺序错=颜色错
  （红前蓝后≠蓝前红后，单测负对照）。深度升序、
  并列按原下标裁决（确定性前提，见 explicit-api
  确定性边界）；tile 键高 32 位 tile+低 32 位深度
  单调位模式，一次全局排序得分 tile 有序。
- 合成：`C=Σ cᵢαᵢTᵢ, T*=1-αᵢ`，T<1e-4 早停，
  背景按剩余 T 补。splat 不写真深度，与网格穿插
  遮挡误差声明，不宣称精确（explicit-api 已有账）。
- 预算账：高斯数、排序成本、overdraw（大 splat 同
  粒子 FSE 纪律）、LOD 抽稀/合并策略逐项报数；
  auditSplats 报 bbox/退化/不可见/尺度比，不静默删点。

## 4. 与既有覆盖的分工

- 天鹅绒类材质（sheen）已有 catalog 类；若该站外观是
  「splat 模型+天鹅绒着色参数」，着色层归材质账、
  几何层归本规格，两账分开不混。
- explicit-api §3DGS 确定性边界继续有效，本规格补
  解析与数学核，不改其结论。

## 5. 资产族切换账（浏览器实测后补）

- 一族多件：每 look 一件 .spz，逐件记字节/高斯数/SH 阶，
  总量对预算；同 assetKey 挂两个 look 是登记错误或假
  切换，报问题不静默合并（`auditSpzFamily`）。缓存键带
  look+assetKey，防换 look 串旧资产。
- 切换原子性：新资产没下完/没解码完不许换下旧的，半成品
  上屏是招牌事故；已缓存 look 切换零抓取（`spzSwitchPlan`：
  needsFetch/keepCurrentUntilReady/atomicSwapAfterLoad）。
- 预加载是预算决策不是默认：整族预加载=总量字节先付，
  按需加载=切换延迟；族账 totalBytes/maxBytes 先算再定。

## 6. 未做/未证实（PARTIAL）

- 目标站资产文件未下载：模型内容、逐 look 字节/高斯数、
  许可证未证实；拿到文件后按 §1.3 审计再补本节。
- SPZ/SOG/KSPLAT 只做嗅探不做解码（解码是宿主工程，
  依赖 zstd/WebP）；PLY 只解析头不解 body。
- 未实渲：投影/合成/资产族纯核单测 13 项过，GPU 排序吞吐、
  真机帧时、与网格深度合成效果 UNVERIFIED。
