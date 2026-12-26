# Astra 工作室手册提炼：规则审计 / 档位成本账 / 看片停机

2026-12-25 用户发 @imryven X 长文（2026-12-13，GPT-6.3 Astra
Full AI Studio Playbook，x_post_fetch 读通全文 1 帖，回复 2/7
枚举）。只学机制原创实现，不复制 16 条 prompt 原文、代码片段
与价格表。文中模型名、跑分、价格、耗时、案例均为作者转述
OpenAI/第三方自述，未独立核实，不作定数。PARTIAL。

## 0. 分母与已有覆盖（不重复吸收）

| 内容 | 已有 | 判定 |
|---|---|---|
| 目标/边界/验证/停机四要素、brief 先行 | AGENTS 原则 3、routing、spec-templates | 已有，不重做 |
| 分镜→便宜预览→看→修→停机五步 | film-timing、world-director、shot-elements | 已有骨架，缺看片停机机械判据（见 §5） |
| 长任务可测 done、预算闸门、状态外置 | AGENTS 原则 3/5/6、production-governance | 已有，缺 persistent 准入审计（见 §6） |
| 工具由模型选、描述感受不锁工具 | representation-routes、routing | 已有 |
| 品味归人、参考图进 brief | stunning-pipeline、world-taste | 已有 |
| 16 条 prompt 模板 | 各专项 declare | 不抄原文，只抽字段 schema（见 §7） |

真缺口六组：规则审计、effort 档位路由、上下文悬崖与交接、
缓存前缀冻结、看片 QA 停机、persistent 准入与转向。
这正是证伪 §119 的病根补药：规格越堆越多时，先删旧补丁规则，
再按失败模式加回；上下文装不下时交接状态文件，不拖全记录。

## 1. 规则审计：先删后加（rulesAudit）

强模型上，旧规则多是给弱模型的补丁：钉住默认、每请求烧 token。
审计三分类，安全/权限规则单列永不触碰，改动须人批准后才落：

- KEEP：架构约定、安全边界、代码要解析的输出格式。
- TEST：宽泛的格式/风格/设计规则——逐条删、跑对照看是否真坏。
- CUT：重复模型默认行为的规则。
- 加回只许对着真实失败模式，一条规则对应一个已观测失败；
  无失败证据的新增规则判 FAIL（防规格膨胀，R48）。
- 审计只出表不改文件；approved=false 时任何落盘判 FAIL。

## 2. 档位路由：按阶段与错价选 effort（effortRoute）

- 默认 medium 做构建；high 只给计划/分镜/最难一个 bug；
  max 只在「答错代价 > 运行代价」时；low 给快速小活。
- 计划与构建分会话分档：计划 high 出一屏方案，人确认后
  新会话 medium 逐步实现、每步跑测、同一步失败两次停下报告。
- persistent 与固定 effort 互斥，同时声明判 FAIL。
- 档位是宿主参数不是质量保证；具体模型/价格作者自述不入包，
  只留「阶段×错价→档位」的结构，阈值 estimated。

## 3. 上下文悬崖与交接（contextBudgetAudit）

- 某些宿主有输入 token 悬崖：越线整单按长上下文价重算，
  多几千 token 账单近翻倍（数值作者自述，只学结构）。
  审计：预算线由宿主声明传入，>90% 预警、越线 FAIL，
  必须先交接再继续。
- 交接用短状态文件（目标/已完成/下一步/验证），不拖全记录；
  每步只喂当前步需要的文件，不喂整仓。文件清单为空或
  含全仓标记判 FAIL。
- 视频/3D/日志最易无意越线，开工前先估输入量。

## 4. 缓存前缀冻结（cachePrefixAudit）

- 前缀缓存从头匹配：顶部改一个 token，后面全按全价。
  冻结规则/工具表/项目地图在顶部，易变内容放底部，
  时间戳永不放顶部。
- 审计查序：frozen 段必须全在 volatile 段之前，
  frozen 段内出现 timestamp/随机/当轮变量判 FAIL。

## 5. 看片 QA 与停机（watchQaAudit）

静帧会骗人：每帧都对、动起来全错。影片验收必须整片带声看：

- 五查：帧间运动（抖动/帧率错位）、接触点（脚落地/手握物）、
  音画同步（命中声对画面）、文字可读 ≥2s、边缘无裁切。
- 每条问题带时间戳，查不了的时间戳等于没查；
  没看完整片不许报结论。
- 停机规则：第二遍整片看完零问题才停；「再打磨」不是停机条件。
  第一遍零问题也要第二遍确认（防漏看）。

## 6. Persistent 准入与转向（persistentRunAudit / steerAudit）

- 准入四条件：done 可测（有分数/测试/QA 清单）、预算与
  花费提醒先设、隔离区运行（空目录/分支，不在真实工作区）、
  至少试两条路线并记录输家为什么输。缺一不许开长跑。
- 目标不可能时停下报告，不许把缩小版冒充原目标交付。
- 转向不重启：保留原目标与已完成部分，只重查受影响部分，
  截止不变；转向改了目标或截止判 FAIL，须重新批准。

## 7. Prompt 字段 schema（不抄原文）

16 条模板抽成字段账，生成时 declare 对应填：
outcome/boundary/verify（任务）、audience/feeling3/reference
（设计与影片 brief 七问：产物/观众/感受/硬限/done/时限/
做不到怎么办）、oneIdeaPerShot/textMaxWords/textMinSeconds
（讲解片）、numbersMatchSource/framesChecked（数据片：
屏上数字与源文件逐一对账、暂停抽帧核）、
selectBeforeCut（长录像先选段后剪辑，两阶段不合并）、
secondOpinionNoInvent（评审没问题就一句话，不许编问题凑数）、
audioMoments（时间戳+引文+不确定说话人标 unknown）。
brief 七问缺项由 briefAudit 机械查。

## 8. PARTIAL 边界

- 未真跑 Astra/persistent/音视频理解，档位与价格结构为
  作者转述，阈值 estimated 未标定。
- 审计只查声明成立，不证明宿主真按档位/缓存计费。
- 16 条 prompt 原文、示例代码、价格表不入包（版权与时效）。
- 品味仍归人：机械 QA 过不等于好看，参考图与盲选不变。
