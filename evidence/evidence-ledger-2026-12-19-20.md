# 效果证据台账明细 §19–§40

2026-12-18 至 12-21 的逐轮完整记录：Unity VFX 四道与 round2–6、监督披露三轮、Ground6 本体复测、Astra Worlds/画廊、Camellia/Vitrine、证据层与地板门、生产期资源治理、72h 与近 5 天案例、10 轮打磨根因、光照四维。

本文件收 `spec/evidence-ledger.md` §19–§40 的完整逐轮记录，
章节号与主台账一致，引用写「evidence-ledger §19」
等原号；主台账同节是结论索引，旧结论被后续轮次推翻或收窄处
以主台账索引的标注为准，本文件原文保留当时口径。数字口径
警告见主台账 §5，引用本文件任何定数前先读。证据图与逐题
原始分在包外研究目录，不随包分发；真实 GPU 帧时间全程
UNVERIFIED（SwiftShader 软件渲染）。

---

## 19. 2026-12-18 Unity VFX 学习与四道练习（PARTIAL，画面门未达）

官方源：VFX Graph 17.x 包文档 + Unity 6 Manual Shuriken
24 模块，只学机制不复制样例资产/纹理/预设。覆盖母集団
70 项（VFX Graph 46 + Shuriken 24）：implemented 7 /
adapted 17 / PARTIAL 41 / rejected 3 / unverified 2。
真缺口在 Output/Attribute 外观层而非轨迹族；红线不吸收
GPU 状态模拟，保 scrub 纯函数不变式。补件：ramp 多段
渐变、size/alpha 随龄曲线、flame/smoke 侵蚀 sprite、
spin、速度拉伸、curlNoise3、软粒子深度淡出、地面反馈
（填充光池）、bolt 真分叉（主干中段出发空中收尾）、
systems/vfx-recipes 四道分层节拍配方（爆炸/传送门/闪电/
治愈）。规格 spec/particles-and-post.md §1.10 含映射、
分层时序规范与画面验收门（视觉目标+fresh viewer+地板维
+before/after，地板维 <3.5 不许以完成交付）。

练习证据（研究原件与图未随包）：黄昏石庭统一舞台，
exact 单文件演示 headless SwiftShader 实操切换/重播/
scrub，errors=[]、四配方 audit ok、白爆占比 ≤0.17%。
fresh viewer 双评审地板维演进：首轮 A/B 爆炸 2.0、
传送门 3.0/3.5、闪电 2.5、治愈 2.0/2.5（before 1.0）；
多轮一机制变量修（normal 球壳剪影、bolt 分叉、删治愈
实体光锥、地面填充光池、机位收紧）后终评 F/G 爆炸
2.5/3.0、传送门 3.0/3.0、闪电 2.5/3.0、治愈 2.0/2.5。
**四道均未达 3.5 画面门，不宣称完成/精致**；瓶颈为
主体形态与环境受光先验（火球偏扁烟壳不包、门中心透、
主弧细、治愈螺旋不读），非机制缺件。单测
tests/particle-fx.test.mjs 107/107，全量 tests 61 份
全绿，drift-check --strict PASS。PARTIAL：逐粒子事件
生子/pivot·texIndex·非均匀 scale/spawn shape 解耦/
fixed-axis/strip 沿长曲线/网格碰撞/distortion/SDF·
Point Cache·Vector Field/recorded bounds/camera fade/
rate 状态机/flipbook 导出。UNVERIFIED：Capacity 硬上限、
GPU Event 17.x 模式清单、移动/Web 矩阵、Point Cache
细节、真 GPU/WebGPU 帧时间与移动性能。未打包。

## 20. 2026-12-19 OpenAI human oversight 吸收（监督测量）
原文抓取成功（官方自述、内部数据）：设计决策 16× 增长、披露率
<50%、最重要决策理解答对 51%、自评与理解无关（p=0.59）。
真缺口落地 validation-protocol §12：D1–D5 决策分级、D2+ 强制
披露清单与披露率、静默改分母/指标判缺陷、无人反对与自评不作
监督证据、证据包含负向清单。未吸收：内部问卷方法本身（无对应
人群）、L4/L5 频率结论（本包 D5 已归用户）。效果未测：披露率
抽查尚未跑，首个长任务报告起执行，标 UNVERIFIED。

## 21. 2026-12-19 粒子主体形态打磨 round2（过 3.5 画面门）
用户拍板继续打磨 §19 四道练习。参考研究先行（真实爆炸/
闪电照片与成品 VFX 形态拆解，数值靶为 estimated/tuned
非实测，研究原件 round2/REFERENCE.md 未随包）。通用件
新增：bandCount/bandShift 分组（双螺旋）、lift 整层上升、
radialProfile column/cone、地面反馈 cracks/rune 模式、
normal 混合 alpha 与亮度 energy 解耦（烟壳可在亮背景
成暗外缘，此前烟恒半透明是灰盖根因之一）；配方层：
爆炸烟壳中层序+火窗/蘑菇茎/二次爆、传送门暗 normal
内盘+rim 环管、闪电芯晕增粗+环境闪光同步、治愈双螺旋
丝带+柔光柱。规格 §1.10 增主体形态判据。诊断教训：
爆炸顶部 tan 菜花团主犯是 debris 层（渲染放大 3 倍），
逐层隐藏+像素量测定位，非烟层。
盲评证据（fresh viewer 双评、旧图锚同批混入、六维地板
维定 verdict）：盲1 H/I 门/闪电 3.5/3.5 过门，爆炸
3.0/2.5、治愈 3.0/3.0 未过且爆炸未胜旧锚；只修 FAIL
（烟壳碎斑->团块、碎片再减、丝带加粗、光柱去盒感）后
盲2 J/K 四道新图地板维均 3.5/3.5 过门，旧锚爆炸/门/
闪电 3.0/3.0、治愈 2.5/2.5，同批全胜。地板恰 3.5 非 4，
不宣称宣传图级；剩余缺陷：爆炸内部均匀软团缺明暗
结构、门静帧旋转靠纹理、主弧细直靠辉光、治愈光带
片状/中部过曝糊连。exact demo 重建 headless 实操
errors=[]、四图与盲评候选 md5 一致；particle-fx 单测
111/111、全量 tests 61 份全绿、drift-check --strict
PASS、包内图 0。PARTIAL 沿 §19 清单不变。UNVERIFIED：
真 GPU/WebGPU 帧时间、移动性能、用户本人判定。未打包。

## 22. 2026-12-19 决策披露率首次抽查（§20 效果回填，PARTIAL）
口径：回溯抽查 §12 落地前三轮（Ground6 §16、swash §17+续、
Geolo §18 末条），分母=各轮 validation report/台账可枚举的
D2+ 设计决策共 26 项（Ground6 10、swash 两轮 10、Geolo 6），
披露面=用户可见汇报要点（摘要压缩可能低估，属本抽查上限误差）；
同模型自查非独立审计。结果：四要素全披露（改了什么/为什么/
备选/可逆否）0/26——备选与可逆几乎从不写；至少提及 19/26
（73%：Ground6 5/10、swash 8/10、Geolo 6/6）；D3+ 至少提及
10/13（77%），未达 §12 目标 100%（回溯口径，规则当时未立）。
真静默（报告/台账/汇报皆无）0 项；未浮出 7 项全是「报告有、
汇报未浮出」，最重两项：①Ground6 跨题泛化用场景层等价自实现
而非入包生成件本体（泛化证据测的不是入包件，汇报只给了
+0.48/废墟 −0.30）；②Ground6 首渲后抬剂量再盲评（极地成立、
废墟抬过头）与新增「地面专项」指标 +1.08（汇报只报质量
+0.30 压线，专项口径未浮出）。另：阈值/有效门/seed 集的
预注册时点三轮皆未记录，事后定门无法排除，记披露缺口。
判定：三轮原已 PARTIAL，无需再降；§12 规则可测（分母可枚举、
两口径可算），但四要素对 D2 全量要求产出 0% 全披露率、
区分度差——建议（未改规则，待用户拍板）：D3+ 四要素全写，
D2 只写改了什么+为什么，备选/可逆仅 D3+；汇报模板最小修正=
结论后附「决策清单」≤8 行（D3+ 逐项一行、D2 合并一行带
report 指针），负向清单沿既有 PARTIAL/输轮写法。效果判定：
披露纪律 PARTIAL 成立（无静默、提及率 73%），全披露与
D3+ 100% 未成立，下一轮长任务起按模板执行后再抽查。

## 23. 2026-12-19 披露规则分级修订（用户拍板，效果未测）
§22 抽查建议经用户 2026-12-19 拍板采纳：validation-protocol
§12.2 改为 D3+ 四要素全写（改了什么/为什么/备选/可逆否）、
D2 只写改了什么+为什么（不可逆或备选代价显著的 D2 升按
D3+）、汇报结论后附决策清单 ≤8 行（D3+ 逐项一行、D2 合并
一行带 report 指针，超行先合并同类 D2 不砍 D3+）。D3+ 目标
100% 与未披露降 PARTIAL 不变。效果 UNVERIFIED：下一轮长任务
按新模板执行后再抽查披露率，测前不宣称改善。未打包。

## 24. 2026-12-19 Unity VFX round3 冲4分 (未达, stop)
四道三轮双 fresh viewer 同批锚盲评: 终评地板维爆炸
3.5/3.0、门3.5/3.5、闪电3.0/3.0、治愈3.0/3.0, 同批锚
3.0/3.0、3.0/3.0、3.0/3.0、2.5/2.5。未达4.0, 不冒充。
新机制 detail/segments/taper/lobe 入 particle-fx 通用件
(115单测)。瓶颈归因: 舞台/形体先验>机制。证据
research/unity-vfx/round3/ (REFERENCE3/VRE-LOG/shots)。
真GPU UNVERIFIED, 未打包, 案例8效果待用户判定。

## 25. 2026-12-19 Ground6 本体复测/接触合并/废墟剂量（PARTIAL）
本体跨题复测（生成件本体，非场景等价）：1胜3负均ΔQ-0.09，新题
-0.04，未复现场景层+0.48；校准剂量只到-0.08，瓶颈表达面
（地面无位移/势与种类写死/pebble废墟极地0放置）。表达面修复
（heightFn位移默认开、channels势注入、kinds种类注入、B weights/
microAmp/mask、pathBand）后废墟+极地复渲Δ+0.10/+0.10自盲
PARTIAL压线，银杏/峡谷未复测不宣称泛化。接触贴片合并：
F draw241→176（对A+6%），像素max差2/255。披露新规则首轮：
抽查准备就绪（分母盲枚举/四数口径），正式抽查待主汇报齐备，
效果仍UNVERIFIED。证据 validation/ground6-retest-20261219/。
真GPU UNVERIFIED，未打包。

## 26. 2026-12-19 披露率正式抽查（新规则首轮，PARTIAL）
对 §25 Ground6 复测轮正式抽查（prep 预登记 D3 6/D2 8 +
废墟剂量落盘补登记 + 触发词补登 4 项，家族合并主口径
分母 D3 10/D2 14 共 24；非盲同模型自查，聊天汇报原文
未提供，汇报面以 §25 摘要计，压缩可能低估）。report 面：
D3 四要素齐 5/10（CM 2/2、RD 3/4、CB 0/4 全缺备选明写）、
D2 两要素齐/可拼 10/14，CM/RD 报告决策清单各 6 行 ≤8
首次合规，CB 报告无清单。汇报面（§25 无 ≤8 行决策清单，
模板不合格）：浮出 10/24（42%，D3 8/10、D2 2/14），
全披露严格 0/24、宽口径（提及+指针+要素齐）5/24，
D3 目标 100% 未达；未浮出最重 RD 首渲迭代再盲评、
CM 色偏不修、CB 银杏不同帧。时点仍几乎未记录（仅
2 项事后声明），及时披露可证 0。对 §22（提及 73%/
D3 提及 77%/四要素 0%）：口径与披露面不同不可直接比
改善，硬事实为报告层清单模板已执行、汇报层清单仍缺、
时点缺口未修。判定维持 PARTIAL（新增披露因由），
效果 PARTIAL：规则报告层部分生效、汇报层未生效，
不宣称披露率改善达成。证据 validation/polish-20261219/
disclosure/report.md。未打包。

## 27. 2026-12-19 PARTIAL 短板逐轮单变量迭代（子任务 D，PARTIAL 不摘）
证据 validation/polish-20261219/partial-iterate/（盲图+key+metrics+
report）。同模型自盲（先评分后开钥匙）、SwiftShader、真 GPU
UNVERIFIED，未打包。swash 远海场：whitecapWeight 软饱和新件，
gain3/6 与线性14 同分 2.5、80/120 平台 2.75，默认 gain80 入包
+单测 72/72。weather front：frontDark 新旋钮，0.85 两轮 3.0 胜
1.0/0.72（2.75）与 0.5（2.5），默认 0.85；与 rain 命名仍未完全
分离。poseidon/ocean ageToneFloor 旋钮暴露（0.68/gpu0.66 默认
不变），rough 机位 0.40–1.0 两轮全平停迭代，归因机制（覆盖太
稀）非先验，勿再调此向。geolo/材质地板/评价器 held-out 本轮
未动（需真独立评审/跨题，见 report 决策清单）。

## 28. 2026-12-19 Astra Worlds 挑战站+六世界吸收（PARTIAL）
用户给挑战站 URL：SPA 文本抓取只返回 Loading，
站内案例清单未确认存在（需 live browser 渲染，
不下不存在结论）；公开源确认 72h 挑战 12-18 开
12-21 noon PT 截止、<3min walkthrough 提交（官方
宣传+第三方转述）。六世界（Huski 12-15，挑战前
实作非参赛作品，作者自述无失败分母）：自由女神
扫描锚定/金门 GIS+塔距1280m/竹林纯程序化/
泰姬陵对称倒影/Apollo NASA 模型/地铁 364 人。
去重：11 项（六世界+宣传五场景）仅竹林主题已
在库（kyoto-bamboo 三条），其余 10 项新案例；
579 报告不列案例名，判定以 cases.jsonl 为准。
真增量入包：representation-routes 路线 F 真实
数据锚定+地标可识别性门+时间盒协议、
camera-and-interaction §7 相机飞行交付契约。
宣传片 CGI 不作能力证据；耗时/成本/fps 作者
自述不作定数。held-out 金门三列（bare/skill/
原版）：自评 bare 1.3→skill 3.0（原版锚约 4.6），
结构维 1.5→4.0、识别门 skill 过 bare 不过；
差距在地形/水面/阴影/雾，飞行九镜头未验，
单人自评待盲评。证据 validation/
astra-worlds-20261219/。真 GPU UNVERIFIED，未打包。

## 29. 2026-12-19 Astra Worlds 画廊 96 投稿逐个提炼（PARTIAL）
用户给挑战站画廊 URL，要求逐个分析、挖掘
理论、强化技能包。只读研究：元数据 96 条、
封面 95 张；58 个带可玩链接世界的同源代码
做隔离镜像静态文本分析（未运行任何外部
代码），38 个纯视频投稿只有封面与描述。
弃用的口径：原始关键词计数（three.js 库
污染）、按类名调用点普查（压缩后失效）、
界面文案普查（托管壳与框架运行时污染）。
采用口径：结构事实（58 可玩/38 视频/9 单
文件/46 含 three.js/32 自定义 GLSL/0 source
map）、逐世界定性机制附证据名、96 条描述
文案统计、95 张封面目视谱系。许可证：作品
均未声明，只提炼抽象机制，生成件全部原创
（教科书公式+自选起始带）。真增量入包：
规格 1 份 astra-gallery-mechanisms；systems
六件 locomotion-system / nav-system /
audio-scape / quality-governor / camera-feel /
stylize-system；detail 四件 leg-locomotion /
gameplay-kernels / delivery-kernels /
software-raster。状态：单测通过（运行取
数，不存放）；独立评审待定；全部未实渲
验证；audio-scape 只有信号统计证据、无
听测；quality-governor 阈值为起始带、无
真机数据。取证缺口：#37 源站 401，#55/
#67/#71 平台沙箱、#53 引擎资源包、#93
混淆+反调试，游戏内机制不可提炼。票数不
作质量依据（96 个中位 1）。对世界生成效果
的提升未做 held-out 对照，不宣称。

## 30. 2026-12-19 Camellia 提炼（PARTIAL）

jeantimex/camellia（MIT，e69dcf4）只读文本三线深挖（几何/渲染/材质验证），未运行其代码；wide 外部依赖与雨纹外部改编只学契约。原创四件 systems/flower-organ、detail/ray-bvh、detail/caustic-grid、detail/thin-sheet，规格 spec/camellia-mechanisms.md，单测 tests/camellia-kernels.test.mjs 30/30（含 BVH 与暴力 200 射线全等、均匀焦散场守恒、隐藏瓣不借邻瓣色）。held-out 木槿五瓣+玻璃焦散 CPU 实渲（包外 validation/camellia-20261219）：skill 杯形双层+背光透射+桌面焦散，bare 平瓣无焦散；地板：瓣间暗缝、焦散呈光斑非图案、玻璃仅轮廓。未独立评审，真 GPU UNVERIFIED，不宣称达标。事故闭合 2026-12-20：bare.png/skill.png 单图曾为 2026-12-19 14:24:19 花瓣未绘出的旧运行残留，与 14:24:32 定版重跑的 grid/PPM 不一致（scene.mjs 只写 PPM，临时 PNG 步骤漏刷单图；grid 左/中列与 PPM 逐像素相等，错在单图不在 grid，文字结论不受影响）；已重跑 scene.mjs 字节级复现 PPM/metrics，新增 export_png.py 同源重出单图+grid 并逐像素断言一致、亲眼核对，详情见 validation/camellia-20261219/report.md。包内 0 图、无错图引用。PARTIAL 不摘。

## 31. 2026-12-19 Vitrine 评估吸收（PARTIAL）

felixpy/vitrine（MIT，Copyright 2026 Felix Yang，41159a4）只读文本
三线深挖（5 技能 references 约 3970 行+五场景 276 文件约 5.9 万行），
未运行其代码；上游引用不在其 MIT 覆盖内，瓦片端点不照搬，经验阈值
作者自述不作硬门。评估：骨架为诊断方法论，效果层大面积重叠，真增量
在存储量语义/光栅 portal/平面反射/斜率矩/受控比较/飞行辅助/接触
账本/声音传播/Blender 管线。原创五件 detail/portal-render、
planar-reflection、slope-moments、comparison-gate、flight-dynamics，
规格 spec/vitrine-mechanisms.md，单测 tests/vitrine-kernels.test.mjs
40/40（斜切代回近平面、斜率方差 0.04/0.01、drift 判读、协调转弯率）。
held-out「雨后石板广场双门回廊」CPU 示意三列（包外
validation/vitrine-20261219，非真渲染、地板弱已标注）。接触账本/
声音传播/Blender adapter/WebGPU 粒子压实登记按需吸收未落件。
未独立评审，真 GPU UNVERIFIED，不打包不 push。

## 32. 2026-12-19 迭代升级：证据层+地板门（PARTIAL 子集升格）

三线并行（包外 validation/upgrade-20261219/{A,B,C}）：A 数值核交叉
验证——software-raster 与独立解析 oracle 200 三角 327.68 万像素零
分歧、透视误差 3e-8；audio-scape 谱/传递函数/遮挡截止实测比 1.000、
混音峰值 ≤-0.45dBFS（听感仍 UNVERIFIED）；quality-governor 模拟
设备矩阵修复极限环（换档 68→14、慢帧 6.9%→2.4%，slowMs=20 实为
约 50fps 目标）；delivery 故障注入 18 剧本+fuzz 20000 零违规。
B 主体分离地板门 tools/subject-separation-gate.mjs（占幅/有效分离
占幅/ΔE/轮廓梯度，阈值校准 n=16（11 真图+5 合成）、含 held-out
3 张 declared 判定 n=19 误杀漏检双零——2026-12-20 查实对齐旧写
「校准 n=19」，auto 封顶 WARN）；held-out 山间缆车 bare FAIL→按门修正 PASS，有效分离占幅
×288。C 时序回放量化 25/26 达预声明靶（camera 稳态滞后 1.18m 未达
自设 1.0m 如实保留）、变异审计五件 59/59+replay 7/7。真 bug 共修
8 处（billboard fringe/双耳截止/governor 极限环/leg 微尺度 IK/
replay 克隆丢类型/jumper 二次起跳/两处静默语义）。升格仅子集措辞
（verified-analytic/signal/in-model/contract、时序回放量化），十件
无一摘 PARTIAL：真独立评审、真机、听感、GPU 交叉仍缺。附带发现
camellia bare/skill 单图 PNG 与 grid 不一致（门正确 FAIL），已于
2026-12-20 核查闭合（见 §30 事故闭合）。未打包未 push。

## 33. 2026-12-20 卡兹克圆明园工作流帖吸收（PARTIAL）

X 直达被域策略拦，经公开转载（inspirationworld.ai 英译全文）核对，
与帖时间 2026-12-18 吻合；是否与原帖逐字一致未确认。帖中
33GB→2GB、965GB→29GB、35% 重复、48h 配额为作者自述单例，
不作定数。评估：与 perf-tiers（运行时帧预算）/director-protocol
（生成预算分配）/quality-governor（运行时画质）不重叠，真缺口为
生产期资源治理。原创 detail/production-governor + 规格
spec/production-governance.md，单测 tests/production-governor.test.mjs，
held-out 海港夜市 8 镜头模拟（包外 validation/khazix-20261220）：
全并发峰值 128GB→分波 46GB、资产去重省 75.7%、回收 160GB
不误删源/终渲。真机生产/Blender/农场链路 UNVERIFIED，未独立评审，
不打包不 push。

## 34. 2026-12-20 Unity VFX round4 重做舞台冲4分 (未达, stop)
概念案A/B/C独立评审B暗舞台胜(均3.8/地板2.5),胜案=B方向+A神殿结构。
新件systems/vfx-stage+主体实体芯,规格§1.10增舞台判据,单测80份。
三轮双盲(round3锚):blind2四道全3.5/3.5胜锚3.0/3.0;blind3终评
爆炸3.0/3.0门3.5/3.5闪3.5/3.5治3.0/3.0。4.0未达差0.5-1.0,
瓶颈形态精致度+柱体死黑。分离门sep强但轮廓梯度FAIL(软辉光)。
证据research/unity-vfx/round4/。真GPU UNVERIFIED,未push未打包,
案例8效果待用户判定。

## 35. 2026-12-20 Unity VFX round5 换形态路线冲4分 (未达, stop)
每道3表示法候选(爆炸体积壳/传送门隧道/闪电管几何/治愈有机花芽),
新件systems/vfx-forms+单测,tests81份。blind1双评新图全输或平round4锚
(3.0-3.5,熔岩球/贴纸盘/霓虹管/塑料白菜),纯换形态证伪;混合轮blind2
爆炸3.5/3.0胜锚,余三道3.0/3.0不胜锚。4.0未达差0.5-1.0,stop。
负向知识:实体表示法不自动提升精致度,旧成立件(盘面涡旋/锯齿芯/
螺旋时序)不可替换只能增补。证据research/unity-vfx/round5/。
真GPU UNVERIFIED,未push未打包,案例8待用户判定。

## 36. 2026-12-20 Unity VFX round6 资产精细度 (未达4.0, stop)
骨架/机位/峰值冻结,新件systems/asset-detail+单测,tests82份,规格
§1.10增资产精细度判据。blind1 B(hi)爆炸/闪电/治愈胜锚(3.0/3.5,
3.5/3.5,3.0/3.5 vs 锚2.5-3.0),门全3.5/3.5平;blind2 final克制版
四道全输/平锚。负向知识:三角~4x+1024四图地板维仅+0.5三道,
克制(降噪降亮)不等于精致且压暗柱面。4.0差0.5-1.0归因审美先验,
stop。demo默认最佳组合(hi/hi/hi+门base),默认帧与候选逐像素一致。
证据research/unity-vfx/round6/。真GPU UNVERIFIED,未push未打包,
案例8待用户判定。

## 37. 2026-12-20 72h 10 例测试 + 六条改进（PARTIAL）
72 小时内 Astra 案例 10 例软件单帧 Lite：skill 10/10 胜 bare，
双评审盲评 20/20 确认，地板盲评 2.03（自评 2.45 高估 0.4），
材质维 1.55 全线地板。口径警告：仅 2 例逐字 prompt、8 例题材
重构，原版列文字锚——测流程完整性非画面上限，该批结论已按
validation-protocol §14.0 作废口径、引用须带标记。六条改进
落地为机械门：material-floor-gate（路线 E 默认启用/逐件标定
强制/平涂 FAIL）、score-calibration-gate（自评扣 0.4/差>0.2
冻结复评）、frame-gate 剪影+构图 lint（已知缺陷 6/6 全抓）、
validation §14 双齐入选门+等预算 D 列。held-out 雾中灯塔门
行为正确；材质盲评 ≥3.0、自评差 ≤0.2、净增益实跑未验证，
PARTIAL 不摘。tests 84/85 份（当轮 84）。

## 38. 2026-12-20 近 5 天 prompt+演示双齐 10 例 + 保真修复复测（PARTIAL）
口径：2026-12-16 至 12-20，A 级 7 例（prompt 全文+截图同页）
+ B 级 3 例（聚合站转录、原帖未回溯，分段报）；严格双齐仅
7 例，12-20 当天无双齐新案例，不硬凑。软件单帧四评审盲评：
skill 五维 3.01 vs bare 1.54、地板 3.39 vs 2.88、材质 2.18、
胜负 40/40。保真偏差实测：5 例身份件缺失/违硬约束/数量不符，
故只证明规格化构成胜朴素构成、不证明 prompt 复现。修复四
杠杆落 prompt-fidelity-gate（保真清单/表示默认 3D/密度负空间/
禁 generic-black-label）后挑 01/05/07 完整实渲复测：双盲评
6/6 胜旧帧、新五维 4.15 vs 旧 3.00、材质 3.83 vs 2.00、保真
全齐；地板旧帧反高（4.42 vs 4.00，3D 化主体变小付可读代价）。
原版列 9/10 有图（03 缺失标注），帧时机不统一不打百分比。
tests 85 份。

## 39. 2026-12-21 10 轮视觉打磨 + 模型/技能根因拆解（PARTIAL）
三题（01/05/07）逐轮单变量打磨：r10 vs r0 盲评 6/6 胜
（3.83 vs 3.27），但 r5 在 01/07 胜 r10——前 5 轮（占幅/大
平面/语境/饱和/接触影）真增益，后 5 轮过头；无中途盲评
执行者看不出拐点，批评质量证据。根因计数：72 份 spec
1.66MB 装不进单次执行（检索未入账）；10 门仅 4 个真看像素、
声明门查自己写的声明；145 adapter 最近实渲 0 组装。剩余
差距估计：先验 35–45%、强制力 15–20%、组装 10–15%、搜索
10–15%、检索 5–10%、批评 5%（估计非实测分解）。回填：
保真门 composition 三声明、三声明门进 verify L1 聚合、
assembly-ledger 组装率/检索对账（validation §15.6/15.7）。
终帧 r5/r10 取舍未定版，不打 Astra 百分比。

## 40. 2026-12-21 光照四维（光照/地面反光/阴影/模型精细度，PARTIAL）
用户指认四维后逐题量化：05 中间调饥饿（p50 0.078 vs 原版
0.150、dark08 0.509 vs 0.156）、01 无 IBL 洗亮（environment
=null、平涂 0.878 vs 0.824）、07 洗白（对比 0.116 vs 0.143）；
edge 密度不判精细度（05 我方 0.108>原版 0.074 雨丝虚高仍输）。
改进（构图不动）：程序化 IBL+曝光/hemi 下调+反光对位+粗糙度
分区+接触影双层+主体细节件，双盲评 L 4.08 vs base 3.58、
5/6 胜（05 反光维 4.5–5.0、07 双胜、01 一负一险胜偏暗伤
可读）；05 中间调像素仍 FAIL 如实保留。回填 render-quality
§5 光照四维审计+declare lighting4+frame-gate 像素审计
（--scene/--ground-roi，n=3 tuned PARTIAL）。同轮远端 main
d67faae 三方合并入本地（冲突 1 处手工解），本地未 push
增量全保留。drift --strict PASS、tests 85/85。真 GPU/真独立
评审/听感仍 UNVERIFIED/PARTIAL。
