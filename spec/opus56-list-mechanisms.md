# Opus 5.6 18小时榜单吸收（技能相关深挖）

来源：X @boss_leo_liu 长文《Opus 5.6 首发 18 小时封神榜》（2026-12-22，x_thread 读全文）。
证据纪律：模型发布/定价/跑分（BenchCAD、拼图）/面数/耗时/token/浏览收藏全是作者转述自述，
未独立核实，不作定数、不进台账定数链。只学机制，原创实现。PARTIAL：未实渲。

## 与技能无关、不吸收
定价与额度、跑分数字、安全分类器误拦截（宿主风控，非生成技能）、
ts-rattle/cab-9-chase/毡房定理（编译器/引擎/数学证明，非世界生成流程）、
热度排名本身（收藏率≠质量，见证据分级）。

## 已有覆盖、不重做
renderAt(t) 确定性时间轴、1.5s 重叠切景、逐帧自检（film-timing）；
真实数据锚定（Ruhrside 地图、温哥华户型图→路线 F）；圆串联身份守恒（identity-morph）；
活城市涌现、checkpoint 进化、年代×类型、嵌套材质族、过度自检治理（era-genre，§77）。

## 本轮补的技能相关机制（detail/opus56-skill，@bound）
1. **环境能力清单**（F1 雨夜：先告诉模型本机 CPU/开源库，它才敢手写气流仿真）：
   开工前声明可用库/工具/GPU，计划只能用清单内能力；清单外先装或声明降级，
   不许假设存在。`capabilityAudit`。
2. **效果驱动仿真派生**：视觉要求反推仿真子系统（雨滴贴翼→气流场、裙摆→verlet 布、
   烟羽→欧拉气、溅水→粒子流体、发梢→链），先写可观察判据再按预算选档
   analytic<grid<particle；重档必须在判据上赢轻档（bypass），无判据不许上重仿真。
   `deriveSimForEffect`。
3. **动效范例锚定**（真实轨迹+迪士尼 12 法则+AE 经验喂入）：
   生成曲线对范例算归一化 RMSE，预备动作（anticipation）与过冲（overshoot）单独查——
   RMSE 小也可能把法则丢了。`motionExemplarAudit`。
4. **官网→宣传片品牌规格**（URL 生成 15s 动效片）：logo/主色/字体/产品名/主张
   提取完整性审计，缺任一标 PARTIAL、不许编造品牌资产。`brandSpecAudit`。
5. **体感倾斜输入**（摄像头滑雪）：倾斜角→控制量带死区/饱和；
   权限降级链 camera-pose→touch-drag→keyboard，同映射同增益、降级要声明。
   `poseLeanControl` / `inputFallbackChain`。
6. **渲染风格即玩法状态**（Off the Page 敌人把写实抹成素描）：
   风格覆盖率是领地账——网格单元风格态、覆盖率/胜负阈值、抹除与恢复速率分账，
   可测不靠感觉。`styleTerritoryAudit` / `styleEraseStep`。
7. **MCP 资产管线账**（概念图→Blender 重建→引擎组装）：每段预算+验收门，
   超支段内暴露、未验收不进下一段，不许总账才发现。`pipelineStageLedger`。
8. **提示词溯源分级**（榜单仓 11 条逐字+17 条参考严格分开标）：
   verbatim 才能支撑「一句话做到」宣称，reference 只支撑题材复现，
   不同层级不许混进同一分母。`promptProvenance`（与案例库双齐口径同源）。
9. **多子智能体分工合并契约**（HARROW 9 子智能体/5.5h/单文件）：
   分工表先查文件所有权冲突与接口声明，冲突在分工时暴露不在合并时爆。
   `subagentDivisionAudit`。

## 登记未做
摄像头姿态估计本体（宿主/模型能力）、Blender/UE 真管线编排、品牌站真实抓取解析——
均为宿主工程，点名再开。效果层 PARTIAL：纯核单测过，未实渲、未独立评审。
