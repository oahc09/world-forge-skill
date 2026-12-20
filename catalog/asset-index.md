# 资产路由(题材词→资产)


> 返回形状警告（2026-12-17 P3 实证）：资产返回不一致且静默失败——makeParticles 返回 {points} 非 {mesh}，makeGlassVessel/makeGearPair/backdrop 需解包 {mesh}/{group}；S.add(undefined) 不报错。用前查各 .md 返回签名，add 后断言子节点数增加。

路径相对 adapters/threejs/（systems/ 为系统件，detail/ 细节件，forms/ 形体，
helpers/ 函数件，materials/presets/ 材质预设（仅 water/water-curtain 在役，
其余 2026-12-17 退役 archive/），materials/material-router 为 32 类路由核）；
系统件一律带 systems/ 前缀（裸名口径作废）；validation/ 引用均未随包
（知识库侧验证场景），tech-detail 两预览图已移包外 evidence-archive/worldforge-package/。

精确度:@exact=契约精确 @bound=参数有界已验证 @approx=近似需按场景调
计数纪律:断言数不在索引存放(会过期),单测只给 tests/ 指针、运行得数;件数/类数声明由 tools/drift-check.mjs check 10 从文件系统与本索引重导对账,不符 FAIL。未随包单测的计数为历史记录、标注「未随包」豁免。
降格口径(2026-12-17 P1):标「降格」的件不删出包、不进主路由,只在标注的
专用档用;主推件写在同行。登记与理由见 archive/README.md「P1 降格登记」。
单测覆盖口径(2026-12-20):已覆盖=tests/ 以相对路径 import 直引该生成件;
传递导入、同名测试文件、测试文本出现名字均不算直引(同名≠同实现,例
camellia-kernels 不测 forms/camel、water-* 单测不测 presets/water、
shadow 单测不直引 contact-patch,后者 2026-12-20 已另补直引);同名量跨件不同义见
spec/astra-gallery-mechanisms.md §15 第6项。无直引件逐件登记与机械重导
口径见 catalog/test-coverage.md,本索引清单内以「无直引单测」后缀标注;
直引只证有单测入口,不证断言强度/实渲/独立评审。
PARTIAL 措辞口径(2026-12-20):PARTIAL 后带齐三格——单测指针或无直引、
实渲等级(未实渲/子集已实渲须带子集限定/已实渲标定/held-out实渲·示意·
模拟须注包外路径,示意与模拟不得写成实渲)、评审格(未独立评审/已盲评
注残项);真机/听感/GPU 残项另标 UNVERIFIED/BLOCKED。措辞升格不等于
摘 PARTIAL。子集矩阵见 catalog/test-coverage.md §3。

|题材词|资产|
|---|---|
|金属/青铜/铬/铜|materials/material-router(metal 类,F0 色表)+systems/filament-system(f0 查表)+systems/lighting makeEnvIBL(环境主推);棚拍窗条反射才用 helpers/envmap-darkband(降格专用档)|
|水面/池/湖/河/水下|systems/water-system(主推:四场+光学深挖:Fresnel/Beer/焦散太阳投影+色散/泡沫三源/岸线软边+HG体积散射/波峰透光/Snell窗真几何/水下光场);真平面倒影是主体改 helpers/reflector(主推原语,自叠tint/扰动);materials/presets/water 降格开箱双层近似(远景/快速原型)|
|海洋/海面/涌浪/白浪/波峰透光/海平线|systems/ocean-system PARTIAL(FFT谱合成三级联不交带+JONSWAP/TMA/Donelan-Banner双列海况+波数加权choppiness/lean不对称+λmin泡沫历史Monahan覆盖标定+Jerlov扩散衰减透光三因子+径向网格地平线,规格spec/water-rendering.md §19,已实渲标定2026-12-17/未独立盲评;池塘岸线仍systems/water-system,真倒影helpers/reflector)|
|海洋GPU实时/开阔海面帧率|systems/ocean-gpu PARTIAL(WebGL2 fragment ping-pong蝶形IFFT移植ocean-system谱/级联/泡沫/Jerlov,33draw/级联@N=128,泡沫两段自动标定,规格spec/water-rendering.md §19,已实渲标定2026-12-18/未独立盲评;CPU参考与径向地平线仍systems/ocean-system,池塘岸线systems/water-system)|
|近岸冲流/爬滩退水/湿沙痕/沙滑塌侵蚀/挖倒塑形|systems/swash-system PARTIAL(C交错网格浅水面水深干湿+前向后向+松弛带双涌浪驱动+泡沫半拉格朗日输运诊断源+沙湿度凝聚Culmann壁高滑塌+MPM床载Exner+体积精确工具,规格spec/swash-system.md,单测tests/swash-system.test.mjs;深入件systems/swash-detail(前锋重建/detail bank/transit账本/石周冲刷/rills)+systems/swash-foam-sea(泡沫lace气泡光学/缓坡远海场)+systems/swash-audio(8扇区模拟驱动音频);开阔海面仍systems/ocean-system,池塘解析仍systems/water-system)|
|玻璃/穹顶/瓶/杯/棱镜/宝石/冰/透镜/透明|systems/transparent-system(真透射材质16预设+壁厚器皿/液体多层+棱镜解析光谱扇+焦散光池+影棚条光);冰墙/雪/月材质身份+嵌套器皿真透射systems/material-identity(三图同源身份场+嵌套透射纪律+亮度守卫,rerun11盲评ice平/glass输不叠终版,规格spec/transparent-media.md末节);建筑窗building-material-system glassWindow;旧 glass opacity 预设已退役 archive/|
|木/竹/屏风/长椅|materials/material-router(wood/leaf 类)+systems/vegetation-system bambooGeo(竹节几何)|
|石/岩/台阶/雕塑座|materials/material-router(stone 类层理节理)+forms/rock|
|竹林/叶/树冠/植被|systems/vegetation-system(花/灌木/阔叶/针叶/垂柳/睡莲/芦苇形体件+密度梯度散布);叶材质materials/material-router(leaf 类)|
|叶幕成墙/森林林隙/天空窗口/逆光透叶/林下光斑光束|systems/canopy PARTIAL(Forest>Stand>Crown>Branch>Cluster>Leaf六级+空隙四类先行+四指标canopyMetrics+遮挡tau场一场三用光斑/干光/光束+LOD嵌套子集,规格spec/canopy-system.md,单测tests/canopy.test.mjs;单株forms/tree/层塔forms/pine/低模七类systems/vegetation-system)|
|地面单色平/树岩插地/水岸硬切/落叶苔藓碎石散布|systems/environment-field(跨系统环境场:高度/坡度/距水/tau/湿度/散布势单一事实源+channels自定义通道/墙脚·路径·背风势工厂)+systems/ground-contact PARTIAL(B多尺度地表材质·地面heightFn位移·weights/microAmp/maskFn/C板根根盘接触/D水位湿润带+pathBand/E环境驱动散布·kinds势色尺度可注入含花/草丛,dose=0 bypass,规格spec/ground-contact-system.md,单测tests/ground-contact.test.mjs;方向接触影仍systems/contact-patch,剖面地形detail/section-terrain)|
|瀑布/水帘|materials/presets/water-curtain|
|草/草原/草簇/草地尖刺|systems/grass-system(Bezier叶+相机锚定实例网格+风/SSS/根AO);近景簇forms/grass-clump|
|天空/黄昏/夜空|systems/skybox(主推:渐变+日月盘+fbm云+星空银河+预设);helpers/gradient-sky 降格极简档(纯渐变+太阳盘,低预算/背景大半被遮)|
|布光/光色|systems/lighting(三点+accent+EV 标定;three-light 已退役 archive/)|
|镜头/运动/跑酷|helpers/camera-table|
|灯/窗/发光核心|helpers/emissive-ladder|
|反射/环境光|systems/lighting makeEnvIBL(环境主推:5预设+sunDir同源+PMREM);真平面倒影 helpers/reflector;helpers/envmap-darkband 降格棚拍窗条专用档|
|法线/粗糙度/AO贴图/材质发平|systems/pbr-texture(高度场→三图,替bumpMap=彩色map)|
|2D光照/sprite法线/alpha浮雕/金币按钮立体感/面积光半影/RC·HRC|systems/lighting2d(纯JS CPU oracle:高度/alpha剖面法线三核归一化+RNM+EDT/JFA+直接光分账+解析可见率+fluence合并+RC布局/HRC内存估算,规格spec/lighting-2d.md,单测tests/lighting2d.test.mjs,CPU oracle+held-out移动光帧(包外),未独立盲评,GPU传输/真机PARTIAL/BLOCKED)|
|物品材质不匹配/平色块面/不知用什么材质|materials/material-router(32类物品-材质匹配:matchMaterial路由+makeMaterial生成+tileMeters米制标定surfaceMeters反推repeat+visibilityAudit可见性审计)|
|材质染色发暗/按目标色传色压暗/配角太饱和抢hero|materials/material-router(opts.targetColor sRGB目标albedo均值反推乘子+opts.desaturate线性压饱和+saturationAudit hiSat/meanS饱和账;旧opts.color是乘子非目标色)|
|材质发暗/漏光/曝光随手/金属色假|systems/filament-system(f0查表+specAO/horizon+EV标定+白炉)|
|反射为空/接触发飘/锯齿/溢光/画面太锐太干|systems/post-system(cubemap IBL+接触AO+SSAO+DOF+bloom标定+暗角颗粒+FXAA)|
|高光闪烁/低粗糙法线细节跳/远处材质发平|systems/specular-aa(法线方差→粗糙度alpha'=sqrt(alpha²+min(kσ²,cap)),onBeforeCompile串联注入)|
|时域闪烁/边缘爬行/细杆虚线/运动锯齿|systems/taa-system(Halton jitter+深度重投影+方差钳制resolve,HDR域累积替代RenderPass,FXAA/MSAA二选一纪律)|
|氛围粒子/花粉花瓣/萤火雪火星/画面没空气感|systems/particle-system(GPU解析运动六预设+三层视差+软粒子深度淡出)|
|事件特效/爆炸喷泉旋涡闪电碎片烟雾团/粒子碰撞拖尾/特效时序链|systems/particle-fx PARTIAL(解析运动十二族+力场扰动从出生重积分scrub一致+地面/球碰撞+8段ribbon拖尾+PIC-lite气体压力投影+5通道曲线/单父事件链/6旋钮变换+桶排序/距离LOD/足迹扩散+硬预算审计+Unity画面层:ramp多段渐变/随龄曲线/侵蚀sprite/速度拉伸/curl湍流/软粒子/地面反馈,规格spec/particles-and-post.md §1.9-1.10,单测tests/particle-fx.test.mjs;四道配方systems/vfx-recipes;常驻氛围仍systems/particle-system)|
|天气/下雨/下雪/起雾/暴风雨/闪电/昼夜交替/四季/地面湿了/积雪|systems/weather-system PARTIAL(单一状态源:八预设六通道指数过渡+wetness/fabric/leafWater/snowCover历史+太阳几何+雨丝拉伸公告板/雪/接触涟漪喷溅/雾团/闪电五层各1draw+锋面可采样场+云影/高度雾参数,规格spec/weather-system.md,已实渲标定2026-12-17/未独立盲评;天空外观仍systems/skybox,氛围粒子仍systems/particle-system)|
|体积云/积云/层云/穿云/云体自阴影|systems/volumetric-cloud PARTIAL(单层slab raymarch:coverage remap+高度梯度+侵蚀密度场/Beer-Lambert+多重散射八度+双瓣HG+powder/半分辨率时序重投影,CPU-GLSL同公式,已实渲标定2026-12-18/未独立盲评;天气状态与云影仍systems/weather-system,天空外观systems/skybox勿叠双天,slab雾systems/thickness-volume)|
|环境光洗白/草地荧光平色/阴影侧同亮|systems/ambient-system(半球梯度+逐材质env标定+邻近遮蔽烘焙+预算分账+AO进深衰减室内外过渡)|
|阴影侧均匀灰/彩墙不染色/无全局光照|systems/gi-system(SH辐照度探针网格+AABB可见性漏光治理+逐顶点采样+一次反弹填充+自动曝光,HDR线性捕获)|
|背景单调/天空空/无云无星|systems/skybox(主推:渐变+日月盘+fbm云+星空银河;gradient-sky 已降极简档)|
|松/云杉/针叶林|forms/pine(3变体)|
|棕榈/椰子树|forms/palm|
|阔叶树/橡树/柳树/伞冠/秋色树/参数化乔木|forms/tree(recipe四冠形+四级枝序+冠层体素AO+秋色进程+结构LOD,规格spec/vegetation-and-forms.md §37)|
|人物/行人/商队|forms/person(4姿态)|
|骆驼/驼队|forms/camel(stand/kneel)|
|帐篷/营地/野营|forms/tent(A形脊杆:双坡微垂/三角端门洞/风绳地钉/地布/缝线)|
|船/渔船/救生艇/小艇|forms/boat(站位放样船体:平面收分艏窄平艉+舷弧上翘+V形横剖面+甲板舷缘压条,禁椭球加锥头)|
|远景雪峰/山脊/雪山背景/锥体山/等高线纹|forms/distant-ridge(多峰非对称脊线+鞍部+支脉,域扭曲ridged fbm肋沟坡面,雪线按高程×坡度×坡向非锥帽,林/岩/雪分带顶点色+大气透视烘焙,剪影审计peakCount/straightRatio/slopeVariance含锥体负对照,零贴图高度场)|
|岩壁/岩石/巨石/露头/悬崖脚|forms/rock(cliff/boulder/outcrop:多倍频位移+层理分带+坡积裙碎石)|
|石板/卵石/碎屑/盖石/崩落块/匹配断面|forms/stone-piece PARTIAL(节理面交集刻面+age/weathering/transport过程磨圆+source同源坐标/fresh断面+matchingBreak同源seam+沉降/runout/fines覆盖,规格spec/geology-assets.md §15,已实渲标定2026-12-17;2026-12-18盲评新输旧淘汰候选:boulder默认档回修或淘汰只留生命周期账本,见spec/evidence-ledger.md §9;巨石默认优先forms/rock)|
|草丛/路边草/岩脚草|forms/grass-clump(弯叶带簇非锥阵列,几何可实例化;大面积草地仍systems/grass-system)|
|建筑/房屋/街景|forms/building(gable/hip/flat);建筑材质systems/building-material-system(挂板/灰泥/砖/瓦/木构/石基/玻璃窗棂/金属/墙根积尘/叶簇树冠,tile真实尺度标定)|
|齿轮/轴承/连杆/陀飞轮/钟表/精密机械/拉丝金属|systems/mechanical-system(真渐开线啮合相位锁定+轴承保持架运动学+四连杆闭环/传力角+公差配合+各向异性精饰:日内瓦条纹/鱼鳞纹/蓝钢/宝石)|
|主体剪影化/阴影糊飘/布光/金属纯黑/曝光随手|systems/lighting(三点+accent+fitShadow+makeEnvIBL程序化IBL+EV曝光+预算审计;方向接触影主实现 systems/contact-patch,lighting 版 deprecated 转发)|
|阴影硬边/接触影无方向/penumbra|systems/shadow-system(PCSS变半径软影+半径标定)+systems/contact-patch(方向性接触贴片唯一主实现,shadow-system 转发导出)|
|大场景阴影糊/远景无影/影边游泳/近景影台阶|systems/csm-system(CSM级联+texel snapping+稳定包围球拟合+逐级bias标定,半径>60m或texel超2cm启用,与PCSS二选一)|
|窗光高光圆点/灯带形态假/室内反射窗错位|systems/ltc-system(RectAreaLight窗/灯带/柔光箱预设+强度分账换算+探针盒投影,无阴影仅Standard/Physical)|
|墙根檐下均匀灰/AO无方向/彩墙不染色|systems/gtao-system(地平线遮蔽+bent normal+多反弹染色,半分辨率双边上采样,post链ao:'gtao')|
|湿地面无倒影/抛光桌面反射缺席/反射边缘拉伸|systems/ssr-system(深度步进求交+粗糙掩码+mip模糊+IBL回退链,post链ssr:true默认关)|
|近场反弹缺席/红墙旁地面不染色/间接光洗白|systems/ssgi-system(地平线切片反弹+能量重分配+探针分账,半分辨率时域累积,post链ssgi:true默认关)|
|PCB/主板/走线/芯片/机箱/面板刻字/线缆/散热鳍片/科技细节|systems/tech-detail-system(五链:八方向布线审计+封装引脚实例化+刻字对齐网格+线缆弯曲审计+鳍片效率,密度预算densityPlan)|
|细节稀疏/平涂/密度分配|detail/density-budget(投影面积分档+全场硬顶)|
|锦鲤斑纹/鱼鳞/樱瓣/羽纹|detail/pattern-texture(baseColor花纹层)|
|球面贴图极点挤压/接缝|detail/uv-pole(藏面/立方体UV/三平面)|
|刻面感/硬边发软|detail/smooth-normals(角度加权+折痕角)|
|散布均匀/复制感|detail/instance-gradient(焦点密远疏)|
|水底平涂/无焦散|detail/caustics(voronoi亮网+深度衰减)|
|水母伞体pinwheel/伞内空/触须直棍|detail/jellyfish(参数曲面伞+器官shader+Fresnel+ribbon触须,abyss-limit单题沉淀tuned;通用机制已提炼至下面三件,本件保留作组合范例)|
|规则重复/等角等距/对称过强/层级连接关系/删细节|systems/morphology PARTIAL(三级层级+五关系约束+CV非均匀采样+删结构,规格spec/structure-generation.md,花跨题对照validation/morphology-20261218/cross未随包,未独立盲评;薄膜离散化仍systems/organic-surface,分支仍systems/branch-curve)|
|花瓣/布料/翅膀/鳍/薄膜曲面/叶面|systems/organic-surface membrane(宽度剖面+cup/arch/中脉/边缘波纹根不动,预设petal/cloth/wing,起始档membraneStart范围公式)|
|花边/裙摆/海藻/褶皱带/飘带褶边|systems/organic-surface ruffle(annulus环带/strip扭转带,波幅随v增长,segU>=6*foldCount防混叠)|
|呼吸/脉动/摆动/软体周期形变|systems/organic-surface deform(径向胀轴向缩反相+行波+flex权重,周期闭合,CPU与GLSL同公式)|
|叶脉/血管/珊瑚/树枝/分支网络|systems/branch-curve branchNetwork(段表图+Murray半径标度+planar锁平面+tropism弯向,branchAudit残差)|
|毛发束/藤蔓/丝带/触须/海草柔性曲线|systems/branch-curve flexibleCurve(平行移动标架,管curveTubeGeometry/带ribbonStrandsGeometry合并1 drawcall+aPhase摆动)|
|玉石/树脂/冰片/蜡/蜂蜜厚度透射|systems/thickness-volume(厚度场剖面+Beer sigma+亮度守卫guarded报告,预设jade/resin/ice/wax/honey;玻璃器皿仍systems/transparent-system)|
|森林冠层/云雾/舞台光雾/体积介质|systems/thickness-volume volume(密度场fbm+slab层叠billboard合并,单层alpha上限0.22,HG相位参考;离散粒子仍systems/particle-system)|
|旗帜/窗帘/垂坠布料/帆/布料物理|systems/cloth-system PARTIAL(verlet/XPBD约束:钉扎/风/重力确定性步进+几何更新接口,规格spec/coverage-gaps.md §1,已实渲标定2026-12-17(§5)+2026-12-18盲评升级(地板≥3,摘未盲评成分;无自碰撞等PARTIAL边界保留,见spec/evidence-ledger.md §9);静态薄膜仍systems/organic-surface membrane)|
|鱼/鱼群/鳐/海洋生物/群游|forms/fish PARTIAL(剖面放样+叉尾鳍+行波摆动+boids-lite群游,鱼/鳐两型,规格spec/coverage-gaps.md §2,已实渲标定2026-12-17(§5)/未独立盲评;水母detail/jellyfish)|
|沙丘/沙漠脊线/沙尘暴/尘墙|systems/dune-dust PARTIAL(非对称剖面高度场迎风缓背风陡+蜿蜒脊线+尘墙粒子/slab体积近似,规格spec/coverage-gaps.md §3,已实渲标定2026-12-17(§5);2026-12-18盲评不摘:天空中央竖直硬缝缺陷登记待修,见spec/evidence-ledger.md §9)|
|工业厂房/锯齿屋顶/桁架/烟囱/管廊|forms/factory PARTIAL(锯齿屋顶+Pratt桁架杆件表+锥台烟囱+正交管道组装,规格spec/coverage-gaps.md §4,已实渲标定2026-12-17(§5)+2026-12-18盲评升级(地板≥3,摘未盲评成分;磨损场/室内PARTIAL边界保留,见spec/evidence-ledger.md §9);民居forms/building)|
|弹性杆/绳索扭转/发丝弹簧/螺旋静止形/缠绕|systems/der-rod PARTIAL(离散弹性杆DER:中心线+边扭转角/平行移动参考标架/拉伸弯曲扭转三能量+自然曲率扭转/AD精确梯度+XPBD投影松弛,规格spec/codevember-mechanisms.md #4,单测tests/der-rod.test.mjs,未独立盲评;无自接触摩擦,静态曲线systems/branch-curve)|
|膜融合/细胞融合/拓扑手术/颈部扩张|systems/membrane-topology PARTIAL(切帽+边界环角序缝合/边翻转Delaunay修复/Helfrich张力弯曲能/体积投影松弛/meshStats拓扑验收,规格spec/codevember-mechanisms.md #9,单测tests/membrane-topology.test.mjs,未独立盲评;静态薄膜systems/organic-surface)|
|传送门/昼夜门/奇偶时段门/状态变换门|systems/portal-gates PARTIAL(奇偶门parityAt解析计数选时段+状态变换门刚性标架变换phase/throughput+CPU参考光追parity/teleport/bypass,规格spec/codevember-mechanisms.md #15/#29,单测tests/portal-gates.test.mjs,未独立盲评;平面孔径,门框阴影未耦合)|
|主体结构研究/不知用什么表示/专项沉淀|spec/object-analysis.md 1.6段八步(识别→真实结构→身份特征→大/中/小尺度→逐结构选表示→独立原型→参考对照→场景组装)+对象规格模板§2(水母全例)+选型表查本索引|
|主体团块/靠发光粒子Bloom掩盖/简单几何代替组织|spec/object-analysis.md §3简化vs高质量对照表+§4四关(轮廓关单色灰模/结构关中性光/材质关后查/信息保留关灰模形体最终帧仍可见,前三关FAIL回1.6段禁特效补偿,保留关FAIL诊断定位回材质合成层);流程门+systems/diagnostic-views|
|灰模形体最终帧消失/透明吞内层/自发光洗白/辉光柔化/不知在哪层丢的|systems/diagnostic-views(十模式诊断01轮廓02灰模03法线04深度05基础色06仅直接光07仅镜面08仅透射09无辉光10最终+逐层定位localizeInformationLoss+保留判定informationRetentionVerdict,规格spec/diagnostic-views.md)|
|灰模硬折线/曲面质量/采样不足/自相交/法线跳变|systems/surface-quality(auditSurfaceQuality六项:曲率二面角分布/三角质量q/法线连续+接缝跳变/自相交网格粗筛SAT/屏空间边长/剪影转角投影量,阈值tuned起始档范围公式,热力顶点色makeSurfaceQualityHeatmapColors;无相机屏边剪影UNVERIFIED不冒充PASS)|
|鸟翼团块/羽面平|detail/feather-layer(羽片瓦叠布局)|
|建筑扁平/木构缺席|detail/timber-kit(柱梁斜撑椽挂板)|
|diorama地形/浮岛块|detail/section-terrain(草顶+地层剖面)|
|构图漂移/地平线劈半/主体贴边|detail/composition-anchor(三分锚点+占比+边距)|
|非对称失衡/一侧塌空/镜像失效|detail/composition-balance(视觉重量力矩+配重迁移计划)|
|锥形团块/光滑三角锥/火山干草垛|forms/conical-mass(峰顶偏心+肩部台阶+叶瓣+冲沟同源+裙边+表面着色同源)|
|三角套三角/同图锥形件叠加|forms/conical-mass shapeLanguageAudit(declare 形体语言去重)|
|色彩互抢/全场高饱和|detail/color-order(60-30-10+饱和预算+冷暖)|
|饱和回收过暗/hiSat差量级/饱和住暗带|detail/sat-lum(饱和×亮度联动:亮侧路抬max通道反解gain+min crush同轮,satLumVerdict判DARK_SAT/BRIGHT_WASH/COUPLED,rerun11数值COUPLED但盲评glass输/pelican平不叠终版,规格spec/color-and-light.md §12)|
|贴纸感/无纵深|detail/value-gradient(三层步进>=0.12+空气透视)|
|动画飘/接触不落地/循环跳|detail/motion-beat(帧表+五缓动+接缝审计)|
|风格混搭/卡通形写实材|detail/style-unity(风格向量+混搭判)|
|首帧不出/drawcall爆|detail/perf-budget(三档预算+降级阶梯)|
|审计缩分母/门摆设|detail/audit-gate(分母冻结+负对照+地板维)|
|路由靠感觉/形式词错|detail/routing-precision(打分+置信+歧义)|
|单候选赌运气|detail/candidate-screen(量表+地板门+Pareto)+spec/search-protocol.md(四组搜索轴/结构硬缺陷须H/选优门防漂移)|
|参考图凭印象配色|detail/reference-sampling(像素采样→declare靶)|
|玩偶感/团块形体/比例错|detail/proportion(头身比+部件比+轮廓收分)|
|法线无感/塑料面/texel不一|detail/surface-relief(起伏分档+频率三带+密度统一)|
|物件发飘/穿插/墙根飘|detail/contact-realism(间隙+接触影+支撑+积尘带)|
|水面平涂蓝/泡沫牛奶|detail/water-body(菲涅尔+Beer深度+色散波谱)|
|植被复制锥/同绿/果冻风|detail/vegetation-audit(簇密度+色差+投影LOD+风去相关)|
|建筑贴纸/碉堡/复制街|detail/building-parts(构件十件+窗墙比+变体轴)|
|人物站桩锥袍/视线丢|detail/person-pose(关节限位+对立式+重心+视线)|
|动物滑步/蹦跳|detail/animal-gait(相位表+滑步判+躯干起伏)|
|皮肤塑料/耳不透光/无血色/毛发钢丝刷/羽毛贴纸不变色/鳞片瓷砖|systems/tissue-system(SSS界线带+背光透射/黑色素×血红蛋白双参数分区/毛流场双层成簇双高光带/羽序羽扇+iridescence结构色/叠瓦鳞片阵+铰链皮)|
|UI喧宾夺主/文字糊|detail/ui-restraint(面积15%+层级+WCAG对比)|
|交付拼凑PASS/只报涨|detail/final-audit(分母冻结+地板维+回归)|
|有机形体团块/部件交界生硬/躯干-腿-颈融合|forms/sdf-form(SDF基元+smooth-min融合提取:交界梯度跳变0.067vs硬并集0.841rad/鞍部占比35%vs15.5%/薄特征r≥1.8h/QEM LOD Hausdorff P95 0.0007,规格spec/geometry-theory.md §12);曲率磨损驱动detail/geometry-kernels(GAMES102几何核:B样条/余切拉普拉斯/曲率/Taubin/SDF+smooth-min梯度跳变39倍/等值面/QEM位置版/平行移动loft)|
|UV展开扭曲/散布团簇空洞/变形塌陷拉伸/稀疏线性系统|detail/sparse-solver(CSR+CG/PCG Jacobi/IC0/SSOR+余切刚度组装;Tutte参数化σ中位1.017/CVT Lloyd能量-50.8%/ARAP-lite边长偏差中位0.43%)|
|减面毁纹理/纹理足迹闪烁/压缩预算/提交排序/RT生命周期|detail/pipeline-kernels(GAMES106流水线核:保属性QEM UV偏差0.0071vs1.31/mip+aniso/BC1 33.6dB/排序切换-68%/frame graph alias)|
|材质塑料/高粗糙发暗/掠射不亮/远处闪烁发平/白炉验收|detail/render-kernels(GAMES101+202渲染核:GGX D-G-F/多重散射补偿白炉0.307→1.0006/split-sum LUT/PCSS数学/SH/TAA resolve/specular AA)|
|draw凑不下/剔除误杀/LOD popping/滑步/帧率相关轨迹|detail/engine-kernels(GAMES104引擎核:BVH SAH少19%/LOD屏幕误差/脏传播/姿态混合/固定步长逐位一致/空间哈希/LRU记账)|
|载具/赛车/漂移/跳跃缓冲/角色控制/轨道制/平衡|systems/locomotion-system PARTIAL(跳跃缓冲+土狼时间+松键截断/坡沿起跳+着陆判分/倒立摆/自行车模型饱和轮胎力+手刹漂移辅助/多圆盘车体推出+偏航/弧长路面空间赛车/载具模式表/钢丝垂度/半惯性游泳/行星空中方程/飞盘进动,规格spec/astra-gallery-mechanisms.md §2,单测tests/locomotion-system.test.mjs,未实渲验证未独立评审;步态执行detail/leg-locomotion PARTIAL(单测tests/leg-locomotion.test.mjs,步态姿态子集已实渲一题、行走时序未验,未独立评审))|
|寻路/流场/刷怪/波次/AI听觉/车队流/间隙场|systems/nav-system PARTIAL(掩码距离场/Dijkstra流场+八邻方向场/视线抄近路/车道流+领路角色/确定性刷怪表/波次人数缩放/噪声感知+遮挡截止/纯追踪+曲率限速/视野外回收,规格同上 §3,单测tests/nav-system.test.mjs,未实渲验证未独立评审;四足相位表仍detail/animal-gait)|
|环境音/脚步/引擎音/合成混响/双耳/音景预设/记谱|systems/audio-scape PARTIAL(噪声+RBJ biquad环境床/失谐垫底+分音钟声/共振峰嗓音/换挡引擎音/按材质脚步/街谷图像源混响IR/ITD+头影双耳/遮挡模型/通道×预设混音表/ASCII记谱调度,规格同上 §4,单测tests/audio-scape.test.mjs,未实渲(仅信号统计)未独立评审、听感UNVERIFIED;近岸冲流专用仍systems/swash-audio)|
|掉帧/自适应分辨率/低配机/空闲停渲|systems/quality-governor PARTIAL(像素预算scale≤√(budget/WH)/窗口统计非对称调速+驻留/低配判定与worker数/省流不预载/空闲跳帧,规格同上 §5,单测tests/quality-governor.test.mjs,未实渲未独立评审,阈值起始带无真机数据;静态预算档仍detail/perf-budget)|
|跟随镜头/相机穿地/被山挡/UI挡主体/竖屏视野|systems/camera-feel PARTIAL(姿态三通道弹簧跟随/路样条速度前瞻/高度场二分防穿地/地形前馈取景+防抖/宽高比FOV/负空间取景/OBB净空/导演窗口,规格同上 §6,单测tests/camera-feel.test.mjs,取景子集(chaseStep+aspectFov)已实渲、运动手感未验,未独立评审;机位表仍helpers/camera-table,漂移手持仍systems/motion-system)|
|卡通/赛璐珞/描边/色阶化/插画化/月光阴影|systems/stylize-system PARTIAL(Oklab往返/明度色度非对称量化+bayer抖动/高度色带/toon阶梯+key-fill双光带/阴影色偏保亮度/深度边缘掩膜/笔触调制/菲涅尔边光/先描边后量化链,规格同上 §7,单测tests/stylize-system.test.mjs,已实渲标定(软件渲染held-out,非真GPU),未独立评审;风格语言一致仍detail/style-unity)|
|世界包外壳/加载失败/降级/回放/房间码/深链|detail/delivery-kernels PARTIAL(分块清单+探测→下载→校验→启动状态机/失败阶梯/无歧义房间码/URL状态往返/路距量化回放+哈希/降级链/平台fact表校验/阶段文案,规格同上 §8,单测tests/delivery-kernels.test.mjs,未实渲未独立评审;契约本体spec/camera-and-interaction.md §7)+detail/replay-harness PARTIAL(输入事件表录制→固定步回放任意step→状态哈希序列→两次一致判定+首分歧步定位,时序机制验证手段,规格同上 §15 第5项,单测tests/replay-harness.test.mjs;只证给定输入表下step确定性,真机帧时/听感/GPU仍UNVERIFIED)|
|无WebGL/软件渲染/CPU参考图|detail/software-raster PARTIAL(透视校正三角光栅+z-buffer+近平面裁剪+纹理采样+深度排序广告牌+雾,降级链末档兼Node确定性参考图oracle,正面=屏幕顺时针与three.js相反移植须翻绕序,规格同上 §8,单测tests/software-raster.test.mjs,已作渲染器实渲标定(软件渲染held-out),未独立评审,未与GPU交叉验证)|
|玩法数值/Boss爆发/合作充能/时机条/光影解谜|detail/gameplay-kernels PARTIAL(反爆发软装甲/双环充能/弹跳时机条+误差评级/时间结构稀有度门/AoE紧迫度/太阳方向→阴影多边形→可走区/输入位掩码,规格同上 §9,单测tests/gameplay-kernels.test.mjs,未实渲未独立评审;战斗动作契约仍spec/game-systems.md)|

## 资产清单
- materials/presets/water @bound（P1 降格:开箱双层近似,主推 systems/water-system/helpers/reflector）来源cand/material-hero+venice-A 水4.0/venice-A总3.60；无直引单测（标注见 catalog/test-coverage.md）
- materials/presets/water-curtain @approx 来源mat2/iceland-aurora 材质3.0(绑定项)；无直引单测（标注见 catalog/test-coverage.md）
- helpers/envmap-darkband @bound（P1 降格:棚拍窗条专用档,主推 systems/lighting makeEnvIBL）来源cand/material-hero 材质4.0关键件；无直引单测（标注见 catalog/test-coverage.md）
- helpers/reflector @exact（P1 真平面倒影主推原语;一般水面主推 systems/water-system）来源cand/material-hero 水4.0；无直引单测（标注见 catalog/test-coverage.md）
- helpers/gradient-sky @bound（P1 降格:极简档,主推 systems/skybox）来源cand/material-hero+fix5/starry-night starry-night总3.60全批最高；无直引单测（标注见 catalog/test-coverage.md）
- helpers/camera-table @bound 来源cand/parkour-cam 运动4.5单维最高/总3.60；无直引单测（标注见 catalog/test-coverage.md）
- helpers/emissive-ladder @bound 来源cand/material-hero+versus/halo-skill halo-skill3.60；无直引单测（标注见 catalog/test-coverage.md）
- systems/pbr-texture @bound 来源fresh3 v3(绿洲/灯塔) 程序化法线/粗糙度/AO,独立评审待定
- systems/filament-system @bound 来源Filament theory/practice+fresh3 v4(绿洲/雪山) IBL接入+f0查表+EV标定,白炉ratio=1.000,独立评审待定；单测tests/pure-kernels-coverage.test.mjs
- systems/post-system @bound 来源Filament gap可补项+fresh3 v5+梦核v7 cubemap IBL+接触AO+SSAO+DOF+bloom标定+暗角颗粒+FXAA,独立评审待定
- systems/particle-system @approx 来源versus3梦核v7 GPU解析粒子六预设+分层+软粒子,单测tests/particle-post.test.mjs(与post共用),独立评审待定
- systems/particle-fx @approx PARTIAL 来源2026-12-18 HarukiExplorer/tsubunova(MIT)原理吸收原创重写+Unity VFX官方文档机制学习(spec/particles-and-post.md §1.9-1.10) 解析路径十二族/力场扰动重积分/PIC-lite气体/事件链时序/拖尾/桶排序/距离LOD/足迹扩散/预算审计+ramp渐变/随龄曲线/侵蚀sprite/速度拉伸/curl/软粒子/地面反馈,单测tests/particle-fx.test.mjs,实渲check/bypass/held-out+四道练习盲评(证据图未随包),网格碰撞/flipbook导出/逐粒子事件生子PARTIAL,真GPU帧时间UNVERIFIED
- systems/vfx-recipes @approx PARTIAL 来源2026-12-18 Unity VFX练习沉淀(spec/particles-and-post.md §1.10) 爆炸/传送门/闪电/治愈四道分层节拍配方+旋涡盘/光柱成形体+点光节拍,单测tests/particle-fx.test.mjs配方段,盲评地板维见evidence-ledger,真GPU帧时间UNVERIFIED
- systems/gi-system @approx 来源2026-12-16 HDR/GI核查补齐 SH L2探针网格(cubemap HDR捕获投影+逐顶点混合注入indirectDiffuse)+AABB可见性漏光治理(穿墙清零/墙内剔除/同侧回退)+一次反弹填充+自动曝光(几何均值锚中灰钳±2档),单测tests/gi-hdr.test.mjs,红墙染色+隔墙漏光场景验证(盲评guarded4.38>naive3.25>无GI2.38,漏光ΔR/B .114→.005)见validation/gi-redwall-leak
- systems/ambient-system @approx 来源versus3/dreamcore-horror-skill2 半球梯度+env逐材质标定+邻近bbox遮蔽烘焙,单测tests/ambient.test.mjs,独立评审待定
- systems/skybox @bound（P1 天空主推）来源fresh3 v8(绿洲/雪山) 程序化天空盒云/银河/星,独立评审待定；无直引单测（标注见 catalog/test-coverage.md）
- systems/lighting @bound 来源fresh3 v8 三点布光+accent+阴影紧框标定+接触影;2026-12-16升级程序化IBL(makeEnvIBL,P1 环境主推)/EV曝光/方向接触影(P1 合并至 systems/contact-patch,本件 deprecated 转发)/预算审计/pondDawn+underwater预设,单测tests/water-lighting.test.mjs(与water共用),独立评审待定
- systems/transparent-system @approx 来源2026-12-16透明介质深挖 真透射(IOR/F0/σa吸收/Abbe色散)+壁厚器皿四型/液体多层+棱镜解析光谱扇(8波长)+焦散C1+条光环境,单测tests/transparent.test.mjs,双场景截图亲眼核图三轮,独立评审待定
- systems/water-system @approx（P1 一般水面主推;真倒影 helpers/reflector）来源2026-12-16水体+光照提升 四场生成件(Fresnel F0/Beer路径/焦散clamp/泡沫三源/岸线软边/水下体积雾+Snell窗),单测tests/water-lighting.test.mjs,独立评审bell3.5->3.7/abyss3.6->3.4(水体光照判定均更好,材质+1.0/+0.5,光色-0.5暗度代价);2026-12-16光学深挖(spec §18):焦散太阳投影位移/拉长+RGB色散+Beer逐通道+能量守恒暗区,体积σt逐通道+HG前向相位+波峰透光,Snell窗真临界角48.61°(makeUnderwaterSurface逐通道refract+TIR镜面),Cauchy色散(倍率默认6声明),水下光场逐通道辐照度;单测tests/water-optics.test.mjs,验证截图validation/water-optics/(未随包)(pond/under+bypass对照),独立评审待定
- systems/ocean-system @approx PARTIAL 来源2026-12-17 Poseidon(MIT)原理吸收原创重写(spec/water-rendering.md §19) FFT谱三级联/双列海况/choppiness四次滚降+lean/λmin泡沫历史+Monahan标定/Jerlov扩散μ透光/精确Fresnel双向/GGX膝部/空中透视沉海/径向网格,单测tests/ocean-system.test.mjs,实渲validation/poseidon-20261217(未随包)六面板+数值check,未独立盲评(盲包已备),CPU参考实现非GPU实时
- systems/grass-system @approx 来源versus3梦核v5 Bezier叶+锚定网格+风多层+SSS/根AO,单测tests/grass.test.mjs,独立评审待定
- systems/vegetation-system @approx 来源versus3梦核v6 七类形体件+实例化+密度梯度散布,单测143/143(未随包),独立评审待定；无直引单测（标注见 catalog/test-coverage.md）
- systems/canopy @approx PARTIAL 来源2026-12-18红杉叶幕墙诊断(validation/canopy-20261218/diag-system未随包) 六级层级+空隙一等实体+四指标+遮挡共享,单测tests/canopy.test.mjs,实渲对照未独立盲评
- systems/environment-field @approx PARTIAL 来源2026-12-18 Ground6地面实验 跨系统共享环境场(输入高度/距水/tau,派生湿度/湿润/三散布势+channels自定义通道/墙脚·路径·背风势工厂,网格烘焙+审计),单测tests/ground-contact.test.mjs,规格spec/ground-contact-system.md
- systems/ground-contact @approx PARTIAL 来源2026-12-18 Ground6 B多尺度地表(地面heightFn位移/weights/microAmp/maskFn)/C板根根盘接触(复用contact-patch 合并贴片 1 draw)/D水位湿带+pathBand/E环境散布(kinds势/色/尺度可注入,花/草丛内置),dose=0 bypass负对照,单测tests/ground-contact.test.mjs,定数见spec/ground-contact-system.md §6
- systems/building-material-system @approx 来源versus3梦核v8 九类建筑材质+窗/积尘带/树冠簇/屋顶构件,单测818/818(未随包),独立评审3.10(材质2.0地板,v7为3.60未涨); v9帧尺度轮(房宽29->38.5%/弯路栅栏/草花降密/树冠深绿)独立评审3.60(构图4.0/光影3.5/材质3.0/色彩3.5/UI4.0,材质仍地板但2.0->3.0;跨评审约0.5方差)
- systems/mechanical-system @bound 来源2026-12-16精密机械深挖 渐开线齿轮副(εα=1.611)/6205轴承(保持架比0.398)/曲柄摇杆(μmin47.3°)/陀飞轮,单测tests/mechanical.test.mjs,截图validation/mechanical-check(未随包)亲眼核图两轮,独立评审待定
- systems/shadow-system @bound 来源versus3冰教堂过曝退步 PCSS软影+penumbra标定(方向性接触贴片 P1 抽 systems/contact-patch,本件转发导出),单测tests/shadow.test.mjs,独立评审待定
- systems/contact-patch @bound（P1 方向接触影唯一主实现:原 shadow-system makeContactPatch 与 lighting contactShadowDirectional 合并,后者 deprecated 转发）bbox投影扫掠+penumbra扩散+头浓尾淡alpha+拉长封顶capped;2026-12-19 合并贴片 mergedContactPatchGeometry/makeMergedContactPatches(N 贴片 1 draw,addContactPatches 默认合并、merged:false 逐件,ground-contact/lighting 调用方已切换),单测tests/final-audit-motion-contact.test.mjs 直引本体+tests/shadow.test.mjs 转发路径
- forms/pine @approx 来源fresh3雪山短板 预览validation/forms-preview(未随包)；无直引单测（标注见 catalog/test-coverage.md）
- forms/palm @approx 来源fresh3绿洲短板 同上；无直引单测（标注见 catalog/test-coverage.md）
- forms/tree @approx 来源2026-12-17 ProcThreeTree v2.9.0(MIT)原理吸收原创实现 recipe阔叶树四冠形/四级枝序/体素AO/秋色/嵌套子集结构LOD,单测tests/tree.test.mjs,实渲validation/proctree-20261217(未随包);2026-12-18盲评升级摘未盲评PARTIAL(新树全维胜旧团块冠,地板为材质,见spec/evidence-ledger.md §9;单场景单机位,跨题仍待复核)
- forms/person @approx 来源fresh3绿洲短板 同上；无直引单测（标注见 catalog/test-coverage.md）
- forms/camel @approx 来源fresh3绿洲短板 同上；无直引单测（标注见 catalog/test-coverage.md）
- forms/building @approx 来源fresh3灯塔短板 同上
- forms/tent @approx 来源2026-12-17形体生成件补齐 A形帐篷双坡微垂/门洞活帘/脊杆风绳/地布缝线,纯函数核单测tests/forms.test.mjs,独立评审待定
- forms/rock @approx 来源2026-12-17形体生成件补齐 岩壁/巨石/露头多倍频位移+层理分带顶点色+坡积裙碎石,seed确定性,单测tests/forms.test.mjs,独立评审待定
- forms/stone-piece @approx PARTIAL 来源2026-12-17 GeoloJS(MIT)原理吸收(只读文本未运行其代码,原创实现) 节理面交集+过程参数磨圆+source/fresh同源账本+匹配破裂seam+沉降/runout/fines,单测tests/stone-piece.test.mjs,规格spec/geology-assets.md §15;2026-12-18盲评不摘且为淘汰候选(boulder默认档回修或淘汰,见spec/evidence-ledger.md §9)
- forms/grass-clump @approx 来源2026-12-17形体生成件补齐 弯叶带草丛(V折截面/根暗尖亮)+实例化散布,单测tests/forms.test.mjs,独立评审待定
- forms/boat @approx 来源2026-12-17 cape-lighthouse评审2.80(椭球加锥头读潜艇火箭) 站位放样/平艉封板/甲板/舷缘管,单测tests/boat.test.mjs,独立评审待新题复现
- forms/distant-ridge @approx 来源2026-12-17远景形体生成件(lake-tent雪峰锥体/等高线纹/直边剪影实证) 多峰非对称+鞍部+支脉/域扭曲ridged fbm/雪线三因子/分带顶点色/大气透视烘焙,审计seed1-42:6峰/straightRatio0.03-0.11(锥0.87)/slopeVariance为锥4.5-6.7倍/雪5-8%,单测tests/distant-ridge.test.mjs,独立评审待定
- forms/kit 形体共享核（种子RNG/放样/合并/噪声位移，forms 八件与 detail 三件依赖，无独立标签）

- detail/density-budget @bound 来源polish30 R1 versus2材质差 投影面积细节预算；无直引单测（标注见 catalog/test-coverage.md）
- detail/pattern-texture @bound 来源polish30 R2 versus2/koi鱼体苍白；无直引单测（标注见 catalog/test-coverage.md）
- detail/uv-pole @bound 来源polish30 R3；无直引单测（标注见 catalog/test-coverage.md）
- detail/smooth-normals @bound 来源polish30 R4；无直引单测（标注见 catalog/test-coverage.md）
- detail/instance-gradient @bound 来源polish30 R5；无直引单测（标注见 catalog/test-coverage.md）
- detail/caustics @approx 来源polish30 R6；无直引单测（标注见 catalog/test-coverage.md）
- detail/feather-layer @approx 来源polish30 R7 versus2/pelican；无直引单测（标注见 catalog/test-coverage.md）
- detail/timber-kit @bound 来源polish30 R8 versus2/harukaze；无直引单测（标注见 catalog/test-coverage.md）
- detail/section-terrain @bound 来源polish30 R9 versus2/harukaze；无直引单测（标注见 catalog/test-coverage.md）

- detail/composition-anchor @bound 来源polish30 R11；无直引单测（标注见 catalog/test-coverage.md）
- detail/composition-balance @approx 来源2026-12-17非对称构图平衡迁移 视觉重量力矩审计+asymmetryPlan镜像迁移+pixelBalance复算,单测tests/composition-conical.test.mjs,独立评审待新题复测
- forms/conical-mass @approx 来源2026-12-17锥形团块形体+表面着色同源+形体语言去重(volcano-camp 量化破锥感知仍锥实证) 破锥五件/conicalSurface 单源场(分带/沟暗/棱脊/碎石/雪舌)/shapeLanguageAudit 三角套三角拦截,单测tests/composition-conical.test.mjs
- detail/color-order @bound 来源polish30 R12；单测tests/pure-kernels-coverage.test.mjs
- detail/value-gradient @bound 来源polish30 R13；单测tests/pure-kernels-coverage.test.mjs
- detail/motion-beat @bound 来源polish30 R14,单测tests/final-audit-motion-contact.test.mjs（空输入真空判定残项见 catalog/test-coverage.md §2）
- detail/style-unity @bound 来源polish30 R15；无直引单测（标注见 catalog/test-coverage.md）
- detail/perf-budget @bound 来源polish30 R16 帧时估算@approx；无直引单测（传递导入无直测，标注见 catalog/test-coverage.md）
- detail/audit-gate @bound 来源polish30 R17；单测tests/pure-kernels-coverage.test.mjs
- detail/routing-precision @bound 来源polish30 R18；无直引单测（标注见 catalog/test-coverage.md）
- detail/candidate-screen @bound 来源polish30 R19；单测tests/pure-kernels-coverage.test.mjs
- detail/reference-sampling @bound 来源polish30 R20；无直引单测（标注见 catalog/test-coverage.md）
- detail/proportion @bound 来源polish30 R21；无直引单测（标注见 catalog/test-coverage.md）
- detail/surface-relief @bound 来源polish30 R22；无直引单测（标注见 catalog/test-coverage.md）
- detail/contact-realism @bound 来源polish30 R23；无直引单测（标注见 catalog/test-coverage.md）
- detail/water-body @bound 来源polish30 R24；无直引单测（标注见 catalog/test-coverage.md）
- detail/vegetation-audit @bound（2026-12-17 自 detail/vegetation 改名） 来源polish30 R25；无直引单测（标注见 catalog/test-coverage.md）
- detail/building-parts @bound 来源polish30 R26；无直引单测（标注见 catalog/test-coverage.md）
- detail/person-pose @bound 来源polish30 R27；无直引单测（标注见 catalog/test-coverage.md）
- detail/animal-gait @bound 来源polish30 R28
- detail/ui-restraint @bound 来源polish30 R29；无直引单测（标注见 catalog/test-coverage.md）
- detail/final-audit @bound 来源polish30 R30,单测tests/final-audit-motion-contact.test.mjs（2026-12-20 探针修未知状态/维集不一致静默判过）
- materials/material-router @approx 32类物品-材质匹配核:matchMaterial 路由(长词优先)+makeMaterial 生成+tileMeters 米制标定+visibilityAudit 可见性审计+targetColor 反推乘子/desaturate 压饱和/saturationAudit/heroColorClearance(旧 color 乘子语义不变),单测tests/material-router.test.mjs,versus3冰教堂/梦核v3 pixel PASS
- materials/nature @approx 自然10类(天空/草/冰/雪/水/叶/沙/泥/石/木)height/tint 程序化场,同源派生 baseColor/normal/roughness/AO；无直引单测（传递导入无直测，标注见 catalog/test-coverage.md）
- materials/built @approx 建筑12类(墙/砖/瓦/混凝土/沥青/大理石/金属/锈/玻璃/塑料/橡胶/陶瓷)同上,含 tile 瓷砖 variant 与 metal 八种 F0 色表；无直引单测（传递导入无直测，标注见 catalog/test-coverage.md）
- materials/organic @approx 有机10类(织物/皮肤/毛发/兽毛/皮革/纸/羽毛/骨/贝壳/蜡玉)同上,含 fabric tent 面板缝 variant 与饱和保护；无直引单测（传递导入无直测，标注见 catalog/test-coverage.md）
- systems/tech-detail-system @approx 来源2026-12-16高密度科技细节深挖 PCB布线117网/10.4m角度全0-45-90/keepout零穿越/连通0.991/Micro覆盖0.255,单测tests/tech-detail.test.mjs,预览图在包外证据归档 astra-theory-kb/evidence-archive/worldforge-package/（tech-detail-preview.png、tech-detail-pcb-closeup.png，2026-12-17 移出包，包内 0 图）,独立评审待定
- systems/tissue-system @approx 来源2026-12-16生物组织深挖(spec/biological-assets.md §13) SSS透光/皮肤血色双参数/毛流场双层毛/羽毛结构色/鳞片叠瓦生成件,单测tests/tissue.test.mjs,验证场景四联截图亲眼核图,独立评审待定

- detail/geometry-kernels @bound 来源GAMES102深学(PPT29文件约1750页/作业hw1-10对照/Utopia DX12原理不可跑) B样条单位分解<1e-10/球曲率K0.2506对真值0.25/Taubin体积+0.93%vs拉普拉斯-15.7%/smooth-min梯度跳变39倍/等值面O(h²)/QEM位置版,单测tests/geometry-kernels.test.mjs;未通项中参数化/CVT/ARAP已由detail/sparse-solver解锁
- forms/sdf-form @bound 来源2026-12-17理论-实践循环R3(spec/geometry-theory.md §10杠杆②) 基元DSL(球/胶囊/锥台/圆角盒/椭球/圆环+per-prim k/sub)+边缓存MT水密提取+场梯度法向+场曲率审计(MT网格曲率球面鞍部33%噪声禁用)+QEM渐进LOD;四足配方24基元交界梯度跳变0.067vs硬0.841rad、鞍部35%vs15.5%、res112 77.5K面QEM25%压回19K、薄特征r≥1.8h、k可用带主体半径14-28%,单测tests/sdf-form.test.mjs,实渲包外研究目录 astra-theory-kb/validation/worldforge-systems/loop-r3-*拼装对照;规格§12
- detail/sparse-solver @bound 来源2026-12-17理论-实践循环R2(GAMES102§10杠杆①落地) CSR+CG/PCG(Poisson32 CG112/Jacobi112零增益/SSOR76/IC0 40;对角缩放病态CG2900/Jacobi114/IC0 41)+Tutte参数化(半球σ中位1.017对uniform1.625,flips0)+CVT Lloyd精确胞腔(能量-50.8%单调,面积CV0.077)+ARAP-lite(刚性误差1.4e-11,弯曲边长偏差中位0.43%对拉普拉斯编辑2.68%),单测tests/sparse-solver.test.mjs;规格spec/geometry-theory.md §11
- detail/pipeline-kernels @bound 来源GAMES106深学(PPT13/13·596页/HW0-5对照/homework0 lavapipe真跑出图覆盖率50.0%) 保属性QEM UV偏差0.0071vs仅位置1.31/mip能量守恒1e-6/BC1平滑33.6dB/排序切换-68%/frame graph alias208→168MB,单测tests/pipeline-kernels.test.mjs
- detail/color-kernels @bound 色彩管理纯函数核(原色矩阵互转sRGB/P3/Rec2020/ACEScg、sRGB/PQ/HLG编解码、色域判定、ΔE2000 Sharma锚定,往返误差<1e-4,单测tests/color-kernels.test.mjs;规格spec/color-management.md)
- detail/render-kernels @bound 来源GAMES101+202深学(PPT101 22/22·1197页/202 14/14·638页/作业15/15/C++最小工程逐像素一致/202 hw0 SwiftShader出图) 白炉单散射0.307→补偿1.0006/split-sum差~1e-5/SH重建~3e-6/PCF顺序0.5vs1/TAA方差0.25→0.00069/specular AA积分1.0001,单测tests/render-kernels.test.mjs;LTC/GTAO/TAA本体生成件未做
- detail/engine-kernels @bound 来源GAMES104深学(PPT22/22下载01-11/13提取/Piccolo源码对照用户决定不编译) BVH与暴力逐项一致SAH少19%(均匀分布不恒胜)/LOD9.353px解析/脏传播计数精确/固定步长三帧率逐位一致/空间哈希17.8vs2000,单测tests/engine-kernels.test.mjs;C/D板块未通见spec/engine-architecture.md
- systems/specular-aa @approx 来源2026-12-17 GAMES202深学落地 法线方差→粗糙度(Toksvig/LEAN式,与render-kernels公式逐值一致/D积分1.0001不造能),onBeforeCompile串联注入+bypass,单测tests/specular-aa.test.mjs,实渲微移闪烁25.2%→14.5%,独立评审待定
- systems/lod-system @approx 来源2026-12-17 P0性能分档 屏占比/距离LOD+迟滞+场景分档apply,单测tests/lod-system.test.mjs,运行时LOD只救实例型场景(古镇合并型切不动draw)
- systems/scene-merge @approx 来源2026-12-17古镇draw进档 场景级静态合并(材质签名分桶+bake顶点色跨栋合并,emissive/贴图/透明/实例语义分桶或跳过审计,restore可逆),单测tests/scene-merge.test.mjs,古镇low draw217→36进mobile-low档(measured,SwiftShader);2026-12-18盲评升级摘未盲评成分(合并前后不可辨,见spec/evidence-ledger.md §9)
- systems/exact-loop @approx 来源2026-12-17 Codevember30日提炼 螺旋/自相似/年龄生命周期/烘焙容差打包/onset场/焦散解析,单测tests/exact-loop.test.mjs,规格spec/codevember-mechanisms.md
- systems/motion-system @approx 来源2026-12-17 P2动态 循环相位/弹簧/风场联动/视差/镜头路径/涟漪/帧序列指标,单测tests/motion-system.test.mjs,接缝比1.419对负对照4.250
- systems/taa-system @approx 来源2026-12-17 GAMES202深学落地 Halton(2,3)jitter+深度重投影(历史alpha存深度拒绝/motion接口预留)+方差钳制resolve,HDR域累积替代RenderPass/FXAA关/MSAA二选一,单测tests/taa-system.test.mjs,实渲微移闪烁→8.6%/平移方差低于SSAA地板/静止PSNR26.5dB,独立评审待定
- systems/csm-system @approx 来源2026-12-17 GAMES202深学落地 CSM三级联practical分割λ0.8+稳定包围球拟合+texel snapping+逐级bias标定,单测tests/csm-system.test.mjs,实渲100m街景近级texel1.02cm(单图5.86cm)/远景影2.33%vs紧框0%/平移抖动max0.36px/fade差分0%,与PCSS二选一(理由见csm-system.md),独立评审待定
- systems/ltc-system @approx 来源2026-12-17 GAMES202深学落地 RectAreaLight包装(强制LUT init/预设/通量与等效点光分账)+探针盒投影(整段替换envmap chunk,自带varying)+余弦瓣边积分CPU真值(vs MC差<0.005),单测tests/ltc-system.test.mjs,实渲高光拉长比1.88vs点光1.05/盒投影质心移2.7px,独立评审待定
- systems/gtao-system @approx 来源2026-12-17 GAMES202深学落地 地平线角遮蔽(解析0.5sin²h)+bent normal+多反弹染色,半分辨率+双边上采样,post链ao:'gtao'替代SSAO(旧保留bypass),单测tests/gtao-system.test.mjs,实渲墙角vis0.57vs中心1.0/探针同开meanLum-3.7%/地板墙根vis0.94偏弱如实,独立评审待定
- systems/ssr-system @approx 来源2026-12-17 GAMES202深学落地 深度步进求交(厚度窗随步长自适应+jitter打散条带)+粗糙度预通道掩码+mip模糊+IBL回退链(关回退拉伸实证),post链ssr默认关,单测tests/ssr-system.test.mjs,实渲倒影饱和占比0→13.5%/视差质心同号/高粗糙差分0,独立评审待定
- systems/ssgi-system @approx 来源2026-12-17 GAMES202深学落地 地平线切片近场反弹(遮蔽方向即反弹方向)+能量重分配合成(均匀场不变)+探针分账probeStrengthScale,半分辨率时域累积+双边上采样,post链ssgi默认关,单测tests/ssgi-system.test.mjs,实渲红墙白片R/B0.974→1.001/meanLum+0.9%,独立评审待定
- systems/material-identity @approx 来源2026-12-17 rerun11方向①材质身份生成件 纯函数像素场三图同源(冰墙分带+块心光池/裂纹emissive局部化、雪glint、月海+terminator)+玻璃真透射(transmission+thickness随半径+attenuation体积吸收+Abbe色散三通道采样+亮度守卫T≥0.55)+嵌套透射纪律(alpha透射率导出+关深度写+FrontSide),单测tests/material-identity.test.mjs;配对盲评ice 3.7→3.7平/glass 3.6→3.4输,两变体不叠终版,规格spec/transparent-media.md末节
- detail/jellyfish @approx 水母组合范例(参数曲面伞+器官shader+Fresnel+ribbon触须,abyss单题tuned;通用机制已提炼organic-surface/branch-curve/thickness-volume,本件保留作范例不强化)；无直引单测（标注见 catalog/test-coverage.md）
- detail/sat-lum @bound 来源2026-12-17 rerun11方向③饱和×亮度联动标定 hiSat两条路通道比k=0.081/均匀增益反解g=(1-k)/(mx-k·mn)/satLumBoost gain+crush同轮/satLumVerdict三判定/三场景起始档(HDR域gain1.3-1.5穿ACES),单测tests/sat-lum.test.mjs;两题数值COUPLED(glass hiSat.024→.108且meanL反超、pelican hiSat 3.1×)但配对盲评glass 3.6→3.4输/pelican 4.3→4.3平,不叠终版,规格spec/color-and-light.md §12
- systems/organic-surface @approx 来源2026-12-17水母专项通用化提炼(spec/object-analysis.md范例) 薄膜曲面membrane(花瓣/布料/翅膀)+扭转褶皱ruffle(花边/裙摆/海藻)+周期形变deform(生物/植物/软体,周期闭合CPU/GLSL同公式),起始档范围公式随span缩放,单测tests/organic-generators.test.mjs(含本件段),跨题视觉UNVERIFIED
- systems/branch-curve @approx 来源2026-12-17水母专项通用化提炼 分支网络branchNetwork段表图+Murray标度(叶脉/血管/珊瑚)+柔性曲线flexibleCurve平行移动标架管/带合并(毛发/藤蔓/丝带),复用forms/kit rng,单测同上含本件段,跨题视觉UNVERIFIED
- systems/thickness-volume @approx 来源2026-12-17水母专项通用化提炼 厚度透射thickness(玉/树脂/冰/蜡/蜂蜜,亮度守卫)+体积slab层叠volume(森林/云雾/舞台,24层totalAlpha cloud0.72/canopy0.91),复用systems/transparent-system Beer/Fresnel核,单测同上含本件段,跨题视觉UNVERIFIED
- systems/diagnostic-views @approx 来源2026-12-17诊断模式+信息保留关(spec/diagnostic-views.md+object-analysis §4关4) 十模式01轮廓02灰模03法线04深度05基础色06仅直接光07仅镜面08仅透射09无辉光10最终,override式材质替换+uDiagMode约定注入(shader精确/标准材质近似隔离)+userData.diag bloom标记+GLSL片段导出+保留判定/丢失定位纯函数核,单测tests/diagnostic-views.test.mjs,玻璃琴+机械花园两场景实渲闭环(ledger §8.6/§8.7),真GPU/bloom本体UNVERIFIED

- systems/surface-quality @approx 来源2026-12-17 ABYSS Material Grey硬折线诊断 六项曲面质量审计(纯几何零依赖,BufferGeometry-like/普通数组)+热力顶点色+apply/restore,单测tests/surface-quality.test.mjs(合成几何),阈值tuned未跨题标定,实渲热力定位UNVERIFIED

- systems/cloth-system @approx PARTIAL 来源2026-12-17覆盖缺口补齐C(spec/coverage-gaps.md §1) verlet/XPBD距离约束(结构/剪切/弯曲)+钉扎/风/重力确定性步进+几何更新接口,单测tests/coverage-gaps.test.mjs布料段,已实渲标定2026-12-17(§5);2026-12-18盲评升级摘未盲评成分(无自碰撞边界保留,见spec/evidence-ledger.md §9)
- forms/fish @approx PARTIAL 来源2026-12-17覆盖缺口补齐C(spec/coverage-gaps.md §2) 鱼/鳐剖面放样+叉尾鳍+行波摆动+boids-lite群游,单测同上海洋生物段,已实渲标定2026-12-17(§5)/未独立盲评
- systems/dune-dust @approx PARTIAL 来源2026-12-17覆盖缺口补齐C(spec/coverage-gaps.md §3) 沙丘非对称剖面高度场(迎风约14°/背风约30°审计)+蜿蜒脊线+尘墙粒子/slab近似,单测同上沙丘尘墙段,已实渲标定2026-12-17(§5);2026-12-18盲评不摘,天空竖直硬缝缺陷登记待修(见spec/evidence-ledger.md §9)
- systems/weather-system @approx PARTIAL 来源2026-12-17 AllWeatherJS(MIT,commit 4876307)公开文档原理吸收原创重写(spec/weather-system.md) 天气状态机八预设六通道+历史通道非对称tau+太阳几何+降水接触/雾团/闪电五层+锋面采样+云影高度雾GLSL,单测tests/weather-system.test.mjs,实渲validation/weather-20261217(未随包)八状态对照,未独立盲评
- forms/factory @approx PARTIAL 来源2026-12-17覆盖缺口补齐C(spec/coverage-gaps.md §4) 锯齿屋顶/桁架/锥台烟囱/正交管道模数组装(复用forms/kit merge),单测同上工业厂房段,已实渲标定2026-12-17(§5);2026-12-18盲评升级摘未盲评成分(磨损场/室内边界保留,见spec/evidence-ledger.md §9)

- systems/volumetric-cloud @approx PARTIAL 来源2026-12-18深实现(Schneider/Hillaire体积云公开原理原创重写) 单层slab密度场(coverage remap/高度梯度/侵蚀)+Beer-Lambert积分/多重散射八度/双瓣HG/powder+半分辨率时序重投影,CPU/GLSL同公式,单测tests/volumetric-cloud.test.mjs,实渲validation/deep-impl-20261218/cloud-ocean(未随包),未独立盲评,无云影投射/大气LUT
- systems/ocean-gpu @approx PARTIAL 来源2026-12-18深实现(ocean-system CPU IFFT的WebGL2 fragment ping-pong蝶形移植,谱/级联/乘子/泡沫/Jerlov复用纯函数) 演化+蝶形+合并+泡沫历史管线/泡沫两段自动标定,单测tests/ocean-gpu.test.mjs,实渲validation/deep-impl-20261218/cloud-ocean(未随包),未独立盲评,海面着色简化版
- systems/swash-system @approx PARTIAL 来源2026-12-18 Zicore/swash(MIT)原理吸收原创重写(spec/swash-system.md) 浅水面水深干湿/松弛带双涌浪/泡沫输运/沙Culmann滑塌/MPM输沙/体积工具,单测tests/swash-system.test.mjs,实渲validation/swash-20261218(未随包),未独立盲评,CPU参考非GPU实时
- systems/swash-detail @approx PARTIAL 来源2026-12-18 swash深入轮原创重写(spec/swash-system.md §10) 前锋面重建滚筒/detail bank双记账/transit在途沙账本/石周冲刷/rills冲沟,单测tests/swash-detail.test.mjs,实渲validation/swash-deep-20261218/detail(未随包),未独立盲评
- systems/swash-foam-sea @approx PARTIAL 来源2026-12-18 swash深入轮原创重写(spec/swash-system.md §11) 泡沫双相位lace+KM气泡光学+Monahan标定/缓坡远海场Berkhoff稳态复振幅单向嵌套,单测tests/swash-foam-sea.test.mjs,实渲validation/swash-deep-20261218/foam-sea(未随包),512m全域未实测,未独立盲评
- systems/swash-audio @approx PARTIAL 来源2026-12-18 swash深入轮原创重写(spec/swash-system.md §9) 8扇区能量探针+离散事件/六频带噪声颗粒双耳合成/标定量测,单测tests/swash-audio.test.mjs,量测validation/swash-deep-20261218/audio(未随包),听感UNVERIFIED
- systems/der-rod @approx PARTIAL 来源2026-12-18规格级深入(spec/codevember-mechanisms.md #4,PolyForm Noncommercial只学机制原创实现) 离散弹性杆三能量/AD精确梯度/XPBD投影松弛/L-BFGS,单测tests/der-rod.test.mjs,实渲validation/deep-impl-20261218/codevember(未随包),未独立盲评,无自接触摩擦
- systems/membrane-topology @approx PARTIAL 来源2026-12-18规格级深入(spec/codevember-mechanisms.md #9,同上纪律) 膜融合切帽缝合/边翻转/Helfrich能量/体积投影松弛/拓扑验收,单测tests/membrane-topology.test.mjs,实渲validation/deep-impl-20261218/codevember(未随包),未独立盲评,无裂变逆手术
- systems/portal-gates @approx PARTIAL 来源2026-12-18规格级深入(spec/codevember-mechanisms.md #15/#29,同上纪律) 奇偶时段门+状态变换门+CPU参考光追三模式,单测tests/portal-gates.test.mjs,实渲validation/deep-impl-20261218/codevember(未随包),未独立盲评,平面孔径/门框阴影未耦合

- systems/morphology @approx PARTIAL 来源2026-12-18外部分析解析基元系统偏差落地(spec/structure-generation.md) morphology三级层级+五类relationships(附着精确/厚度连续/曲率连续仰角插值/空间分离保序松弛/共享流场相位)+CV非均匀采样(相关角距-宽度,0=规则解析版)+删结构(salience/random,后代随删,删除账),单测tests/morphology.test.mjs,花before/after同机位对照validation/morphology-20261218/cross(未随包,CPU软件光栅,真GPU UNVERIFIED),未独立盲评,剂量tuned未标定

- systems/lighting2d @bound 来源2026-12-18 MAGE 2D光照研究v1.0蒸馏(spec/lighting-2d.md,11方案原理吸收原创实现,Laigter GPL/Unity/RC·HRC参考只学原理) 纯JS CPU oracle无THREE依赖:高度法线三核归一化+alpha距离剖面法线(圆剖面正则化)+RNM融合+法线逆转置变换+EDT精确/JFA近似对照+直接光衰减方向分账(Blinn/GGX两档)+面积光解析可见率+Tier0-3可见性原语+fluence(C,T)合并代数+RC布局/HRC内存下界估算+light list/layer分批/cache key,单测tests/lighting2d.test.mjs,视觉帧+bypass在包外research/mage-2d-lighting(未随包,CPU软件渲染),第二轮CPU深入:RC传输(remarch-occlusion漏光均值降至bilinear约1/3峰值不归零)+一跳bounce红墙泛红+wedge解析区间并集/antumbra/圆盘弦积分+RecipeGraph DAG dirty/cache+deferred MRT CPU对照(不透明等价/透明丢层量化)+held-out五材质移动光三帧(包外round2/),GPU传输/HRC/凹caster凸分解PARTIAL,MAGE审计/真机BLOCKED,未独立盲评

- systems/locomotion-system @approx PARTIAL 来源2026-12-19 Astra Worlds画廊96投稿提炼(spec/astra-gallery-mechanisms.md §2;作品无许可证,只学机制、原创实现) 角色与载具控制纯函数核:跳跃缓冲/土狼时间/松键截断/坡沿起跳/着陆判分/倒立摆/自行车模型漂移/多圆盘车体/弧长路面空间赛车/载具模式表/钢丝垂度/游泳/行星空中方程/飞盘进动,单测tests/locomotion-system.test.mjs,未实渲验证,未独立评审
- systems/nav-system @approx PARTIAL 来源2026-12-19 同上(§3) 导航感知群体核:距离场/流场/视线抄近路/车道流/领路角色/刷怪表/波次缩放/噪声感知/遮挡截止/纯追踪/曲率限速/视野外回收,单测tests/nav-system.test.mjs,未实渲验证,未独立评审
- systems/audio-scape @approx PARTIAL 来源2026-12-19 同上(§4) 程序化音景核:噪声/biquad/环境床/垫底/分音钟声/共振峰嗓音/引擎音/按材质脚步/街谷混响IR/双耳/遮挡/通道×预设混音表/ASCII记谱,与systems/swash-audio分工(彼为冲流模拟驱动),单测tests/audio-scape.test.mjs,未实渲验证,未独立评审,只有信号统计证据、无听测,听感UNVERIFIED
- systems/quality-governor @approx PARTIAL 来源2026-12-19 同上(§5) 运行时自适应画质核:像素预算/非对称调速governor/低配判定与worker数/省流不预载/空闲跳帧,单测tests/quality-governor.test.mjs,未实渲验证,未独立评审,阈值为起始带、无真机数据
- systems/camera-feel @approx PARTIAL 来源2026-12-19 同上(§6) 镜头手感与取景核:姿态三通道跟随/路样条前瞻/高度场防穿地/地形前馈取景/宽高比FOV/负空间取景/OBB净空/导演窗口,单测tests/camera-feel.test.mjs,取景子集已实渲,未独立评审
- systems/stylize-system @approx PARTIAL 来源2026-12-19 同上(§7) 风格化NPR链:Oklab往返/明度色度分离量化+抖动/高度色带/toon阶梯/阴影色偏/深度边缘/笔触/边光,单测tests/stylize-system.test.mjs,已实渲标定,未独立评审
- detail/leg-locomotion @approx PARTIAL 来源2026-12-19 同上(§2) 步态执行层:位移驱动相位/足端轨迹/六足与二足相位表/二连杆IK/相位钟与包络/刚性摆动/滑步比/人群相位,四足相位表仍detail/animal-gait,单测tests/leg-locomotion.test.mjs,步态姿态子集已实渲,未独立评审
- detail/delivery-kernels @approx PARTIAL 来源2026-12-19 同上(§8) 世界包交付核:分块清单/加载状态机/失败阶梯/房间码/URL状态往返/路距量化回放+哈希/降级链/fact表校验/阶段文案,单测tests/delivery-kernels.test.mjs,未实渲验证,未独立评审
- detail/software-raster @approx PARTIAL 来源2026-12-19 同上(§8) 软件光栅器:透视校正三角光栅/z-buffer/近平面裁剪/纹理采样/深度排序广告牌/雾,降级链末档兼Node确定性参考图oracle,单测tests/software-raster.test.mjs,已作渲染器实渲标定,未独立评审,oracle未与GPU交叉验证
- detail/gameplay-kernels @approx PARTIAL 来源2026-12-19 同上(§9) 玩法数值核:反爆发软装甲/双环充能/时机条/稀有度门/AoE紧迫度/太阳阴影多边形/输入位掩码,单测tests/gameplay-kernels.test.mjs,未实渲验证,未独立评审
- detail/replay-harness @approx PARTIAL 来源2026-12-19 多轮打磨第1轮C组验证缺口补强(规格spec/astra-gallery-mechanisms.md §15 第5项) 输入回放验证核:事件表录制/序列化往返/固定步落步回放任意step/规范化状态哈希序列/两次一致判定+首分歧步定位/闭包藏状态假确定性拦截,含locomotion jumperStep真实回放演示,单测tests/replay-harness.test.mjs,只补验证手段不摘十件PARTIAL,真机/听感/GPU仍UNVERIFIED

- systems/flower-organ @approx PARTIAL 来源2026-12-19 jeantimex/camellia(MIT)机制提炼原创实现(spec/camellia-mechanisms.md) 参数化瓣面半径门控/共享喉部/free释放/层归一化+sheet采样+多层落座+接触压平+黄金角,单测tests/camellia-kernels.test.mjs,held-out木槿实渲包外validation/camellia-20261219,未独立评审,真GPU UNVERIFIED
- detail/ray-bvh @approx PARTIAL 来源同上 无栈BVH DFS skip-index/叶<=3/中点分割+CPU遍历oracle与暴力全等单测,单测tests/camellia-kernels.test.mjs,held-out实渲包外validation/camellia-20261219,未独立评审,真GPU UNVERIFIED
- detail/caustic-grid @approx PARTIAL 来源同上 焦散能量网格deposit定点/高斯核查表守恒/失效键/直射焦散分账,单测tests/camellia-kernels.test.mjs,held-out实渲包外validation/camellia-20261219,未独立评审,真GPU UNVERIFIED
- detail/thin-sheet @approx PARTIAL 来源同上 薄片散射/shadow-through多层/介质状态机/解析薄壳出口/owner栅格+接缝BFS+同瓣传播颜色置信度解耦,单测tests/camellia-kernels.test.mjs,held-out实渲包外validation/camellia-20261219,未独立评审,真GPU UNVERIFIED

- detail/portal-render @approx PARTIAL 来源2026-12-19 felixpy/vitrine(MIT)机制评估原创实现(spec/vitrine-mechanisms.md) 光栅离轴portal纯核:虚拟相机变换/斜切近平面(NDC端点推广)/双面剔除/穿越状态变换迟滞/递归预算,单测tests/vitrine-kernels.test.mjs,held-out示意包外validation/vitrine-20261219(CPU实渲三列单人自评),未独立评审,真GPU UNVERIFIED
- detail/planar-reflection @approx PARTIAL 来源同上 平面反射纯核:反射矩阵/湿润度驱动mip/坡度扰动UV/Fresnel/图层代理契约/RT预算,单测tests/vitrine-kernels.test.mjs,held-out示意包外validation/vitrine-20261219,未独立评审,真GPU UNVERIFIED
- detail/slope-moments @approx PARTIAL 来源同上 斜率矩过滤:矩存储/mip合并保方差/rEff/物理单位bump解析check,单测tests/vitrine-kernels.test.mjs,held-out示意包外validation/vitrine-20261219,k未标定,未独立评审,真GPU UNVERIFIED
- detail/comparison-gate @approx PARTIAL 来源同上 受控比较:change/drift分离/INCONCLUSIVE判读/control隔离/pulse恢复/观察契约校验,单测tests/vitrine-kernels.test.mjs,held-out示意包外validation/vitrine-20261219,未独立评审,真GPU UNVERIFIED
- detail/flight-dynamics @approx PARTIAL 来源同上 飞行辅助:协调转弯/滚转双限幅阻尼/authority ramp/襟翼包线/失速上抬/自动驾驶,单测tests/vitrine-kernels.test.mjs,held-out示意包外validation/vitrine-20261219,未独立评审,真GPU UNVERIFIED

- detail/production-governor @approx PARTIAL 来源2026-12-20 卡兹克圆明园工作流帖思路提炼原创实现(spec/production-governance.md,X直达被拦经公开转载核对,作者自述数字不作定数) 生产期资源治理纯核:并发分波(峰值/reserve/超顶标记)/资产引用去重(hash合并防误合并)/中间文件回收(source/final/引用永不删)/渲染阶梯估价/缺帧区间/增长审计(intercept-warn)/实例化内存模型,单测tests/production-governor.test.mjs,held-out海港夜市模拟包外validation/khazix-20261220,未真机生产,未独立评审

## 已退役（archive/，不路由，原文与分数留档）
- archive/materials/presets/metal @bound 来源cand/material-hero 材质4.0(金属4.2)
- archive/materials/presets/glass @bound 来源cand/material-hero 玻璃3.8
- archive/materials/presets/wood @approx 来源cand/material-hero 木3.2(绑定项)
- archive/materials/presets/stone @approx 来源cand/material-hero+mat2/kyoto 石3.2/kyoto材质3.5
- archive/materials/presets/vegetation @approx 来源mat2/kyoto-bamboo 材质3.5首达
- archive/materials/presets/grass-tuft @approx 来源mat2/sahara+mat3 材质3.0;mat3几何化自评3.4未评审
- archive/helpers/three-light @bound 来源cand/material-hero+light-material.md 光色venice-A 4.0
- 退役理由与替代件见 archive/README.md（2026-12-17）。
