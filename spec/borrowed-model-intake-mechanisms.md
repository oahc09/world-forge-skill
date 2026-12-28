# 真模型借件入场机制（§172，PARTIAL）

实现：`adapters/threejs/detail/borrowed-model-intake.js`（@bound，PARTIAL：判定纯核已测，未真下载资产实渲、真 GPU UNVERIFIED）
单测：`tests/borrowed-model-intake.test.mjs`
上游：惊艳流水线借先验（spec/stunning-pipeline-mechanisms.md §120–§125）、选路梯与 SDF 配方（spec/shape-parallel-subject-mechanisms.md §146）、glTF 逐项审计（spec/gltf-core-mechanisms.md §159）

一句话：借真模型是形体上限最高的路，但「目录里有」≠「借得到」≠「这道题许用」。本件把三件事机械化：源许可口径、借件五查、主体/环境分开选路，并给每条路写死降级声明。包内 0 图纪律不变：资产运行时/案例目录缓存拉取，逐件登记来源/许可/修复量，不随包分发。

## 1. CC0 源复核（2026-12-27 实查，计数带日期）

Poly Haven 公开 API 当日可达（只查目录/元数据，未下载资产）：模型 522、贴图 878、HDRI 1087（搜索端点 `considered` 字段与模型目录 `polycount` 出现次数双口径一致；12-25 旧数 522/878/1006 中 HDRI 已过期，引用计数必须带日期，快照审计 `catalogSnapshotAudit` 过期/为零/缺失一律警告不静默引用）。许可口径：全站资产 CC0（商用/改版/再分发免署名），但 logo/描述/渲染图非 CC0，品牌商标与可识别人物 CC0 不清、逐件另查；API 调用须带唯一 User-Agent，界面直连 live API 须 credit Poly Haven——这是 API 使用条件，不随已下载资产走。模型元数据自带 `polycount` 与 `dimensions`（毫米），五查的尺寸/体积两查可在下载前预判。题材分布是写实道具/家具/自然件，角色与风格化主体近乎没有：当日关键词实查 motorcycle/octopus/temple 命中 0，car 唯一整车是覆布车 `covered_car`（12592 面，1.79×1.41×4.38m），cliff 真命中 `coastal_cliff_01/02/04`、`rock_face_01/02` 等。

其余源口径（注册表 `MODEL_SOURCES`，逐源义务分开记）：ambientCG 全 CC0、API 免 key，但模型只是小子集（材质/HDRI 大库）；Kenney 全 CC0 低模套件，但无稳定直链、站点 robots 禁自动读者抓 `/assets/` 与 `/downloads/`，只能人下载后本地审计；Quaternius 逐包口径，旧包多 CC0、新包 QAL（可嵌入成品商用免署名，禁再分发资产本身含改版），包页与许可页冲突以下载包内许可文件为准；Poly Pizza 逐件 CC0/CC-BY（CC-BY 署名是硬条件），API 需免费 key、无 key 只登记不可探针。`licenseVerdict` 按用途（商用/单独再分发/改版/嵌入成品）判定，未知许可与注册表外来源 fail-closed，不猜。

## 2. 借件五查机械化（`borrowFiveCheck`）

前置门两道：许可（上条）与身份匹配。身份匹配低于阈值直接拒——借错主体比借不到更伤，覆布车当废土战车就是形似类同的典型；身份未评估只警告不默认对，须亲眼/剪影对参考。风格错配（写实件进风格化场景）警告，须统一材质/描边否则贴纸感。

五查每查 pass/warn/fail 并给机械修复量，不用总分掩盖硬伤，任一 fail 即拒：

| 查 | 判什么 | 可修（warn+fix） | 拒（fail） |
|---|---|---|---|
| 尺寸 | 原生三轴 vs 目标，比例偏离 | 毫米/厘米当米的单位嫌疑、均匀缩放对齐 | 三轴比例偏离 >1.6（非均匀拉伸变形体） |
| 体积 | 文件字节/面数/贴图字节 vs 预算 | QEM 减面比例、贴图降档 | 面数超预算 8 倍以上（LOD 救不回） |
| 完整性 | 必需件/身份件齐否、分量数 | 缺必需件拼装补齐并声明混合来源 | 缺身份件（主体认不出） |
| 朝向 | 声明 vs 实测名实、up 轴 | yaw 旋转量、Z-up 转 Y-up | 朝向值非法 |
| 骨骼 | 需动画有无骨骼、静态用带骨骼件 | 姿态烘焙静态化、根 scale 一并 apply 防蒙皮 clone 变换被吞 | 需骨骼动画但候选无骨骼 |

修复量是数不是形容词：缩放倍数、yaw 度数、减面比例都由判定函数算出，执行后复量（占幅/剪影 IoU/包围盒）才算修完。

## 3. glTF 真模型入场审计（`gltfIntakeAudit`）

下载后、进场景前对 glTF JSON 层审计（不解码 GLB 二进制与图片，边界明说）：面数（优先 indices，否则 POSITION。三角列表按 count/3 取整，三角带与三角扇按 max(0,count−2) 计，含退化三角形）、POSITION accessor 包围盒（节点带 scale/rotation 时标 approx，占幅对齐前先 apply 世界变换复量）、占幅对齐量（`alignOccupancy`：均匀缩放+地面中心平移，非均匀拉伸禁止）、材质槽映射（baseColor/metalRough/normal/occlusion/emissive 缺槽清单、alphaMode、doubleSided；全缺 normal 声明照片感上限，BLEND 不冒充 transmission）、扩展准入（extensionsRequired 不支持即拒载不静默降级，压缩类须解码器，与 §159 口径一致）、外部文件清单（.bin/贴图缺一即白模，加载完才许截图）、骨骼静态化计划（`skeletonStaticizePlan`：选姿态时刻→apply 骨骼变换→删 skin/animation→复量对照；蒙皮节点非单位 scale 与带动画是两个具名风险）、LOD 档位面数预算表。

## 4. 形体选路梯（`shapeRouteLadder`）

主体与环境分开走：主体借不到不等于环境也全程序化，崖/岩/树/道具是最易借的环境件，环境路独立判定（环境身份阈值 0.5，弱相关件如街灯之于霓虹码头不算能借环境）。主体梯：借真模型五查 → 图转 3D 探针门（输入质检复用 shape-parallel-subject 的 `probeInputGate`，单图背面幻觉警告必带）→ 按 kind 后备：animal/person/mecha/vehicle/still 走 SDF 配方，building/castle/temple/mechanical/rocket/iris 走拼装 kit，soft-creature/jelly 走 sdf-custom（无现成配方须新写基元组，团块风险明说，不冒充有配方），weather 走体积程序化，其余远景剪影 billboard 不冒充主体。每路带上限声明（`ROUTE_CEILING`/`routeDeclaration`）：借件上限最高但错配更违和、探针背面未验限机位、SDF 保下限不保惊艳、kit 的墙是盒体拼装感。降级写 trail 理由，不静默。

prompt 资产政策是梯子之前的总闸：prompt 明禁外部模型/离线单文件/程序化 only 时，借件与图转 3D 两路关闭，目录里有也不许用；偏离 prompt 用借件必须在交付声明里明说，不许拿借件成绩冒充 prompt 合规成绩。

## 5. 新 10 例逐例判定（2026-12-27 目录实查 × prompt 原文）

两轴分开报：目录轴 = Poly Haven 522 件里借得到什么（关键词命中+身份判定）；prompt 轴 = 原题许不许用外部资产。逐例证据与复跑建议见包外 validation/breakthrough-20261227/shape-report.md。

| 例 | 目录轴 | prompt 轴 | 复跑路线 |
|---|---|---|---|
| 废土战车 | 只能借环境件（整车仅覆布车，身份不符拒；油桶/轮胎/路障/工厂立面可借） | 允许资产+credits | 主体 SDF vehicle+拼装装甲，环境借件+锈蚀真贴图 |
| 霓虹摩托 | 借不到（motorcycle 命中 0；街灯/路障类环境件弱相关） | 明禁（程序化+离线） | SDF vehicle+person 骑手，漫画描边程序化 |
| 石灰岩湾 | 只能借环境件且强（coastal_cliff/rock_face 真命中，崖体即半个主体） | 单文件+CDN，未禁资产 | 崖体借件定湾形，植被/水程序化 |
| 龙卷风 | 借不到主体（天气体积无件；草簇类环境弱） | 明禁（全代码无下载） | 体积程序化，麦田密度靠实例化 |
| 昆仑天宫 | 借不到（temple 命中 0；松树/山体环境弱） | 明禁（离线 0 外部请求） | 拼装 kit 中式语义件（fantasy-castle-kit 的 socket 拆件方向） |
| 果冻城堡 | 只能借环境件（castle 仅城堡门/模块堡垒，非果冻主体） | 单文件，未明禁资产 | 拼装 kit 城堡+transmission 材质线 |
| 果冻河豚 | 借不到（fish 仅鱼刀/铜像，无河豚） | 明禁（离线从零） | sdf-custom 软体+刺拼装 |
| 毛绒章鱼 | 借不到（octopus 命中 0） | 明禁（no imported models） | sdf-custom 八臂+吸盘语义件 |
| 火箭发动机 | 只能借环境件（无发动机主体；管路/泵类工业件弱相关） | 明禁（离线从零） | 拼装 kit 剖视+管路密度 |
| 机械光圈 | 借不到（lens 仅相机/双筒，无光圈叶片组） | 明禁（程序化 only） | 拼装 kit 六叶片+开合动画 |

结论：10 例里目录轴能借主体的 0 例、只能借环境件 4 例（战车/石灰岩湾/果冻城堡/发动机）、借不到 6 例；prompt 轴明禁外部资产 7 例。真模型线对这批题的增益主要在石灰岩湾一例的环境崖体与战车的环境件，其余靠 SDF/拼装/体积后备路——这不是借件没用，是这批题的题材（风格化/软体/天气/中式建筑）与 prompt 约束（离线单文件）双重落在借件覆盖之外。无约束画面任务（参考图+CC0 资产+盲选的默认流水线）借件仍是上限路，五查与选路梯即为那条路的机械门。

## 边界

判定纯核与目录元数据实查已做；未真下载任何资产入包或实渲，借件后画面增益未测（石灰岩湾崖体借件是首个待验假设）；身份/风格匹配分是人工判定输入，函数只做阈值与一致性，不自动看图；glTF 审计不解码 GLB/压缩扩展/图片；Kenney/Quaternius/Poly Pizza 本轮只核口径未探针目录（manual-zip 与 api-key 两类 access 的固有限制）；真 GPU UNVERIFIED，PARTIAL 不摘。经验 R102，台账 §172。
