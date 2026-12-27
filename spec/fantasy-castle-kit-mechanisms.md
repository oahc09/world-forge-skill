# Fantasy Castle Kit 机制（§169，PARTIAL）

来源：github.com/illuminus5/fantasy-castle-kit，commit 8fdd547（2026-11-22），代码 MIT、export 资产与 docs 图 CC0-1.0，只学原理、原创实现、不复制代码/资产。分母 24 文件/4.7MB，四路只读深读：README/CLAUDE/双许可全文，blender/castle_grid.py 78 行+make.py 82 行全文，pieces.py 1051 行全文，kit.py 461 行+concepts.py 178 行全文，export/catalog.json 3193 行全文解析统计、themes.json/prompts.md 全文。未读：5 个 GLB 二进制、3 张 docs 图。未运行、未构建（需 Blender 5.2）、WFC 生成器与 Unity 消费端不在仓内、未亲验——村庄图与面数是作者自述，不作定数。

一句话：它强不在 22 个低模件，在装配协议——同一套 typed socket 规则同时驱动手搭和 WFC 生成，邻居条件 join parts 负责视觉接缝，顶点色四区 mask 负责换肤。咱们 forms/building 是整栋生成，没有模块件+sockets+join parts 这一层，这是真缺口，正对中式建筑 form 缺口（R97）的解法方向：拆件+接口，而不是整栋硬拼。

## 1. 约束分通道：socket 类型不是两两允许表
29 种 socket，每种只带六个正交键：`fits` 接谁（有向声明、任一边列了就算合，49 条边仅 12 条互惠——承托面声明接受谁，被接受方不回声明）、`air` 能否对空（17 真/12 假，底面/墙端/塔环不许对空）、`aligned` 叠放侧面图案须一致（防墙横压墙）、`align_as` 变体面借正体对齐身份（城门面/废墟面按墙侧算）、`carries` 横向支撑（桥靠两端托住，支撑图不只是竖直）、`lands+above` 跨层落点（下条）。同一方向的面因语义不同连接权完全不同：墙端能接墙、墙侧腹谁都接不上（炮塔贴侧当扶壁靠对方声明）。审计 `socketTableAudit`+`facesFit`：fits/above/align_as 目标必须存在（拼错=死规则，原仓不查、吸收时补门）、lands 的 fits 目标必须全带 above。缺口登记：面漏写默认 open 能对空是 fail-open，底面漏写生成器就让它浮空——吸收时底面必须显式声明。

## 2. lands+above 二阶约束：把上一格写进当前面
楼梯顶/桥端在墙顶步道高（1.9m）落到对面面；对面面的 `above` 声明它上方一格必须露什么：墙侧上方须空（步道敞开）、塔侧上方须塔身延续或垛口（绝不能是锥顶）、山墙上方须山墙。普通 WFC 只有相邻两格约束，这条防桥撞屋顶/塔锥；能成立靠生成器逐层塌缩、落点先于上一层确定。审计并入 `socketTableAudit`（lands 目标 above 齐全）与 `landingAudit`（给定上方实际面判定）。

## 3. 生成器与玩家不对称：规则是生成语法不是物理
air/lands 只绑生成器，手搭从不查空邻居——可以留没封顶的塔、墙端悬空。gen 提示（权重/允许层高/tags）与 gen_faces（junction 手搭四面全 junction 自适应、生成器用角/T/十字三固定形状带权 1.0/0.3/0.08）把放置兼容性与生成拓扑分离，避免生成器面对四面可变件保不住连通。审计 `genFacesAudit`：gen_faces 权重为正、形状面型已定义、手搭 faces 与 gen_faces 不混。aliases（wall_corner/wall_t→wall_junction）给旧存档迁移，吸收时查目标存在、别名无环（原仓不查）。

## 4. Join parts：视觉接缝与 socket 规则解耦
149 个条件子网格（14/22 件带 parts，junction 34、keep 29），base+条件成立的 parts 合并成一网格，邻居变了才重查；parts 只管显示、永不改 socket 规则。条件语言：`dir:alts` 多选一、`!` 否定、`dir-:` 看低一层邻居、`#tag` 看标签、`empty`、`~k/n` 按格子位置哈希定选（树四种形态、原点取 0 号供预览），多条 AND，多格件可指定条件原点格。纯核 `evalWhen`+`joinPartsAudit`：条件可解析、引用 socket/tag 已定义、互斥备选面数不许当渲染面数相加（parts 23954 面含互斥备选，远超 base 9612）。缺口：条件无计数/旋转/跨面 OR，复杂拓扑只能预建更多 part；keep 全局件（parapet/entrance）只看代表格，部分占用会不一致。

## 5. 叠层分解：堆叠读作一体靠层段切换
每件拆成恒定主体+层界构件，上下邻居决定显示哪套：墙 plinth/sole、cap/fill、crown（上墙在则下墙去压顶垛口、fill 补到层顶，石皮课程编号 row0 连续、垛口锚全局 CELL/3 节奏）；房子 footing/jetty、roof/upper、山墙 link/link_tall；keep plinth+entrance/sill+front、parapet 有上层则隐。审计 `stackSwapAudit`：互补对条件必须恰好互补（d:X 与 d:!X），缺一侧接缝必露。接口填缝同理：塔 shoulder/link/door、keep abut/door、桥与楼梯按邻居表面距离选 reach 三档（墙面最远/塔与山墙近/keep 内缩中），连接是双边协议——来者 reach、受者隐藏垛口或长出门廊。

## 6. 石皮覆 mortar：顶点色砌体不用贴图不用布尔
墙面外凸 12mm 薄石块 quad 阵列（块宽 0.5、课程高 0.32、缝 0.025、错半块、逐块 shade 0.86–1.0、低处概率 moss、skip 挖门窗位），缝里露出 shade 0.74 深色本体读作灰浆；环形版给塔/井。2 三角一块石，同一 _skin_object 复用楼梯侧面与路面鹅卵石。审计 `skinBudgetAudit`：面密度、缝占比、proud 量级。代价明说：门窗是石皮缺口加表面贴件、不可通行，近看浮雕；件与件靠实体重叠拼装无布尔无焊接，隐藏面与共面 z-fight 是刻意取舍。

## 7. 四区 tint mask + role 主题：几何只带语义分区
顶点色 RGBA 编四区（A/B/C=红/绿/蓝通道、D=alpha0 全零），每件 roles 把四区映射到主题角色（10 种 role，四主题各恰好全覆盖），albedo=R·A+G·B+B·C+(1−alpha)·D，mask 模长<1 即逐面压暗。同一通道不同件语义不同（house 槽0 是 plaster、tree 槽0 是 leaves），是每件四色槽不是全局材质；主题区分靠 stone/roof/cloth 三色，砖与金都是复用既有 role 槽不新增。纯核 `tintAlbedo`+`themeAudit`：主题对全部 role 覆盖、线性亮度地板（原仓 0.15，加色透视显示下太暗读作透明——显示约束反向进构建门）、D 区 shade 无效要明报。kit 层三件套同源：one-hot mask+米制三平面 pattern UV+无材质 GLB，bevel+50° shade+WeightedNormal 是 chunky 质感配方；kit.py 是空间站 kit 移植、城堡只用子集，移植按在用清单裁剪不整包搬。

## 8. 度量合同与 catalog 单一事实源
2m 立方格（转 90° 占地不变）、原点在首格底面中心、装饰可探进上一格 ≤0.45m（逻辑严格、视觉故意漏）、地砖顶高出棋盘 0.06 防悬空。catalog 顶层 {grid,sockets,aliases,pieces} 引擎无关，sockets 整表原样导出给消费方，件字段透传+覆写 aabb/tris/solids/parts。审计 `catalogAudit`：id 唯一、socket/alias 引用齐、parts 网格命名 `<id>__<part>`。缺口登记：透传 schema 拼错字段静默进 catalog、导出无原子性无版本戳、solids 永远单盒填实凹形（城门洞碰撞层堵死）、aabb/tris 只算 base 低报、OVER 等施工常量不进 catalog 引擎只能反推、glTFast 镜像 X 须加载时 neg x 并 swap e/w 一次。构建门只有三道 assert（主题覆盖+亮度、id 不重、parts 键集合相等），socket 引用与几何出格都不查——吸收时补齐。

## 9. 概念图两级风格锁定，图模之间是缺口
先一张等距 sheet 扫 4 调色板×2 seed（prompt 只换 palette 槽，风格词 chunky readable/clean silhouettes/flat-shaded soft bevels 与 kit 的 bevel+shade 语言对齐，调色板明亮因加色显示），人工选一，再以选定图为 image-1 条件逐件分解 22 张单件参考图（同 seed 求一致），prompt 全文存档可追溯。缺口：参考图无尺寸/网格/接口信息、单视角看不见背面底面，图→模一致性全靠建模者目测。审计 `conceptLockAudit`：风格方向数、选定参考、逐件参考与件 id 对齐、prompt 存档；吸收时补件尺寸表进规格+参考图与渲染图并排验收。

## 边界
WFC 生成器、Unity 消费端、手势沙盒不在仓内，生成质量与村庄效果未亲验；GLB 内 mask 绑定未读二进制核实；门窗不可通行、连接多处不对称（broken 件无 join、gatehouse 只认双塔、house 只连山墙）。未实渲、真 GPU UNVERIFIED，PARTIAL 不摘。资产 CC0 可借形体（逐件核许可后），但包内 0 图纪律不变、借件走五查。
