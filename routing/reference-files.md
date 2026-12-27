# 参考文件用途（一行一份）

spec/routing-index.md 的明细：每份参考文件的用途、来源许可证口径、PARTIAL 状态。先在路由索引查主 spec，再来确认边界；来源许可证以各 spec 声明为准。行尾·PARTIAL = 原创实现且 PARTIAL。

## 流程与验证
| 文件 | 用途 |
|---|---|
| spec/routing-index.md | 本索引：题材→主 spec→生成件路由表、反模式、流程摘要 |
| spec/routing.md | 题材路由：原型矩阵、题材词→形式词→资产→模板 |
| spec/object-analysis.md | 1.6 段主体结构研究八步（识别→真实结构→身份特征→大/中/小尺度→逐结构选表示→独立原型→参考对照→场景组装）+对象规格模板（水母全例）+四关+representation 六字段与多机位五视图/性能账验收（§6） |
| spec/structure-generation.md | 结构生成（1.6 段生成方法层）：morphology 三级+五类 relationships 可测定义+非均匀 CV 剂量+删结构+局部优点保留+跨对象构造法与痕迹检测问句+投入分配建议（非实测），PARTIAL |
| spec/visual-reverse-engineering.md | 视觉逆向工程 VRE：目标/当前同模板分解+差异清单+假设实验淘汰+知识五级保存，段 9/10 执行方法（非新段），Lite/Standard/Pro 分档 |
| spec/diagnostic-views.md | 诊断渲染十模式（01轮廓02灰模03法线04深度05基础色06直接07镜面08透射09无辉光10最终）：逐层定位丢失+丢失签名表+跨题材例，关 4 定位工具 |
| spec/visual-design.md | 1.5 段视觉设计：概念 A/B/C 真不同选方向、主体预算、主体独立门、两级候选 |
| spec/visual-reference-library.md | 外部视觉参考库：包外目录/索引 schema/采样抄靶/禁贴背景红线/两路线验收 |
| spec/spec-templates.md | WorldSpec/IR 模板 |
| spec/first-draft-protocol.md | 一稿协议：数值靶/灰模门/多候选/机械门禁/预算，顺序不可跳段 |
| spec/multi-candidate.md | 多候选与维度增益实测（指针） |
| spec/search-protocol.md | 候选搜索协议：机位/参数/联合/结构回退四轴、结构硬缺陷触发须 H、§9 选优前置门、选优门防漂移、候选预算与渲染成本（Search8 实测） |
| spec/scene-representation.md | 场景表示与环境关系：formation 选几何/多尺度三尺度/环境场单一事实源/接触三件套/一场多用联动/结构回退决策表/诊断序与验收（机制本体在各专项 spec） |
| spec/representation-routes.md | 表现路线上限：冻结/真实结构/多尺度/参考驱动/混合资产五路线四题盲评实测+路线F真实数据锚定/地标可识别性门/时间盒协议（Astra Worlds六世界，作者自述），PARTIAL |
| spec/audit-checklist.md | 审计八项，PASS 前逐项报数值 |
| spec/pitfalls.md | 踩坑检查点，流程链每段开工前过对应项 |
| spec/director-protocol.md | 导演协议：真三维零欺诈/五级造物/验真微控条/红队Gate/溯源表，冲突取舍已裁决 |
| spec/vegetation-detail.md | 植被实验增量原文（本体 vegetation-and-forms 摘要） |
| spec/water-detail.md | 水体实验增量原文（本体 water-rendering §1–15） |
| spec/water-lab-mechanisms.md | dxu/water-shader-lab(MIT只读README,数字自述)：分层开关DAG记忆/拆解巡游一步一层暂停不停模拟/模拟视图分离/双求解器同源镜像免readback/溅水体积账/折射偏移钳制/焦散近似声明/泡沫含气历史/喷雾片到滴/尺度分离/导览机位对照·PARTIAL |
| spec/cloth-lab-mechanisms.md | aronhy/clothlab-3d(专有只读README,数字自述)：XPBD子步不变性/系带释放状态机/版型裁切拓扑撤销/独立透肤层denier-Fresnel/姿态morph-SDF同步/多pass导出对齐/本地导入手势隐私/棚光预设隔离·PARTIAL |
| spec/silhouette-anchor-mechanisms.md | 惊艳计划第2步形体锚点(原创,比例estimated不抄资产):六类主体各5锚点(尺度单元/横向比/占幅/负空间/识别件)+剪影门可辨识代理(占幅/三级起伏/等距齿/负空间)+语义预算10件散布<=20%(PARTIAL,held-out盲评未真跑) |
| spec/material-calibration-mechanisms.md | 惊艳计划第3步材质标定(原创,区间estimated未对真实照片标定):雪/车漆/毛发/皮肤/金属/玻璃hero/support剂量区间(roughness/metalness/SSS/clearcoat等)+招牌规则每例一极致其余降档+高光预算最亮1%质心落主体框(PARTIAL,未实渲) |
| spec/stunning-pipeline-mechanisms.md | 惊艳流水线(用户盲选3/3固化):参考图定构图+CC0真实资产填材质(包内0图)+同几何对照+多候选盲选key封存+胜利沉淀recipe,胜率>=2/3流水线化(PARTIAL,3题单评审非真GPU) |
| spec/world-director-mechanisms.md | 世界导演协议(Ada可编辑世界×Opus5.6乐谱/身份守恒接线):六意图路由(编辑保全/导演力/乐谱卡点/身份守恒/世界复用/惊艳默认)+declare必填+计划审计fail-closed,本体在各专项 spec(PARTIAL,未实渲) |
| spec/astra-studio-mechanisms.md | Astra工作室手册(@imryven长文只学机制不抄prompt/价格,数字自述):规则审计先删后加/effort档位路由/上下文悬崖交接/缓存前缀冻结/看片QA第二遍停机/persistent准入转向/brief七问(PARTIAL,未真跑) |
| spec/frost-shatter-mechanisms.md | GameDev-AI frost-shatter(原站空壳/源码未逐行,公开描述核到冰封人物胸口裂开):封壳生命周期八件原创(PARTIAL,未实渲) |
| spec/residen3d-mechanisms.md | Residen3d等四链接:GPU常驻与compute光栅+JeffFX分型导出,Bisat/Transient证据薄只登记(PARTIAL,未实渲) |
| spec/clearwater-fish-mechanisms.md | Clearwater Bay(空壳只核36种7巨型):图鉴发现账七件原创(PARTIAL) |
| spec/night-pool-mechanisms.md | Night Pool(空壳只核标题):夜泳池光账七件原创(PARTIAL) |
| spec/filament-lab-mechanisms.md | Filament织物实验室(空壳+公开介绍):张力破口账八件原创(PARTIAL) |
| spec/first-draft-detail.md | held-out 一稿记录原文（本体 first-draft-protocol §0–6） |
| spec/score-loop.md | 评分闭环：配对盲评/score-to-target/平台期停机/anti-slop/卓越量表 §8 |
| spec/validation-protocol.md | 验证协议：无技能/有技能/原版三列对比流程 |
| spec/verification-pipeline.md | 验证通路：L0静态→L1机械门→L2复跑对照→L3独立评审→L4终判，入口 tools/verify.mjs，跳层声明降PARTIAL |
| spec/theory-and-evidence.md | 理论总纲/归因/原型/定数台账 |
| spec/evidence-ledger.md | 效果证据台账：定数链分母/口径/评审方式+口径警告，引用定数先读 |
| spec/install-and-trigger.md | 安装与触发：各 host 技能目录/触发词/验证触发 |
| spec/engine-adapter.md | 引擎适配接口：资产→引擎原语映射/材质参数传递/性能校准/新引擎验收（MAGE 待填实） |
| spec/prior-externalization.md | 先验外化增量 |
| spec/detail-polish.md | 细节打磨 R1–R66：密度/构图/色彩/形体/接触/机位/媒介先行/导演路由接线等逐轮维度 |
| spec/browser-code-evidence-mechanisms.md | 在线站空壳/深挖证据：证据五档+加载分母+运行态标记+镜像许可+分母冲突并列（PARTIAL） |
| spec/skill-eval-mechanisms.md | 技能自评（NVIDIA SkillEvaluator 方法沉淀，Apache-2.0 只学方法，Tier2/3 未跑，经验 R63）：规格重复孤儿/装载预算对宿主上限/配对增益账 INCOMPLETE 不算平/合成题集门/目录分母快照（PARTIAL） |
| spec/loop10-density-mechanisms.md | 密度迭代负结果：边缘密度饱和判据，统计接近分不是质量分，饱和后回生成层加语义件 |
| spec/loop30-polish-mechanisms.md | 循环打磨负结果：剂量阶梯/边际递减/指标博弈护栏，接近分≠质量分 |

## 渲染与光色
| 文件 | 用途 |
|---|---|
| spec/render-quality.md | 渲染质量链入口：精致度逐项核查顺序 |
| spec/render-systems.md | 渲染系统层：布光/物理材质/IBL/阴影/PBR 三图/相机表 |
| spec/color-and-light.md | 色彩与光影：配色秩序/色温/价值梯度/阴影/接触影/IBL 标定 |
| spec/color-management.md | 色彩管理：色彩空间/tonemap/输出变换纪律 |
| spec/lighting-theory.md | 光照原理：渲染方程分账/EV/HDR/GI 五代/遮蔽家族 |
| spec/lighting-2d.md | 2D 光照与程序化法线：五问题分账/数据语义/剖面法线/RNM/可见性 Tier 0-3/面积可见率/EDT·JFA/fluence·RC·HRC/G0-G7 Gate/反模式（MAGE 审计与真机 BLOCKED） |
| spec/light-and-material.md | 光影材质数值基线 |
| spec/material-recipes.md | 材质配方与足迹衰减律（tuned 待复验） |
| spec/material-extensions.md | 材质扩展：基础 PBR 之外的扩展模型与降级 |
| spec/openpbr-mechanisms.md | OpenPBR Surface(ASWF v1.1.2)：slab/layer/mix 结构+42 参数全表与 44 类/Filament 缺口账+EON 粗糙漫反射/F82 金属边缘/coat 变暗粗糙化/体积系数/Abbe 色散/薄壁/fuzz 语义差/双向转换 lossy 清单(规范只读·PARTIAL) |
| spec/perceptual-world-mechanisms.md | 四链接方法论：hero/远景交接+weather四通道(cloud-atlas MIT)/单相位时钟+谐波分潮+循环闭合(tideclock无许可只学思想)/光谱错位采样+等值带+尺度揭示(tornasol无许可)/感知波场+距离步态逆解+分层快门(spider-view无许可)·PARTIAL |
| spec/shot-element-mechanisms.md | 分镜头渲染元素对照盘点(十镜头逐项覆盖与缺口)+缺口九核:镜头光晕/参数曲面/裁剪构建/嵌套介质Cauchy色散/液滴弯月面/VAT烘焙预算/体积降级/镜头转场/SDF文字,实时降级阶梯落账(用户对照表·PARTIAL) |
| spec/pipeline-contracts.md | 六技能框架对照吸收:坐标系契约(手性/单位/版本锁定)/拼接板账/画质+帧时双门(SSIM+瓶颈树)/镜头元数据契约,主体已覆盖只补真缺口(·PARTIAL) |
| spec/gem-polish-mechanisms.md | frontiergames《ひとつぶ》宝石研磨提炼(原站JS空壳+介绍文):研磨场四账皮/雾/永久云/粉尘+双工具门控(粗磨雾地板/细磨被皮挡)+过磨heat预警损伤双账鉴定+未磨区引导转位+光学家族核(星光/猫眼/变彩/条纹)+图鉴宝石箱账·PARTIAL |
| spec/vols-gs-mechanisms.md | VolS-GS(GPL+Inria双许可只学原理)可重光照高斯体积SSS:高斯支撑作有限体积输运域非局部出光/绕数占用64^3/调和面电导+边界A/多重网格PCG+伴随梯度/首散射+单散射+菲涅耳/128光位SVD传输基/OLAT重复帧修正/分阶段开项(PARTIAL,未实渲) |
| spec/gaussian-splat-mechanisms.md | 3DGS提取协议(live browser网络抓资产/look切换判定/签名URL不落盘)+格式账(PLY激活前值/.splat32B无SH/SPZ NGSP/SOG清单/KSPLAT弱证据)+EWA投影/排序确定性/前到后合成+.spz资产族账(浏览器实测look换资产非着色层,逐look审计/缓存键/原子切换,PARTIAL) |
| spec/opus56-list-mechanisms.md | Opus56榜单技能相关深挖:checkpoint进化/年代×类型/活城市/过度自检+环境能力清单/效果驱动仿真派生/动效范例锚定/品牌规格/体感输入/风格领地账/MCP管线账/提示词溯源/子智能体分工(PARTIAL) |
| spec/asset-library-mechanisms.md | Charge Open Movie Library(CC0,介绍文只读未下载资产)：许可逐件判定(包级声明不代替逐件/未知block)+清单审计(source/version/hash/deps闭包/仿真缓存帧账)+预组装展开三角预算+材质配额+入场单位轴向归一尺度疑错(PARTIAL) |
| spec/aquarium-mechanisms.md | ft-lab/aquarium_tank(MIT)腔棘鱼水族箱：鳍条场同源/鳞片叠瓦+剖面弧长鳞坐标/对角鳍步态/路径shelter派生行为/玻璃污垢四通道/烘焙tile账,物种数据不搬(PARTIAL) |
| spec/tiny-wild-mechanisms.md | mindblown TINY WILD(介绍页只读,无开源许可)异种护送：三足步态位移驱动/鞘翅逐级状态机/扑翼滑翔占空/移动域高度带槽位追赶卡住补救/到家全员账本/分层通行过渡点·PARTIAL |
| spec/mengto-increment-mechanisms.md | MengTo/Skills(MIT)301→310新增9件增量:地牢连通环数+身体净空腐蚀审计+独立种子流/反应表面支撑层传导+同tick结算/蒙皮装配审计palette权重克隆握把·PARTIAL |
| spec/fragile-excavation-mechanisms.md | Studio Ziver day-052冰与玻璃工房(官方玩法说明只读,无开放许可)：锤击冰厚衰减分级损伤/安全力度互逆/断开碎块才脱落/露出完成判定/鉴定价完好度/手势消歧取消区·PARTIAL |
| spec/tsubunova-increment-mechanisms.md | HarukiExplorer/tsubunova(MIT)增量:技能信号路由蓄力终端只认一次/武器拖尾历史环静止不出传送清/Cast拦截移动球/聚集螺旋,粒子本体§18已吸收不重做·PARTIAL |
| spec/terrarium-mechanisms.md | webgpu.toys Terrarium(一句介绍只读,本体空壳)嵌套透射盒阵列组装账:变体均衡分配/壳模糊角/内容-壳-框三遍+overdraw/软硬对比分开判·PARTIAL |
| spec/kitesurf-mechanisms.md | kitesurf golden hour(操作说明只读,本体空壳)风筝耦合:表观风/风窗因子转向操纵风筝非板头/升力平方律/绳垂度/蓄力跳/波面斜坡落地判定·PARTIAL |
| spec/gem-shaping-mechanisms.md | pgandslot宝石研磨職人(玩法说明只读,与hitotsubu不同游戏)目标形塑形增量:模板贴合欠削过削双账过削双倍权重/引导线三类/四工具足迹匹配/划痕方向阶段信号横切有效·PARTIAL |
| spec/silk-shade-mechanisms.md | csdjk/LcL-SilkAndShade(MIT,只读)穿着织物：局部接触投影+全局反例/撕裂双门/破口种子轮廓/材料-穿着坐标同步/时步封顶与按住缓存等价/表面润湿三水分清/按需加载首屏账·PARTIAL |
| spec/motion-factory-mechanisms.md | de1lymoon Opus5.6 Motion Factory长文：代码/生成/动捕分工路由/三视图门/入场先报不动/清理序+密度预算+剪影停线/评审环渲染不变不许涨分/跳步声明,数字未核实·PARTIAL |
| spec/one-square-metre-mechanisms.md | One Square Metre(本体空壳,介绍页只读)一平方米触感小景:扫风衰减涟漪延迟/拽布钉边应变/慢描融霜回冻开花双门/种子涡升空flick双门/面积锁死画质预算/风声跟手·PARTIAL |
| spec/koukani-fx-mechanisms.md | koukaniFX(Apache-2.0只读)作画风2D特效：帧纯函数+三层表示(solid/fluid/sharp)/コマ打ちツメ与絵hold账/时间warp六式+冲击帧反解锚定/运动出方×軌道×結末代数与候选分母纪律/転換覆盖场有界位移全覆保证/セル重ね段取り角色配色/2色墨级先描后上色·PARTIAL |
| spec/world-taste-mechanisms.md | StarKnightt/world-taste(MIT只读)品味流程：三旋钮realism/density/life/单方向昼夜分相/逐机位参考配额+数字观察/固定五机位检查must-fix与look-at分账/slop六类审计/每系统两轮换方法/运动滑步骑手账/交付证明四件·PARTIAL |
| spec/neon-river-mechanisms.md | iamtechartist/threejs-neon-river(MIT只读)无尽夜河：直布局环弯折wrap接缝周期/解析雾视线积分发光穿雾/涌光前锋/滑动波片+发光片双账/镜面竖条不对称/鼻路径跟随体/可见性摆放/淡出换机位/单事件多投影·PARTIAL |
| spec/sculpt-forge-mechanisms.md | islandmed/SculptForge(GPL-3.0只读不复制)雕刻：笔刷即配方数据宽松钳制严格拒绝/dab弧长间距/统一mask-hidden影响钩子/属性惰性与拓扑命运账/quad partner审计/雕刻层blendshape拍平/LOD链/重拓扑选型/预测笔画preview-pop判据/生成器入场·PARTIAL |
| spec/pixel-phase-mechanisms.md | kumi0708/pixel-art-surface-effects-lab(MIT,fork自rhinoc/xprite-phase,只读)：内在几何反推(聚类+精确EDT+高度与明暗无关/曲率腔檐/描边是边界)/亲和场G带符号权重雪苔翻号/stage+rank双量化进度只揭开/跨层风遮蔽+斜俯视足迹投影/描边抬升悬垂丝防直切/调色板替换守恒/PhaseMap打包/反事实审计·PARTIAL |
| spec/animating-worlds-mechanisms.md | OpenAI Animating Worlds(官方文章只读,规模数字自述不作定数)可编辑世界：元素独立编辑+keep哈希保全/导演力物理定姿接触涌现/双时网格morph/光学相机函数组/对数尺度桥拉镜/介质双面折射/套件组装/纤维分型/脱离翻滚/逐轴精修局部性/世界复用投影·PARTIAL |
| spec/vrrt-mechanisms.md | uns1k1s/VRRT-Mesh-Gaussian-Renderer(MIT只读,NVIDIA源码不吸收,FPS作者自述)可变速率光追：预算恒定速率可变0-16spp/时间梯度预检+去遮挡显式/历史累积计数/方向相干调度/可重光照高斯+三角代理配对/排序复用/辐射缓存资格/降噪spp图审计/性能对照诚实账·PARTIAL |
| spec/any-hair-mechanisms.md | baitouwuya/any-hair(Apache-2.0只读,数字自述)发块转groom：引导线子发精确分配/头皮生根预清除/发束剖面/束发喉口收拢/HairCards预算与头顶封口/XPBD烘焙属性/导出偏差最大值审计/发旋分缝流向·PARTIAL |
| spec/op-nova-mechanisms.md | ZSeven-W/op-nova(MIT只读,数字自述)AI原生引擎：确定性战斗可解性图BFS求通关序列/草稿应用双态门+基线哈希乐观并发/按类调度优先序+失败三级/队列预览与执行分开/导出引用闭包+平台预算预留/导入caps与损失声明/性能对比固定轨迹三段分账·PARTIAL |
| spec/astra63-atlas-mechanisms.md | carpentry-liu图谱439例(只读元数据,归因自述)：时间状态层scrub/重建溯源账/可验证仿真审计+逆问题区间/千人群集灰模门/联动选择+投影歧义/软体充气迟滞+塑性压溃/参数扫描边际·PARTIAL |
| spec/opus56-atlas-mechanisms.md | carpentry-liu图谱opus56筛选72例(主分组56+跨模型16,只读元数据,归因自述;已覆盖27/部分35/真新10)：路亚钓鱼账/取景甩出修复/力矩反推/对数尺度梯/观察者眼睛/物理时间/多米诺音乐/莫比乌斯行走/标注锚定+部分择优6组,esp32制造登记不做·PARTIAL |
| spec/tiny-planet-mechanisms.md | lasseastrup/Tinyplanet(无许可证只读,只学思想)小行星：形状/气候分账(气候 GPU 即时不重生成)/icosphere计数/气候场三来源(Hadley带+距岸)/Whittaker覆盖序/世界大小相对尺度/道具方向锚定+预算精确分配+村庄朝向/晨昏线单源耦合/导出保真声明/球面大圆飞行+昼光跟随声明·PARTIAL |
| spec/flexora-mechanisms.md | recode2025/Flexora(插件GPL-3.0/NeDO Apache-2.0只读,数字自述)针织撕裂：逐列承重脱针梯/释放强度剂量阈值/静止保持蠕变脱落/撤握开口保留/股线级联双层传载/按可见性选表示/弱区绘制/烘焙携带保全·PARTIAL |
| spec/battleworld-mechanisms.md | battleworld.io(首页+agent guide只读,未调用API)补丁工坊：认领租约3天上限3/先复现再补丁/精确锚定唯一匹配限额/双轨交付刷新重放hold/能力边界人审/范围护栏限流/陪玩同意链·PARTIAL |
| spec/ca-unity-mechanisms.md | gamemakers.jp报道CA.unity#12三讲(视频未亲验,ms数讲者自述)：粒子CPU/GPU选型路由+instancing反模式门+盈亏平衡/法线只烘焙内存账(固定光照条件+净节省扣lightmap增量)/动画焦散强光二阶调弱光保渐变光筋不断+迟滞·PARTIAL |
| spec/lol-vfx-mechanisms.md | ricocc/lol-vfx-style-guide非官方阅读站(原稿Riot,只读文本不复制原文图色板,演示未亲验)：主次元素多通道分离/判定对齐贴地提示/重要性分级单调/明度饱和预算带极端门/互补色主导权/预备消散残留预算峰值标记玩法时刻/形状噪声方向拖影·PARTIAL |
| spec/procedural-mesh-mechanisms.md | SiggiG/ProceduralMeshDemos(MIT只读README)网格：属性同长索引绕序审计/切线跟UV账/接缝复制vs焊接/平光滑法线选型/分形精确预算+计数双钳制/空间殖民管道模型/管线弯头防翻/参数再生契约/动画更新路径拷贝账·PARTIAL |
| spec/eteru-vfx-mechanisms.md | SunneV/Eteru-ThreeJS-VFX(Apache-2.0只读,fx=419本体空壳未亲验,预设数自述口径漂移)预设目录治理：稳定 ID 锁墓碑不复用/种子回放缺省=ID还原原作URL往返/三级文档effect-composition-scene防偷带/积木引用闭包/表面反应矩阵缺格显式/反应雾双波分账/导出保真四项+档位声明/目录分母三口径+LOD迟滞·PARTIAL |
| spec/foods-mechanisms.md | maxliebscher/FoodsJS(MIT只读)食物：plan/build分离JSON/年代错置门食材到达分地区/cook绝对量(厚滞后/湿法封100不褐变/面团涨定/最未熟部件)/age绝对量易腐率覆盖减霉/状态向量范围/pantry共享池一菜一draw状态写纹理不重建几何阴影needsUpdate/挂货环高/空闲停绘,外观非食品安全·PARTIAL |
| spec/lakeside-fireworks-mechanisms.md | firework.domintai.com(本体空壳只有标题+wave field加载文案,未亲验)湖畔像素烟花题材通则原创:像素量化火花/调色板守恒/弹体生命周期/湖面波场倒影错位衰减/爆光耦合小镇/五层分层/终幕密度预算(PARTIAL) |
| spec/nano-code2video-mechanisms.md | NVlabs/nanolize nano-code2video(Apache-2.0,1159文件深挖只读,数字自述)：深挖分母规则/票据验真同图不问对照孪生/评审校准一错全禁/没看一等公民/发现账本闭环变差扣噪声/QC计划解释一处/保护值首行解锁保留守卫/等待非失败/省票穷举证明密度门/成本增长缩放kept-void/冷读露馅三遍brief契约/工艺量级/关时逐字节具名豁免窄放行·PARTIAL |
| spec/nanolize-mechanisms.md | NVlabs/nanolize(Apache-2.0只读,数字自述)+rally拖杆页(未亲验)：四角色防火墙 author 不见测试/敲除验证冻结契约/未跑记缺口通过绑定确切文件哨兵/修复有界功能先于压缩/product=video三档验收visual-exact-tolerance抖动界/trace need-set/隐藏值空间held-out/双版本同步拖杆同帧mesh-final/瘦身复用序永不砍·PARTIAL |
| spec/atlas5-polish-mechanisms.md | 图谱五例三轮打磨针对性优化:贴坡符号门/亮面积剂量/post三硬规则/表面约定与贴花排序/飞溅三群与体积三层/噪声值域与streak轴/徽章化与色相跨度(原创纯核detail/atlas5-polish,PARTIAL) |
| spec/prism-forge-mechanisms.md | CGbox介绍文PrismForge(Blender插件,厂商自述未试用)玻璃杯具：液体体积↔液面高剖面反解/倾斜液面溢出角/材质预设sigma+参考厚度可比性/焦散集束预算假真声明/曲面标签包角畸变/依赖烘焙审计·PARTIAL |
| spec/theme-pack-mechanisms.md | antigravity-themes(站体空壳,贡献指南只读)双模式主题包交付账:18 syntax token+对比度矩阵注释3.0档/明暗非反色/壁纸分区保阅读中心/SVG安全门/桌宠精灵表·PARTIAL |
| spec/gamedev-increment2-mechanisms.md | csdjk/GameDev-AI增量二:无确证新条目(精选三件为已登记studies曝光),补已登记雪地变形轨迹压痕体积守恒+封面首帧保真门,模型替换上限登记宿主工程·PARTIAL |
| spec/sand3d-mechanisms.md | Sandflow-ai/sand3d(Apache-2.0,与沙模拟无关的LLM建模库,bpy GPL依赖不引入)：命名坐标系代数/可执行关节/构造标签存活/静态就座/step预算契约,沙水流体已有领先不吸收(PARTIAL) |
| spec/pipeline-surf-mechanisms.md | Pipeline冲浪浏览器实测：管浪风险收益(管深倍率二次危险率指数/期望入账内点最优/出管才兑现)+尺度压迫(浪高人身比定档/骑手可读地板)+菜单即演示(同场景同时钟同规则/接管不跳变,区别于attract自玩)·PARTIAL |
| spec/blue-velocity-mechanisms.md | bluevelocity水上摩托提炼(原站JS空壳+介绍文):喷射转向/滑行抬升/波面腾空/空中特技账/点按长按消歧/水花账/三模式检查点计圈·PARTIAL |
| spec/gamedev-catalog-mechanisms.md | csdjk/GameDev-AI(MIT)全站40条逐类对照:战争迷雾LOS+记忆/UV笔刷接缝/Panini投影/调色套件(混合曲线LUT/LGG/白平衡/锐化账)/SDF粒子碰撞/网格粒子出生+视差闪卡·PARTIAL |
| spec/gamedev-material-mechanisms.md | csdjk/GameDev-AI(MIT)材质目录：溶解/菲涅尔边光/MatCap/流向图双相位/三平面/薄膜六机制不变量与 declare 审计·PARTIAL |
| spec/linear-casting-mechanisms.md | achrefelouafi/LinearAbiltyCastingThreeJS(MIT,资产不在MIT内,只读)：瞄准状态机统一cast契约/米制SDF指示器读数诚实/travelling front解析时钟/无量纲记录+live参数/snap双时钟/参数ribbon角色复用/beam三层权重/灯池预算契约·PARTIAL |
| spec/opus56-mechanisms.md | dataelement/awesome-opus-5.6(名单CC0,作品多无许可)22例：乐谱即世界模型(整数帧节拍网格/乐谱查询层/track绑定账/事件账本/母带响度)+身份守恒变换(元素池key匹配/刚性件/爆炸装配/pass门一致/守恒单调/帧审计/EDT铺装)·PARTIAL |
| spec/opus56-6repos-mechanisms.md | Opus5.6六仓(JackChen/emilyduet/flowith/evalcases/fengyiqicoder/mehditalebi)857条去重：验收即玩法(attract/demo同规则/bot分离)+笔势识别+体素贪心网格+线团针织浇铸守恒·PARTIAL |
| spec/film-timing-mechanisms.md | X帖sunset_evm四角色/timing.json单一时钟：Director/Builder/Sound/Critic交接账+timing校验+导出帧计划(10s30fps只导300帧)+弹簧过冲闭式+硬检查先于盲评AB+BT.709打标(要点转述原创实现,PARTIAL) |
| spec/vfx-forge-mechanisms.md | kevintngo/vfx-forge(MIT)15效+引擎深挖:欧拉气体/体积链/损伤场逐片显形/光谱大气纯核,题材已有不重做·PARTIAL |
| spec/pixel-world-mechanisms.md | aimrdy/pixel-worlds(MIT)悬浮方块小世界：像素画EPX+投票mip链与整像素纪律/动态部件合并账(part-id+矩阵调色板)/多方位剪影IoU跨作品防重/逐像素颤动定位+held对照·PARTIAL |
| spec/poolroom-mechanisms.md | 泳池后室题材通则(poolrooms-next站空壳未证实,不声称复刻):模数房间图连通回路门洞对齐/静水反射+Beer+焦散分账契约/瓷砖世界网格转角对齐与摩尔纹衰减/涉水漫游碰撞减速帧率无关·PARTIAL |
| spec/rayengine-mechanisms.md | juggrnaute/rayengine(Apache-2.0,介绍文+README只读)路径追踪量测：线性HDR真值对账/冻时间定路径采序列看闪烁/时域settle账/镜面主表面替换/按功率选光pdf分账/能力探针fail-visible·PARTIAL |
| spec/fluid-mechanisms.md | jeantimex/fluid(MIT)粒子流体：SPH双密度松弛+近压/MAC tent传输+PIC-FLIP混合+APIC仿射钳制/外推含真零/红黑GS泊松残差账/漂移单侧补偿/白水三态/屏幕空间弦长厚度/哈希碰撞审计/CFL子步/半径解耦(只读原创实现,源缺陷修正,PARTIAL) |
| spec/fire-mechanisms.md | maxliebscher/FireyJS(MIT)解析体积火焰：反应薄层段积分+质量归一体积/蔓延三通道(接触max/辐射环带/飞火哈希)+防火带断言/热材料体历史单调与回火/风历史回溯+在途燃料延迟(只读原创实现,源自调值不抄,PARTIAL) |
| spec/stained-glass-mechanisms.md | iamtechartist/threejs-stained-glass-animals(MIT,只读)：光视角双层染色(shell孔径墙×inside遮挡,bias防acne/软度随距展宽)/Voronoi铅条片场逐片哈希随机/按铅条切体三角归片顶点分裂/逐片装配鼻先序熔铅热/投彩球极幻灯/体积步进同源光束/静动光图缓存·PARTIAL |
| spec/particles-and-post.md | 粒子分层/生命周期/软粒子 + 后处理链序与分档预算 |
| spec/weather-system.md | 天气单一状态源:控制/派生/历史通道、太阳几何昼夜季节、降水接触、有限路径雾、锋面采样、闪电通道、湿面/积雪响应与分档预算（PARTIAL） |
| spec/codevember-mechanisms.md | akella Codevember 30日逐个：精确循环构造/烘焙容差/场驱动/视点限定成形/光传输分解/色带投票(PolyForm Noncommercial只学机制) |
| spec/astra-gallery-mechanisms.md | Astra Worlds 画廊 96 投稿：控制与运动/导航感知/程序化音景/运行时自适应画质/镜头手感/NPR 链/交付契约与降级/玩法机制/渲染增量/文案封面(作品无许可证只学机制;生成件 PARTIAL,实渲分级见 §15 证据矩阵) |
| spec/vitrine-mechanisms.md | felixpy/vitrine(MIT)评估：存储量语义/观察契约/A/B-repeat-A/光栅portal/平面反射/斜率矩/飞行辅助·PARTIAL |
| spec/camellia-mechanisms.md | jeantimex/camellia(MIT)：半径门控瓣面/标定去遮挡传播/无栈BVH/焦散缓存分账/薄片透射三口径/介质状态机/解析薄壳·PARTIAL |
| spec/production-governance.md | 卡兹克圆明园工作流帖：环境探针/实例化共享/资产引用去重/并发分波/中间文件生命周期/增长审计/渲染阶梯/导演steering(原创实现,PARTIAL,作者自述数字不作定数) |
| spec/mobile-tbdr.md | 移动 TBDR：tile 架构约束/带宽预算/分档降级 |
| spec/explicit-api.md | 显式 API 映射：管线/同步/资源显式化纪律 |

## 题材资产
| 文件 | 用途 |
|---|---|
| spec/swash-system.md | 近岸冲流：浅水干湿/双涌浪/湿沙痕/侵蚀，PARTIAL |
| spec/water-rendering.md | 水体四场模型：高度/流场/光学体积/泡沫 + 光学深挖 + §19 FFT 谱合成海洋（PARTIAL） |
| spec/transparent-media.md | 透明介质：Snell/Fresnel/TIR/色散/体积吸收/多层嵌套 |
| spec/geology-assets.md | 岩石地形：岩性结构/节理侵蚀/分层遮罩/Form-Surface-Deliver |
| spec/geology-mountains-cliffs-detail.md | geology detail：远山/沟壑脊线/崖面层理凹腔参数与过冲边界 |
| spec/geology-skirt-water-detail.md | geology detail：talus 裙/避让遮挡账/水系连通/流光参数 |
| spec/geology-vegetation-blobs-detail.md | geology detail：团块/草叶身份件/删株剂量/崖灌木穿插 |
| spec/vegetation-and-forms.md | 植被七类/密度散布/标准形体件/建筑材质标定 |
| spec/canopy-system.md | 叶幕系统：空隙四类先行/天空比·最大遮挡·空隙尺度·轮廓复杂度四指标/遮挡场驱动光斑·干光·光束，PARTIAL |
| spec/ground-contact-system.md | 地面与接触：Environment Field 单一事实源/多尺度地表/板根根盘/水位湿带/环境驱动散布，PARTIAL |
| spec/cinematic-assets.md | 影视级素材：背景先行/Surface Fields/多尺度/磨损推导 |
| spec/mechanical-assets.md | 机械结构：模数/齿轮/铰链/管线/紧固/公差+精密深挖 |
| spec/biological-assets.md | 生物结构：解剖地标/肌肉/皮肤光学/毛羽鳞/步态+组织深挖 |
| spec/plant-semantic-assets.md | 植物语义：器官 ID/通道语义/状态材质/生态分布场 |
| spec/artistic-assets.md | 艺术化：风格锁三档/水墨绘本低多边形/一致性审计 |
| spec/tech-detail.md | 科技细节：PCB/封装/面板刻字/线缆/散热五链与密度预算 |
| spec/coverage-gaps.md | 覆盖缺口：布料/海洋生物/沙丘尘墙/工业厂房四类五组规格+选型+失败模式+验收（PARTIAL 实渲标定 2026-12-17 §5/未独立盲评） |

## 理论地基
| 文件 | 用途 |
|---|---|
| spec/graphics-foundations.md | 图形地基（GAMES101/202/106）：BRDF/纹理足迹/采样统一观/CSM/LTC/GTAO |
| spec/geometry-theory.md | 几何理论（GAMES102）：SDF/离散微分几何/样条标架/QEM/形状描述子 |
| spec/engine-architecture.md | 引擎架构（GAMES104/106）：可见性提交账/Pass 账/动画运行时/帧分账 |

## 玩法、交互与风格
| 文件 | 用途 |
|---|---|
| spec/game-systems.md | 游戏系统：权威接触/动作契约/反馈时序/AI 三层/遭遇 |
| spec/camera-and-interaction.md | 镜头与交互：物理镜头/相机所有权/scroll conductor/指针律/相机飞行交付契约 |
| spec/ui-and-motion.md | UI 布局动效玻璃控件：token 骨架/动效双口径/氛围纪律 |
| spec/motion-system.md | 动态表现：自然运动/视差/镜头/粒子联动/触摸/无缝循环/帧序列评估 |
| spec/perf-tiers.md | 性能分档：Low/Medium/High 成本表/LOD/移动预算/降级阶梯 |
| spec/style-recipes.md | 风格实例数值表与影片节奏（15 配方） |

## 目录与工具
| 文件 | 用途 |
|---|---|
| catalog/asset-index.md | 资产索引：题材词→生成件、精确度标签、来源 |
| catalog/material-catalog.md | 44 类材质参数 |
| catalog/asset-evidence.md | 资产来源与证据档案：逐件来源/实测/盲评/历史判定（状态以 asset-index 为准） |
| catalog/test-coverage.md | 单测覆盖与 PARTIAL 标注：无直引单测件逐件登记+直引覆盖计数 |
| tools/first-draft-gate.mjs | 一稿门禁五子命令：target/form（hero 占幅带+前景巨面门）/lint/perf（预算/资产尺度/机位硬门）/candidates |
| tools/frame-gate.mjs | 首帧门：空画面/全黑判定+构图 lint（黑块常开、声明式剪影团块/接触悬浮/椭圆轴比/文字溢框，未声明不判）+光照四维审计（--scene night/bright、--ground-roi 地面反光代理，spec/render-quality.md §5 PARTIAL） |
| tools/pixel-assert.mjs | 像素断言：暗/过曝/主体/色板，负对照须 FAIL |
| tools/density-gate.mjs | 密度审计门，缺指标 PARTIAL |
| tools/subject-separation-gate.mjs | 主体分离门：占幅/有效分离/ΔE/轮廓梯度，已接入 verify L1（框优先级 --subject > declare subjectBox > registry；无框 UNVERIFIED 不假 PASS；单测 tests/subject-separation-gate.test.mjs，校准 n=16+held-out 3） |
| tools/drift-check.mjs | 文档-代码漂移检查：引用存在/计数对账（件数重导+断言数指针化）/孤儿可见 |
| tools/verify.mjs | 验证单一入口：--level smoke/standard/full 聚合各门+案例库复跑+独立评审，L1 含保真/材质/校准三声明门与组装账对账；子命令 declare/stats/binding/self-test/ledger（prompt+演示双齐入选门）/budget（等预算 D 列账）/assembly/trigger（触发预检 §14.6）；spec/validation-protocol.md §14/§15.6-15.7、spec/verification-pipeline.md §4.10 |
| tools/material-floor-gate.mjs | 材质地板门：路线 E 默认启用判定/逐件材质类标定强制引用/起始带公式/地板不靠均值（spec/material-recipes.md §7，PARTIAL 待 held-out 盲评） |
| tools/score-calibration-gate.mjs | 自评校准硬门：交付分盲评口径、自评扣 0.4、差>0.2 冻结复评（spec/score-loop.md §10，PARTIAL） |
| tools/prompt-fidelity-gate.mjs | prompt 保真门：保真清单核对（身份/数量/硬约束/场景身份/交互，违硬约束/身份缺失/数量不符/场景身份错 FAIL、unverified 与无 evidence 的 present PARTIAL）+表示默认（空间类默认 3d/isometric/perspective、平面须 styleReason、2d 域 domain 豁免）+densityBudget（主体内密度/背景均匀撒点/负空间占幅靶）+hud 纪律（禁 generic-black-label）+构图三声明（主体占幅靶+实测/大平面盘点/背景语境层）（spec/validation-protocol.md §15，查声明不查像素、须亲眼/盲评合用，已接入 verify L1） |

## 2026-12-26 至 12-27 增量
| 文件 | 用途 |
|---|---|
| spec/absorb-parallel-upstream-mechanisms.md | 上游增量判定 + BLOCKED 站证据升级（吸收线并行件，PARTIAL）·PARTIAL |
| spec/borrowed-model-intake-mechanisms.md | 真模型借件入场机制（§172，PARTIAL）·PARTIAL |
| spec/cases-parallel-light-dose.md | cases-parallel 光色剂量门（2026-12-26 案例线写回）·PARTIAL |
| spec/cory-pbr-mechanisms.md | Cory PBR 材质库机制（§164，PARTIAL）·PARTIAL |
| spec/cozywater-mechanisms.md | 舒适水机制提炼（LeanEntropy/cozywater，MIT）+ 两站阻塞登记·PARTIAL |
| spec/eval-parallel-mechanisms.md | 评测防自欺门（PARTIAL，2026-12-26 评测线新增）·PARTIAL |
| spec/fantasy-castle-kit-mechanisms.md | Fantasy Castle Kit 机制（§169，PARTIAL）·PARTIAL |
| spec/filament-mastery3-mechanisms.md | Filament 吃透第三轮：未读部分（backend/工具链/samples/test/libs/后期） |
| spec/filament-openpbr-mastery-mechanisms.md | Filament × OpenPBR 吃透与灵活运用（统一能量账，引擎无关） |
| spec/gltf-core-mechanisms.md | glTF 2.0 核心机制(逐特性拆解,非扩展) |
| spec/gltf-extensions-mechanisms.md | glTF 非材质扩展与文件级特性（逐个拆解，引擎无关） |
| spec/gltf-material-extensions-mechanisms.md | glTF 材质类 KHR 扩展机制（逐个拆解，引擎无关） |
| spec/heuristic-learning-mechanisms.md | 启发式学习机制(反馈直接改代码)·PARTIAL |
| spec/light-parallel-optics-mechanisms.md | light-parallel 光物理三件套机制（2026-12-26 parallel 光线）·PARTIAL |
| spec/material-parallel-mechanisms.md | 材质并行线机制（PARTIAL，2026-12-26）·PARTIAL |
| spec/matsynth-mechanisms.md | 形成过程材质机制提炼（xirtus/Matsynth，MPL-2.0）·PARTIAL |
| spec/pbr-lobes-mapping-mechanisms.md | PBR 瓣全集与四格式映射（glTF ↔ Filament ↔ OpenPBR ↔ Three.js） |
| spec/pbr-materials-44-mechanisms.md | PBR 44 类材质逐类审计(参数甜区/瓣/glTF/展现)·PARTIAL |
| spec/pbr-showcase-mechanisms.md | PBR 展现机制(把效果展现出来)·PARTIAL |
| spec/photo-material-mechanisms.md | 照片材质入场机制（§171b，PARTIAL）·PARTIAL |
| spec/plane-to-pbr-mechanisms.md | PlaneToPBR 机制（§165，PARTIAL）·PARTIAL |
| spec/self-form-mechanisms.md | 自己生成精细形体机制（§174，PARTIAL）·PARTIAL |
| spec/shape-parallel-subject-mechanisms.md | shape-parallel-subject 机制规格（形体线，2026-12-26）·PARTIAL |
| spec/stylized-water-mechanisms.md | 风格化水机制提炼（dxu/wobble-fx stylized-water，MIT）·PARTIAL |
| spec/texture-difference-mechanisms.md | 质感差异化细节机制（PARTIAL，2026-12-26）·PARTIAL |
| spec/working-history-mechanisms.md | Working History 机制（§163，PARTIAL）·PARTIAL |
| spec/x-theory-sweep-mechanisms.md | X 理论扫荡机制(五方向免登录检索吸收)·PARTIAL |
