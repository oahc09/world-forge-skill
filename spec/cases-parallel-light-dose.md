# cases-parallel 光色剂量门（2026-12-26 案例线写回）

## 病灶（实测，非推测）
8 例新鲜双齐案例（winter-town / phantom-mecha / taipei-alley-cat /
fishing-mist / grip-school / recycling-sorter / bay-pilot /
blind-box-robot）R0：skill 臂开阴影+ACES+纹理后，平均亮度 6/8
低于 bare，暗像素（亮度<0.08）占比 6/8 远高于 bare
（grip-school 0.59 vs 0.28、bay-pilot 0.45 vs 0.18、
fishing-mist 0.32 vs 0.02）；8 例原作暗占比全部 ≤0.082。
机制更全反而更暗，第一眼先输，且靠亲眼逐例发现太晚。

## 机制
生成后、评审前，对 bare / skill（/ original）三帧做亮度统计审计，
纯核 `adapters/threejs/detail/cases-parallel-light-dose.js`：

1. `skill.mean ≥ bare.mean × 0.98`——不许光色倒挂；
2. `skill.dark ≤ max(bare.dark × 1.25, 0.12)`——暗部不许塌；
3. 有原作时 `skill.dark ≤ original.dark + 0.16`——向原作暗部预算
   靠拢；夜景/剪影题材在 declare 里放宽 `originalDarkSlack` 并写明。

FAIL 时先按 `requiredBoost`（= clamp(bare/skill, 1, 1.8)）补曝光/
hemi/补光，再谈材质与密度；不许用调阈值代替补光。

## 验证证据
- 单测 `tests/cases-parallel-light-dose.test.mjs`：R0 实测数据
  批量审计通过 ≤2/8（门抓得到病），P1 补光后平均亮度倒挂 6/8→1/8，
  正例 PASS、缺统计 FAIL、夜景放宽可过。
- 本批 P1 轮（曝光+0.22、hemi×1.65、sun×1.3、ambient 补光）
  使 7/8 平均亮度反超 bare（fishing 仍倒挂）；暗部残留（fishing/grip/bay 前景
  剪影）如实保留 FAIL，不放水。
- 证据等级：swiftshader 静态帧 + 同模型自评盲评，PARTIAL；
  真 GPU / 独立评审 UNVERIFIED。

## 适用边界
静态帧亮度统计只判剂量不判美；主体占幅、材质、形体另走既有门。
本文件为 parallel 案例线独占新文件，未改共享规格；并入主路由
（routing-index / SKILL 索引）等主线收口时统一登记。

## 合并迭代补记（2026-12-26）
终版 p3 实测仍有 4/8 过不了本门（mecha/fishing/bay/blind-box，
数据锁在 tests/cases-parallel-light-dose.test.mjs）：门只在补光轮
用一次不够，**每轮打磨后必过本门**，终版不过门不许报打磨完成；
FAIL 先按 requiredBoost 补光或在 declare 写明夜景/剪影放宽理由，
不许放宽阈值凑绿。
