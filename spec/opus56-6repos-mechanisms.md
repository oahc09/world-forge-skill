# Opus 5.6 六仓逐个拆解：分母、去重、理论与真缺口落地

2026-12-22 用户给六仓逐个拆解吸收。只读未运行/构建/安装任何
外部代码，未复制代码/资产/文案；机制思想原创重写。逐仓逐案例
全表在研究原件 validation/opus56-6repos-20261222/（六份），
本规格只记分母账、去重结论、理论提炼、落地件与缺口账。

## 1. 分母与许可证（先说清，不凑数）

六仓条目毛数 857，但仓间大量同作转载，**不报合并唯一数**
（flowith 标题为编辑改写名，标题键跨仓漏检，唯一数算不准
就不编）。Opus 5.6 未正式发布，全部模型归属/耗时/one-shot
为作者自述、无失败分母，不作定数；对照帖无盲评无同预算，
禁止读作模型优劣。

| 仓 | 条目 | 作者集中 | 证据层 | 许可证 |
|---|---|---|---|---|
| JackChen-me/awesome-claude-opus-5.6-games | 41 游戏 | 40 人，极分散 | 仓内零源码；prompt 8、仅描述/视频 33 | 名单 CC0，作品/prompt 归作者无声明 |
| emilyduet/opus-demos | 16=4 题×4 强度 | 1 人 100% | 源码 16/16 | CC BY-NC 4.0 禁商用（three 除外） |
| flowith-ai/awesome-claude-opus-5.6 | 679（作品 306+对照 373） | 275 人，对照组少数账号批量 | 96.9% 仅视频+原话，Code 链接 10 | 名单 CC0，作品/视频归作者 |
| evalcases/awesome-claude-opus-5-6-cases | 36（案例 19+对比 17） | 29 人，长 prompt 集中约 3 人 | 源码 0，完整 prompt 8 | 无许可证=保留权利 |
| fengyiqicoder/awesome-opus-5.6 | 80 | 57 人，前三 22.5% | 源码链接 15（未读子仓）/live 描述 40/视频 17/artifact 8 | 名单 CC0，作品归作者 |
| mehditalebidev/claude-opus-5-6-showcase | 建成 5（计划 5 不计） | 1 人 100% | 源码 5/5 | 整体 MIT（字体/数据 carve-out） |

证据强度与独立性反相关：源码最全的两仓（emilyduet、
mehditalebi）都是单作者，跨件收敛只能算同一方法多题应用，
不能按跨作者加权；作者最分散的 flowith 几乎只有视频层。

## 2. 去重结论

- 与已吸收 dataelement 22 例：fengyiqi 的 id 1–23（除 21）
  与 22 例逐件同集（真正新增 58）；evalcases 确切重复 2
  （智能爆炸 deck、挖掘机）；flowith 高度疑似同作约 14–17
  （标题改写，须原帖 id 对齐）；其余三仓标题+作者零重复。
- 仓间同作（举要）：Standing Rain/Tire Money/Ruhrside/
  Times Table/Torchlight/HARROW/Soulgate/Black Ice 在
  JackChen 与 fengyiqi 双收；鹈鹕骑乘母题四仓复现。
- 结论：六仓对 22 例主要是同批作者扩样+复证，机制增量
  在跨仓收敛的新纪律，不在条目数。

## 3. 理论提炼（与世界编译同构，补三轴）

1. **验收即玩法**：attract 自玩、demo-bot、测试钩、多人
   bot 分档不再是交付后补的测试，而是 prompt 里写死的
   验收线——同一代码路径自玩展示全部机制、首次输入干净
   接管、闲置归还、watchdog 防卡死。反面样本同批出现：
   demo 偷改难度（放慢黑鱼）使验收失效，故同规则须机械
   审计，未声明的参数差即作弊嫌疑。
2. **制造过程即叙事**：针织逐行、浇铸分阶段、抽线拆站、
   由解反构题——过程状态（线长账、阶段序、守恒）是世界
   模型的一部分，画面每帧查询过程账；文字印反、线抽过头
   这类失败都能在账上机械拦截。
3. **强度梯度只加验证深度**：同题四档（emilyduet 受控
   实验，n=1/格不作定数）设计选择四档全同，梯度增量在
   耦合模拟与自查深度；行数/自查次数不随强度单调，自查
   需求由空间耦合度驱动。收敛项=强先验，梯度项=验证。

## 4. 落地件（原创纯核，PARTIAL）

- `detail/attract-contract`：自玩相位/闲置归还、watchdog
  卡死审计、接管干净度、demo 同规则审计、机制覆盖窗、
  bot 分档分离、多种子失败账。跨三仓收敛
  （Torchlight/Halflight prompt、emilyduet demo 验收线、
  Lukewarm bot 分档）。单测 22 项。
- `detail/gesture-recognize`：等弧长重采样、保形归一化、
  相对特征（闭合/拐角/方向直方图/曲率）、模板匹配排名
  +margin 拒识。单测 17 项（窗口转角修重采样摊薄）。
- `detail/voxel-mesh`：occupancy 暴露面、贪心合并 quad
  （类型边界不跨）、逐顶点 AO、chunk 预算审计。flowith
  体素题材 8 例（视频层）+零依赖可测。单测 21 项。
- `detail/thread-craft`：针织行列线长账、线长守恒、抽线
  单调、浇铸阶段序、UV 文字朝向门（行列式负=镜像）。
  单测 20 项。

## 5. 缺口账（登记未落地，不硬凑）

真实地理数据→可玩城市管线（Ruhrside/曼哈顿/素描街道三例
收敛，包内仅一行 OSM 提及，专项工程）；分层时间冻结
（Standing Rain）；风格前锋换世界/年代×类型双轴；传输
延迟塞流核与公平分配 Hungarian、观察努力归一化、由解
反构题（mehdi 单作者源码层，机制真但本轮未排）；照片→3D
机位反推+有序消融；2D 母题回环/喜剧空拍语法；摄像头
姿态输入；节拍玩法判定（film-score 补集）；Blender DCC
程序化建模回路（119 例但与引擎无关/零依赖定位冲突，
待裁决）；电路 pin/net 连通验证；学习型运动（定位远
不立项）；deck/FPS viewmodel/人声全链沿 opus56 §4 登记。

PARTIAL 保留：四核未实渲盲评，真 GPU/真独立评审/听感
UNVERIFIED；起始带数值（watchdog 窗、bot gap、拐角阈值）
为起始带非定数。只改本地未打包未 push。
