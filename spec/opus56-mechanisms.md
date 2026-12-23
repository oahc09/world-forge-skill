# awesome-opus-5.6 22 例拆解：乐谱驱动与身份守恒

2026-12-22 用户令逐个拆解 dataelement/awesome-opus-5.6、分析理论、
挖掘细节、补充技能包。只读未运行任何外部代码，未复制代码/歌词/
角色/资产/常量表；落地为原创纯核 `detail/film-score` +
`detail/identity-morph`。

## 0. 分母与证据层（先说清）

- 索引仓 commit `a55cbcc`（2026-12-10），**22 件**：3D 5 / Web 3 /
  动画带源码 7 / 纯视频 7。名单本身 CC0-1.0，**作品归作者**，
  CC0 不覆盖被链作品。
- 「Claude Opus 5.6」未正式发布，归属为**作者自述**，索引仓自声明
  无法核实模型；耗时（17 分钟/3 小时/50 分钟/57 分钟）、one-shot、
  帧率、LUFS 等数字均为作者自述，**无失败分母**，不作定数。
- 作者高度集中：chetaslua 6、RezAIT00 4、fluxxrider 3、notjazii 3、
  lucian__03 2、其余 4 人各 1。22 例不是 22 个独立样本，
  是约 8 个作者的工作流样本，理论提炼按「跨作者收敛」加权。
- 证据分级：动画 7 例读了源码文本（文件规模实测计数）；3D/Web 中
  jazii 三例、tiles、inkling 源码可达；3 个 claude.ai artifact
  （挖掘机/镂空表/智能爆炸）**源码不可达**，只有描述层；
  纯视频 7 例只有 6 帧 240px 预览节选，机制为推断并标强度。
- 许可证：仅 bide、inkling 为 MIT；tea-ride 自有代码无 LICENSE
  （仅 vendor three.js MIT）；noroi/don/go 无许可且为同人 IP；
  agent-demos、city、jazii 三例、tiles 无声明=保留权利。
  全部只学抽象机制、原创重写。

## 1. 逐个拆解表

| # | 例 | 证据 | 核心机制（具体） | 对本包判定 |
|---|---|---|---|---|
| 1 | 智能爆炸演示 fluxxrider | 描述层 | 无聊默认幻灯片自我改写（形式即论点）、13 场景 43 beats、演讲者备注/总览跳转/预编译预热、事实-外推-推测片内标注 | deck 机制真缺口，登记未落地（§4） |
| 2 | The Tea Ride 81.6s chetaslua | 源码 | **乐谱唯一事实源**：15 track 事件表+`last/next/recent/env` 查询、track→画面物绑定、镜头表切点落小节线、Worker 逐样本合成、音频时钟为准 | 查询层+绑定账已落地 film-score |
| 3 | Noroi Iwai 114s | 源码 | 整数帧网格 160BPM×24=9 帧/拍、37 镜全网格倍数、每镜 EVENTS 事件账本供声音部门、44 管有损声道+鼻腔、LUFS 母带 | 网格/账本/响度已落地；声道全链登记 |
| 4 | Bide 152s（MIT） | 源码 | score→perform（linger 借时/颤音迟入）→voice（手势重叠→面积函数→LF 声门）三层分离、纸媒介沉积引擎、ASR 可懂度 QA | linger 已落地；人声全链/纸媒介登记 |
| 5 | DON! 106s | 源码 | 同源管线 6/8 网格、九人合唱分层、stem 约定 sample0=frame0 | 网格复证，不重复吸收 |
| 6 | Go Satori 118s | 源码 | 144BPM 网格、hero3 姿态状态机+smear、scream/wordless 共用喉模型 | 网格复证；cel 头登记 |
| 7 | Opus Creates 55s RezAIT00 | 源码+prompt | 自研 WebGPU 路径渲染、**同一物质变形链**（海面→教堂、碎片→鸟）、typed code 真执行、flash/luma-pop 审计、stale-buffer bug→pass 门通则 | 身份守恒/pass 门/帧审计已落地 |
| 8 | The City Stands Up 66s | 源码+prompt | **刚性件契约**（pos+quat 无 scale 槽）、2106 件城市→机器人、损伤单调、洪水体积守恒账、214 cue 全由事件放置 | 刚性件/守恒/单调已落地 |
| 9 | 海盗船日落 notjazii | 源码(min) | GPU surf-recipe 烘焙 PBR 三图、帆布双面透射+撕口 SDF、船体耦合尾迹泡沫 collar | 帆/尾迹登记；三图同源已有 |
| 10 | 鹈鹕骑车 notjazii | 源码(min) | 短片接管/归还双模式、羽毛 wrap+透射+fuzz 保白、解剖部件命名+踩踏约束 | 接管契约登记 |
| 11 | 草地第一人称 notjazii | 源码可读 | 单一事实源场纹理、共享 toon shader、kind 字段单材质合并 9 表面、脚边草弯折、surface nets | kind 合并登记；植被已有 |
| 12 | 镂空表 lucian__03 | 描述层 | 全零件爆炸/重组动画、逐件标注、配色定制变体 | 爆炸装配编排已落地（自研规格） |
| 13 | Inkling 扩展（MIT） | 源码 | mirror div 测位不改 DOM、insertText 保 Undo、**AI 补丁引用锚定**（找不到原文引用就丢） | 引用锚定登记进验证协议候选 |
| 14 | 纯代码动漫 chetaslua | 预览帧 | 笔画顺序生长 stroke-reveal→线稿活化→尺度跳变 | 2D 手绘叙事登记 |
| 15 | RSI 视频 fluxxrider | 预览帧 | 圆形 portal 嵌套世界揭示演抽象概念、版本计数当叙事 | essay-film 语法登记 |
| 16 | Python 逐帧 LeeLinAI123 | 预览帧 | 锁定机位蓄势→点亮 payoff、厚涂铜绿程序化材质 | 离线 2D raster adapter 登记 |
| 17 | 可交互 3D 17 分钟 pr0mptcat | 预览帧 | 夜海直升机+探照灯体积锥；「可交互」视频不可验 | 旋翼机题材登记，耗时自述 |
| 18 | FPS three.js RezAIT00 | 预览帧 | hip↔ADS 过渡、枪身 diegetic 弹药计数递减（状态机真跑） | FPS viewmodel 登记（强候选） |
| 19 | 表中世界 RezAIT00 | 预览帧 | 机芯微距 PBR；宣称的微观世界/无限循环帧内未见 | 现有机械覆盖最厚，不立项 |
| 20 | What is Your Story JaydenDavisNC | 预览帧 | 发光蜂窝环+衬线字 logo genesis、负空间九成 | 片头语法登记（置信最低） |
| 22 | Opus in tiles fluxxrider | 源码 | **EDT 等距线轮廓铺装**、16000 砖池一维 key 匹配身份保持 morph、alt 图阈值翻面 | EDT/铺装/匹配/翻面已落地 |
| 23 | 挖掘机模拟器 lucian__03 | 描述层 | 单 HTML one-shot、附 5.5 对照（两版源码皆不可达，无法 diff） | 液压关节证据最弱，不立项 |

（编号沿用 works.json id，21 缺号为索引仓原状。）

## 2. 理论提炼：与 Astra 世界编译同构，两条新轴

22 例表面题材各异，强例（有源码可验者）收敛到同一生产结构，
与本包既有理论（规格/IR→生成→反馈）同构，但补出两条此前只有
泛化条目的轴：

**轴一：乐谱即世界模型（时间轴的单一事实源）。**
tea-ride/noroi/don/go/creates 五例独立收敛：先有一份乐谱/节拍
网格，画面、声音、镜头、事件全部是它的投影。关键不是「配乐」，
是三件可机械化的事：(1) 选 BPM×fps 使帧/拍为整数，同步问题
从浮点对齐变成整数断言；(2) 乐谱提供查询层（last/next/env），
画面每帧问乐谱而不是另写时间表；(3) 每条 track 必须声明画面
消费者，绑定账防双源漂移。事件账本是其跨部门形态：画面部门
声明 (帧,kind)，声音部门只消费账本，cue 不许手摆。

**轴二：身份守恒变换（变形不换模）。**
city 的 2106 件、creates 的碎片→鸟、tiles 的 16000 砖、表的
爆炸重组，四例同一纪律：变换前后是同一批元素，计数/身份/scale
守恒，观众看得见「它变成了它」而不是交叉淡化换模。工程形态是
把守恒做进数据结构（无 scale 槽位、一维 key 配对、注册表分窗），
再用审计核验（刚性件账、守恒账、单调账）。pass 门一致性与
flash/luma-pop 是同一思想在管线层的投影：生产与消费必须同谓词，
时间轴亮度必须可审计。

**反例纪律**：纯视频 7 例与 3 个不可达 artifact 证明，热度与
宣称（17 分钟、one-shot、接近真实）不构成机制证据；019 宣称的
微观世界在预览帧内不存在。吸收只认源码/可测机制，宣称登记为
自述。这与 Astra 579 例「无失败分母」结论同型。

## 3. 已落地（原创纯核+单测）

`detail/film-score`（47 测）：beatFrameGrid / shotGridVerdict /
makeScoreQuery(last/next/recent/env/active) / quantizeToScale /
liveQuantize / trackBindingVerdict / compileEventLedger /
loudnessGated(BS.1770 门控) / truePeakDb(4×过采样近似) /
ksStringParams(分数延迟全通调音+T60→rho) / perfTiming(linger
借时守恒)。
`detail/identity-morph`（39 测）：matchElements(一维 key 身份
配对) / altFlipOrder / rigidPieceVerdict / explodedAssembly
(注册表+stagger 分窗) / passGateVerdict / conservationVerdict /
monotonicVerdict / flashAudit / lumaPopAudit / distanceTransform
(精确 EDT) / isoContourPoints(等距铺装+occupancy 去密)。

起始带声明：key 权重 0.35、linger 上限 0.45、LUFS 目标
−14~−16/真峰 ≤−1dBTP、flash 危险带 >3 次/秒，均为多例作者
目标或单例剂量的起始带，非标定定数；真峰为 Catmull-Rom 近似
非 sinc 精确，交付留余量。

## 4. 登记未落地（PARTIAL，不硬凑）

- 合成人声全链（音素 DSL→手势→面积函数→有损管+鼻腔+LF 声门）：
  本包 voiceFormant 只是元音嗡鸣；全链是专项，听感 UNVERIFIED。
- deck 机制（beat/scene 双层、演讲备注、元框架、事实标注）：
  ui-and-motion 最薄一块，描述层证据，需自研规格。
- FPS viewmodel（hip↔ADS/diegetic 计数/后坐摆动）：强候选，
  仅预览帧证据。
- 2D 手绘叙事（stroke-reveal/线稿活化）、纸媒介沉积、cel 三维头、
  离线 2D raster adapter、essay-film 语法、片头语法。
- 帆布层叠叙事/船体尾迹耦合/kind 字段合并第二档/短片接管契约/
  引用锚定补丁/旋翼机题材。
- 子帧快门采样契约、typed-program 执行绑定、ASR 可懂度 QA 流程。
- 真 GPU/真机/听感/真独立评审 UNVERIFIED；新核未实渲盲评。
