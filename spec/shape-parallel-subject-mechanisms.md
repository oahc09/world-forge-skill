# shape-parallel-subject 机制规格（形体线，2026-12-26）

实现：`adapters/threejs/detail/shape-parallel-subject.js`（@bound，PARTIAL：Node 提取非真 GPU，未独立评审）
单测：`tests/shape-parallel-subject.test.mjs`（50 测试全绿，含既有 sdf-form/silhouette-anchor/asset-library 回归共 69）
证据：`~/workspace/research/astra-theory-kb/validation/parallel-20261226/shape/`（probe.mjs 可复跑）

## 解决什么
借不到真模型时主体塌。包内原状：SDF 配方只有四足（1/6 类），借模型只有许可门
无选路，图转3D 无验收，剪影认不认得出不可测。本件补四件事：

1. **选路梯** `routeSubject`：借（五查：许可/风格/比例锚/面数/骨骼格式，
   硬伤淘汰不用总分掩盖，阈值 70）→ 图转3D探针（有参考图且探针可用）→
   SDF配方（animal/person/mecha/vehicle/still）→ 拼装kit（building 硬边）
   → 剪影billboard（不冒充主体）。每级降级写理由。
   借模型库口径（检索 2026-12-26，第三方汇总非定数，逐件查许可）：
   Kenney/Poly Haven CC0、Quaternius 多数 CC0 但新包 QAL 禁再分发文件本身、
   Poly Pizza 逐件 CC0/CC-BY。`redistribute:false` 即 QAL 类硬淘汰（随包分发时）。
2. **四类新 SDF 配方** person（17件，stand/reach 两姿）/mecha（19件）/
   vehicle（10件，轮拱隧道先挖后装轮）/still 壶（6件，把手环负空间）。
   描述符与 forms/sdf-form 同形，本件不反向 import forms，场/提取注入。
   薄身份件（机甲天线）标 `assembled:true` 走拼装，`splitRecipe` 拆分——
   实测天线进 SDF 尖端断裂成孤立分量（50 顶点，euler 4/2分量）。
3. **剪影可测量** `silhouetteMask/maskIoU/negativeSpaceFrac/silhouetteGate`：
   正交投影占用掩码，IoU 对参考（无参考 fail-closed 不判过），负空间=
   行内围合空格/包围盒。实测（res40 掩码）：自 IoU=1，四配方对同包围盒
   团块 bypass IoU 0.24–0.53（<0.75 可分辨）；负空间 person 0.114 /
   mecha 0.138 / vehicle 侧面 0.029 / still 0.083 / animal 0.135。
   注意 person 0.114 超 silhouette-anchor 旧带 0.02–0.08：旧带与本定义
   （行围合含整段腿间）口径不一致，建议协调者按本定义修订 person 带
   为约 0.05–0.18（estimated），不要为凑旧带改身体。
4. **图转3D探针** `probeInputGate/probeOutputGate`：输入查占幅/背景可分/
   方图/分辨率/许可/地域（Hunyuan 类社区许可地域排除、TRELLIS 类 MIT，
   检索口径，作者/第三方自述不作定数）；单图必标背面幻觉警告。
   产物查分量/薄片面占比/针状占比/水密/正面 IoU（<0.75 拒），背面未验
   只警告不限机位不许交付。阈值 estimated 起始带。

## 实测标定（Node，MT 提取，PARTIAL 非真 GPU）
| 类 | res | 面数 | 欧拉 | 分量 | 边界 | 薄特征 | 剪影vs团块IoU |
|---|---|---|---|---|---|---|---|
| person | 96 | 36K | 2 | 1 | 0 | ok | 0.24 |
| mecha（拆天线后） | 80 | 72K | 2 | 1 | 0 | ok | 0.53 |
| vehicle | 96 | 93K | −14 | 1 | 0 | ok | 0.30 |
| still | 72 | 44K | 0（把手环 genus1） | 1 | 0 | ok | 0.44 |
| animal（既有对照） | 80 | 39K | 2 | 1 | 0 | risk（耳，须 res≥96 或声明） | 0.33 |

- 面数高是 MT 口径，交付须 QEM LOD 压回（sdf-form lodTiers）。
- vehicle 欧拉 −14：轮拱隧道+轮盘桥接多亏格，水密单分量但 QEM/布尔须谨慎；
  换侧面球挖轮拱可回欧拉 2，但侧面剪影看不见轮（投影穿透），识别优先选隧道。
- 薄特征 preflight：锥台有效半径取根部 r1（尖端缩短为已知畸变），
  `detail:true` 件只登记声明不门控，但必须显式标，不许默认豁免。
- 长膜守卫 `gapGuard`：间隙中点场值 >0.01 才算真有缝；人腿间隙 0.047 开，
  剥逐件 k 后全局 k=0.3 实测长膜被抓（逐件 k 会覆盖全局 k，bypass 须剥）。
- ASCII 剪影目视：人/机甲/壶/车侧面均可认（车轮拱改隧道后轮可见）。

## 失败模式 / 边界
- 配方比例 estimated，未独立评审、未真渲盲评；认得出≠惊艳，材质/光影不在本线。
- SDF 无 UV、生成秒级、动画须逐姿重提取（同 sdf-form 声明）。
- 图转3D 本线只做探针门，未真跑任何生成器（无 GPU/凭证），探针可用性由调用方声明。
- building 不走 SDF（硬边圆角化是病灶），路由已硬编码拼装 kit。

## 合并清单（协调者）
- 新增：detail/shape-parallel-subject.js、spec/shape-parallel-subject-mechanisms.md、
  tests/shape-parallel-subject.test.mjs
- 待协调者登记：SKILL.md 路由、资产索引、测试覆盖计数；person 负空间锚带口径修订。
