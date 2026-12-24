# nanolize 机制提炼（2026-12-25，PARTIAL）

来源：NVlabs/nanolize（Apache-2.0）README/文档站/product-mode
只读文本，未运行未复制；rally 页 nanolize.github.io/nanolize-rally
只读文本（双版本同步、拖杆露 mesh），画面未亲验。作者数字
（45.3%/58.8% token、1318 检查、影片 agents/tokens/成本/GPU 时）
为官方自述，不作定数。生产治理/分工路由/对比门/影片时序已有
不重做，缺的是「重写不许对着测试作弊」与「影片验收分档」两层。

## 1. 四角色防火墙（detail/nanolize firewallAudit）

controller 只看状态不看源码测试；author 全新上下文写码，永不
见测试与原仓历史；test designer 只读原作不见新码；verifier 是
普通代码不是模型，独占判定。读过原作的 host 永不做 author。
修复只告知失败断言比了什么，不给测试本体。咱们盲评去标签是
评审侧防火墙，这是生产侧防火墙，互补不重复。

## 2. 检查先冻结：敲除验证（checkValidity）

已有测试先在原作上过三关：只测公开行为（摸内部的剔除、经
公开接口回收）；原作多次跑稳定全过（原作就挂/飘的不能当判据）；
逐能力敲除后测试必须察觉。察觉不到的由 test designer 补测，
期望值在原作上捕获，补测同样要稳定+察觉敲除才收。测试+期望+
选定范围封成契约，之后不许改。无有效测试的能力默认保留原码
并明说，不假装覆盖。

## 3. 结果记账（outcomeAccount / deliveryGate）

未跑/无结论=缺口永不算过；原作过而候选超时=失败不是缺口；
被删能力不进分母。部分跑永不算交付；哨兵隐藏用例报错整跑
拒绝；通过绑定被测的确切文件，之后任何编辑（包括只瘦身）
都要全量重验——「只改了一点不用重跑」在此判 fail。

## 4. 修复有界（repairDecision / scopeGate）

功能先于压缩：范围提交时锁死，体积目标只是建议，达不到不许
删能力；修复可以让代码变大；全过就交付不再继续瘦。修复轮数
与无进展连串都有上限，停时恢复失败最少版、全量复验、失败
清单随交付。对应咱们 loop30 的 keep/回滚：那边保指标单调，
这边保行为不退化且停机诚实。

## 5. product=video 三档验收（acceptMode / toleranceVerdict）

影片仓不选能力、范围=渲染实际读到的文件（trace need-set，
读不到的排除并按目录列账，trace 不可用退回全部 tracked）。
验收三档：visual（编码器读到的画面在固定界内+声音/流结构/
时序逐比特同）、exact（逐帧逐音逐时间戳同）、tolerance
（原作自己两次渲染都不同时，用原作三次渲染的抖动当界）。
visual 有资格条件：帧以图片文件进编码器、无 space 块，否则
自动 exact 并在报告首行说清。tolerance 里结构/时序/稳定帧
差异永不容忍；纯抖动超界只重渲一次、两次都超才判 different；
且须声明概率性（半数时间超界的候选四分之三会过）。文件字节
是否相同只记事实不作要求；最差交付原作减未读文件，永不交付
验收不过的候选。probe（小形态常渲）/full（交付尺寸终验）
双层，sizes=one 只验一尺寸、其余尺寸可能已不支持必须明说。

## 6. 隐藏值空间（spaceAudit）

文档声明的参数值域里留作者看不见的值抽查：未声明池至少 8 个
（样本多时每样本 4 个），样本 2–4，输出文件名须带 {value}。
防的是对着声明尺寸/种子调参——咱们 held-out 同理，这是参数
维度的 held-out。

## 7. 双版本同步拖杆（dividerSync）

rally 页：两版本同 t 同步播放，拖杆在同一帧内裁出 mesh 与
final render。机械判据：版本漂移超半帧对比作废（不是「看着
差不多」），mesh 必须是同一帧的网格不是另一时刻的。咱们对比
图原作最后一列是静态版，这是动态版：同帧、同机位、只换
表示层（mesh/final、bare/skill、原作/复刻）。

## 8. nano 瘦身序（leanAudit）

复用序：跳过没要的→复用项目内→内置→已装包→最小新写，跳过
更便宜档判 fail。永不砍：类型、许可证、信任边界检查（通用
代码）；画面/声音质量与 brief 条目（code2video）。code2video
侧：尺寸帧率时长先定、镜头一张表、1–4 文件、关键帧 contact
sheet 看一次、全渲一次、ffprobe 终检一次——与咱们 shot 表/
contact sheet 同向，增量在「检查次数也有预算」。

## 登记未做

真 harness（Slurm/Blender 集群、多 agent 池、bubblewrap 沙箱、
MCP serve）是宿主工程不进包；nano 技能原文不复制；rally 影片
与 mesh 画面未亲验。未实渲，PARTIAL。只改本地未 push。
