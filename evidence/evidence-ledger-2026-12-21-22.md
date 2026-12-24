# 效果证据台账明细 §41–§52、§54

2026-12-21 至 12-22 的逐轮完整记录：今日案例与 trigger 假触发、比例/水体/色彩、材质与感知机制吸收、粒子 expand1/expand2、分镜头与管线契约、Windows CLI 修复、trigger 预检与 specLoad、Standard 10 例全流程复测、00GameDevs 玩法特效、黑洞透镜与冲击帧 post 闭合。§53（PBR 全覆盖）明细在包外 `validation/pbr-full-20261222/report.md`，不在本文件。

本文件收 `spec/evidence-ledger.md` §41–§52、§54 的完整逐轮记录，
章节号与主台账一致，引用写「evidence-ledger §41」
等原号；主台账同节是结论索引，旧结论被后续轮次推翻或收窄处
以主台账索引的标注为准，本文件原文保留当时口径。数字口径
警告见主台账 §5，引用本文件任何定数前先读。证据图与逐题
原始分在包外研究目录，不随包分发；真实 GPU 帧时间全程
UNVERIFIED（SwiftShader 软件渲染）。

---

## 41. 2026-12-21 今日案例抓取 + 10 例三列测试（PARTIAL）

今日严格双齐分母：三路检索一致，12-21 当天完全核实仅
黑洞 shader 1 例（dev.to frozen prompt+live sandbox）+
SOLARA BAY 条件通过 1 例（prompts 在仓正文未亲核）；
Prompt Warehouse 当日新 Astra 件 0。不硬凑，输入集=
今日 2 + 近邻未测双齐 8（#1049 12-20、#1016/#1007/#992
12-19、#905/#900/#918/#921 12-15），真实日期逐例标注
分段报。软件单帧双盲评：skill 20/20 胜 bare，五维
2.91 vs 1.69、地板 4.23 vs 2.60、材质 1.8 仍地板维；
胜靠密度/可读非质感。原版列 8/10 有图（黑洞/SOLARA
文字锚），差距共性：原版真 3D+3/4 机位+首帧菜单/肖像
帧型，我方侧面立面平面构成、窗光密度均匀、模型细节
先验地板。回填：prompt-fidelity-gate composition.shot
（帧型+方位角 18–65° 起始带，validation §15.6）+pitfalls
首帧帧型错位坑。投入不对称+同模型自盲+软件单帧，
不打 Astra 百分比，效果层 PARTIAL。

## 42. 2026-12-21 比例/水体/色彩三方向打磨（PARTIAL）
检索三路:比例缺绝对尺度锚、水体缺风格化路由、色彩缺OKLCH/color
script。入包 detail/scale-audit+water-style+oklch 三纯核与
visual-design §8/water-rendering §20/color-and-light §14,单测14项。
Standard一题(巨物灯塔)trigger PASS、组装真import、盲评skill
3.2>bare2.4、3.7>bypass2.8;CVD门首跑抓protan太近并修复;
尺度估读45/32=1.4带内但bypass反更准,锚增益未证实。起始带
tuned,真人CVD/真GPU UNVERIFIED,效果层PARTIAL。

## 43a. 2026-12-21 GameDev-AI 材质目录吸收（PARTIAL）

csdjk/GameDev-AI（MIT，HEAD 2377e42）46 skills 盘点分类：
材质 5+薄膜吸收、后期色彩 15 已有覆盖不重复、VFX 演出
21 题材堆积不做、系统 5 登记缺口候选（fog-of-war/
mesh-painter）。只学机制不复制代码资产。入包
spec/gamedev-material-mechanisms + detail/material-effects
六纯核（溶解存活侧边/菲涅尔边光/MatCap 解析捕获/流向
双相位/三平面/薄膜干涉）+ declare 审计，单测 11 项。
Standard 材质实验室实渲：trigger PASS、保真 PASS、
组装率 0.429 真 import、frame WARN（oversat），
双盲评 skill 3.4/3.3 vs bypass 2.5/2.8、材质 4.0 vs
2.0/2.5。单题实验室帧+自盲+SwiftShader，效果层
PARTIAL，真 GPU UNVERIFIED。未打包未 push。

## 43b. 2026-12-21 四链接方法论吸收（PARTIAL）
cloud-atlas(MIT)/tideclock(无许可)/tornasol-orbita(无许可)/
spider-view(无许可)只读深挖,共同方法论=单一事实源多投影。
入包 spec/perceptual-world-mechanisms+detail/perceptual-kernels
(交接权重/weather四通道/单相位时钟/谐波分潮/循环闭合/光谱
错位/等值带/尺度揭示/感知波包/步态逆解/分层快门),后三者
只学思想原创重写。Standard实渲见 validation/perceptual-20261221。
真独立评审/真GPU/听感/真实潮汐数据 UNVERIFIED,效果层PARTIAL。

## 44. 2026-12-21 粒子效果拓展 expand1 八道 (PARTIAL)
vfx-recipes 4→12 道: flame-jet/frost-nova/arcane-missiles/shield-bubble(+makeShieldBubble fresnel半球)/tornado/fireworks/holy-beam/soul-dissolve,机制族真不同,复用particle-fx scrub纯函数不变。trigger预检PASS(Standard,specLoad204579/262144)。两轮实渲(r1白洗→r2降glow饱和),同舞台机位1920×1200,双盲评混锚地板维见研究expand1(证据图未随包)。分离门boundary多FAIL(软辉光轮廓,阈值未调)。tests particle-fx 134/134,drift PASS,真GPU UNVERIFIED。画面未达3.5门者如实保留PARTIAL,不以机制沉淀冒充画面达标。

## 45. 2026-12-21 分镜头渲染元素对照吸收（PARTIAL）

用户分镜头对照表（10 镜头/6 类/实时降级三条）逐项盘点：
五类主体已覆盖，真缺口在镜头级契约（光晕全包 0 命中/
参数曲面 0/裁剪构建 0/转场无核/SDF 文字无核）与小尺度
介质解析核（嵌套色散/液滴弯月面只有定性提及）；FLIP/SPH
为 PIC-lite 近似、真光追与逐物体运动模糊纯核仍缺，登记
不冒充。入包 spec/shot-element-mechanisms+detail/
shot-elements 九核+declare 审计，单测 14 项（探针抓液滴
微米尺度 toFixed 归零并修）。Standard 实渲见
validation/shot-elements-20261221。未独立评审、真 GPU
UNVERIFIED，效果层 PARTIAL。未打包未 push。

## 46. 2026-12-21 六技能框架对照吸收（PARTIAL）

用户发六技能框架（Look-dev/无头脚手架/自检闭环/仿真近似/
Profiler/分镜合片）。盘点主体已覆盖，只补真缺口四件：
spec/pipeline-contracts+detail/pipeline-contracts（坐标系
手性/单位/版本契约、拼接板完整性账、SSIM+画质帧时双门+
瓶颈树、镜头元数据+音画对齐），单测 10 项。Standard 实渲
validation/pipeline-contracts-20261221：trigger PASS、
board coverage=1、bypass 当优化双门 FAIL（SSIM 0.429）。
阈值 tuned、真 GPU/profiler UNVERIFIED，PARTIAL。未打包未 push。

## 46b. 2026-12-21 交互高度场水体吸收（PARTIAL）

evanw/webgl-water（源码头 MIT、仓内无 LICENSE、资产许可
未声明，只学机制原创实现）：真缺口为交互状态演化与焦散
同源同步。入包 spec/water-rendering §21+detail/
water-heightfield（波动方程/CFL/冲量/排开体积/微分面积
焦散 C2.5/Snell-TIR），单测 10 项。Standard 实渲
validation/water-heightfield-20261221：首轮盲评 1-1，
修一轮后 2/2 胜 bypass（3.0/3.4 vs 2.7/2.9），地板维
仍低于 bypass 如实保留。verify smoke 并行超时未冒充，
drift PASS。未独立评审、真 GPU UNVERIFIED，效果层
PARTIAL。未打包未 push。

## 47. 2026-12-21 粒子形态语言升级 expand2（PARTIAL）

expand1 八道双盲 0/8 过 3.5 后：形状库 tongue/crystal/mote/
wisp/floc+拖尾 streak/trailFade/headTaper+成形体喷口/冰刺/
护盾内芯，规格 §1.10 形态语言判据，单测 particle-fx 145。
双盲两轮 20 图混批（expand1 锚+旧四锚）：round2 地板
2.5–3.0、0/8 过 3.5，护盾/灵魂对锚 +0.5 量级；round3
参数轮回退已回滚。分离门 3 WARN/5 boundary FAIL 如实。
全量 tests 91/91、drift PASS、包内图 0。真 GPU UNVERIFIED，
效果层 PARTIAL。未打包未 push。

## 48. 2026-12-21 Windows CLI 三门入口修复 + verify BLOCKED（PARTIAL，2026-12-22 整理补登）

病灶（Windows 实测报告）：三声明门 prompt-fidelity-gate /
material-floor-gate / score-calibration-gate 入口判断用
`file://${process.argv[1]}` 拼接，Windows argv[1] 为
`D:\...` 反斜杠+盘符，与 `file:///D:/...` 永不相等，CLI
静默 exit 0 无输出——坏 JSON 也不报错，门等于没跑。修复：
三门统一改路径比较（resolve+realpathSync 对
fileURLToPath(import.meta.url)，win32 大小写不敏感）。
verify 侧堵三处降级：runGateJson / runSeparation /
runDensity 无可解析 verdict（门无输出 exit 0 等）一律记
BLOCKED，不降 WARN 静默漏检、不假 PASS；self-test 负对照
gate-no-output-blocked-not-warn 锁定。修复当时本地 tests
85 文件全绿（历史计数，其后增量见 README 当前态）。
Windows 真机未亲验（UNVERIFIED），待 push 后真机复测
三门坏 JSON 非零退出+verify BLOCKED。机制修复无效果
宣称，PARTIAL 不摘。未打包未 push。

## 49. 2026-12-21 trigger 预检 + specLoad 装载规则（PARTIAL，2026-12-22 整理补登）

病灶：§41 的 10 例以软件 2D 单帧手写、零
declare/灰模/候选/adapter/门禁却标 skill 臂，技能未被
触发；且 spec 库存装不进单次执行，「全读」不现实、
「凭记忆」无账。修复两件（spec/validation-protocol.md
§14.6/§14.7，SKILL 段 1 路由输出 trigger plan）：
① trigger 预检 `node tools/verify.mjs trigger
<trigger-plan.json>`（纯核 validateTriggerPlan，负对照
进 self-test）：档位/claim/管线/表示/必备段/概念与变体
数/adaptersPlanned/specsRead/gatesPlanned 开跑前逐项判；
软件 2D 单帧或零组装只能标 skill-heuristics-lite 且
claim=process-only，标 skill 作效果结论 FAIL；批量成本
超预算减题数不降单题档位，报告缺触发账效果结论封顶
PARTIAL。② specLoad 装载预算：core 必读集按原型定
（画面类 routing+visual-design+object-analysis+
render-quality）/primary 题材主 spec 至少 1 份/onDemand
逐份带 reason，三层必填、跨层去重；逐份按整份文件字节
实测计账，totalBytes 声明须等于实测和，budgetBytes
不得超档位上限（Lite 196,608B / Standard 262,144B /
Pro 393,216B，tuned 起始档），超支减 onDemand/换主
spec/升档不抬上限；装载清单与 specsRead 双向对账
（用了没装/装了不用均 FAIL）；无 specLoad 旧 plan 不
FAIL、记 warning 且结论封顶 PARTIAL，effect 结论须补
specLoad 才许 PASS。证据边界：门只查声明清单×文件
字节×specsRead 一致，不证明 spec 真读入上下文或读懂；
装载达标不等于检索精准。无效果宣称，PARTIAL 不摘。

## 50. 2026-12-21 Standard 10 例全流程复测（PARTIAL，2026-12-22 整理补登）

输入集同 §41（今日双齐 2 + 近邻未测双齐 8，日期逐例
标注）；先按「减题数不降档位」跑 3 例
（#900/#1007/#992），本轮补跑其余 7 例 Standard
全流程合并 10 例。触发账（补跑 7 例逐例可查）：
trigger 预检 PASS utilization=1、specLoad 分层字节
实测均 ≤262,144B（143,427–256,771B）、concepts 三案/
object-spec/declare 保真逐条/gray/variant-a,b,c/frame/
bypass 段产物齐、真 import adapters 组装率
0.308–0.500 机械对账、gates.log 门全跑；fidelity
PASS 与 PARTIAL 混（未亲核 unverified 如实），material
门全 PARTIAL 封顶（无盲评材质分入账+routeE waiver）。
双盲评（左右随机、两评审、key 事后解；同模型族自盲
非真独立）：补跑 7 例 skill vs bare 14/14 胜，五维
skill 约 3.99 vs bare 约 1.66，材质约 3.6，地板约
4.6；合并 10 例 skill vs bare 20/20 胜，五维约 4.0，
材质约 3.65（§41 软件单帧批五维 2.91、材质 1.8——
档位与管线不同，不作同口径增益拆分）。bypass 对照
7 例 skill 8 胜 / bypass 4 胜 / 平 2（共 14 判）：
IBL/反射剂量多题偏弱或过头，如实保留，下一杠杆
IBL 剂量标定。#1016 frame FAIL（夜景中间调饥饿）
保留不调阈值。与 Astra 差距亲眼（原版最后一列）：
帧型/构图/身份件基本对齐，差在模型精细度、光照
中间调、地面反光细腻度、环境密度；01/02 Astra 无
静态图文字锚不凑图；不打百分比。报告终验当时
drift --strict PASS（72/10/85 历史计数）、tests 85
文件全绿，其后多线增量计数以 README 当前态为准。
SwiftShader 出图真 GPU UNVERIFIED；效果层 PARTIAL
不摘。来源（包外）：research/astra-theory-kb/
validation/standard10-20261221/report.md。未打包未 push。

## 51. 2026-12-22 00GameDevs 特效库机制吸收（PARTIAL）

站点实见: 100 道 Three.js 特效 (投射物/光线/范围/爆炸/龙卷/烟雾/
防御/传送/环境/画面效果), 预览-调参-复制/下载工作流, 站内自述
导出素材可免费商用与修改 (自述, 未独立核实许可文本)。只学机制
分类与生命周期思想, 原创实现, 未复制代码/资产/文案。对照:
爆炸/龙卷/烟雾/防御/传送/治愈族 vfx-recipes 十二道已有对应层,
逐件复制=题材堆积拒绝; 真缺口玩法向四族落地 systems/vfx-gameplay
(预警指示器判定-视觉同几何+填色面积=倒数进度/定向光束蓄力-过冲-
持续-消散/斩击弧扫掠尾迹/投射物飞行-命中-残留), 规格 §1.11,
单测 tests/vfx-gameplay 34/34。trigger 预检 PASS (Standard,
specLoad 211686/262144)。exact demo headless 四族切换+scrub
errors=[], 截图亲眼 (斩击弧沉地/光束晕柱过实/拖尾过短三处已修)。
未独立盲评, 画面为机制演示级不冒充宣传图级; 冲击帧/互动贴地雾/
黑洞扭曲/法阵喷发/多投射物齐射未吸收记候选。真 GPU UNVERIFIED,
效果层 PARTIAL。未打包未 push (用户拍板先留本地)。

## 52. 2026-12-22 00GameDevs 候选五族落地（PARTIAL）

用户拍板「候选五族继续做」。trigger 预检 PASS（Standard，
specLoad 213,926/262,144B，研究 expand/trigger-plan.json）。
五族原创入 systems/vfx-gameplay（共九族）：冲击帧
impactFrameState+impactTimeWarp 多事件解析时间弯折（单调/
事件内斜率=slowScale 单测）；互动贴地雾 wakeSamples 解析
尾迹+fogFieldAt 密度凹陷/推离纯核，shader 同构，bypass
disturbance=0 对照凹陷消失；黑洞 blackHoleRadii 判定=视觉
同几何、lensDeflection 光子环峰/远衰减/视界内零、
BLACK_HOLE_LENS_GLSL 供 RT 后处理（本件只画视界/光子环/
吸积盘多普勒/螺旋吸入粒子，不冒充屏幕扭曲，PARTIAL）；
法阵喷发复用 telegraph 蓄力读数+光柱过冲+残留；齐射
volleySchedule fan/ring/wave/homing 确定性发射表（同 seed
同表、ring 同发同半径、wave 间隔单测），每发复用投射物
全生命周期。单测 vfx-gameplay 34→81 全过。exact demo
（expand/demo.html）五族切换+重播+scrub headless errors=[]，
截图亲眼三轮修：法阵柱波浪带/对角缝、黑洞盘过暗→飞碟化
回调、齐射头过大成饼、雾凹陷偏弱。未独立盲评机制演示级，
真 GPU UNVERIFIED。先留本地，未打包未 push。

## 54. 2026-12-22 黑洞透镜+冲击帧 post 闭合（PARTIAL）

§52 遗留两 PARTIAL 闭合：post-system 新增 opt-in
BlackHoleLensShader（import vfx-gameplay BLACK_HOLE_LENS_GLSL/
lensDeflection 单一来源不复制公式，DOF 后 Bloom 前 HDR 域，
uniform center/horizon/strength/aspect，视界内恒等采样保前景
盘）与 ImpactFrameShader（ACES 后显示域反相+径向色差，
setImpact(impactFrameState 包络) 喂量）；makePostChain 不传
lens/impact 不建 pass 旧链不变，量 0 shader 恒等，纯映射
lensUniformsFor/impactUniformsFor/lensUvFor 钳制不产 NaN。
单测 particle-post 45→67（默认关不变/链序/包络映射/边界），
vfx-gameplay 81/81，全量 94 文件：首跑 91 过 + material 两件
并发改动中途失败、verify 120s 超时误杀，三件单独复跑全过
（441/260 assertions、verify 75/75），drift --strict PASS。
exact demo（research 00gamedevs-20261222/post-closure/，
网格墙+星点+彩球）headless errors=[]、两开关真实点击，
截图亲眼：透镜开网格/星点向光子环弯折、视界内无怪色，
冲击帧 t=0.02 反相+色差、t=0.2 色差+速度线；check/bypass
对照 contact-sheet，impact-off 与 lens-on 逐字节相同
（量 0 恒等实证）。trigger 预检不适用（代码闭合非场景
生成，组装实证=demo bundle 真 import 两系统）。未独立盲评
机制演示级，真 GPU/移动端帧时间 UNVERIFIED，透镜屏幕空间
近似无深度感知/单中心。先留本地，未打包未 push。
