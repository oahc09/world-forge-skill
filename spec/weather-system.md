# 天气系统（通用规格，引擎无关）

本文件是规格层理论：天气作为**单一状态源**如何定义、推进、向天空/
光照/材质/粒子输出参数。任何引擎落地时按本文件通道语义与参数表
映射到等价机制。参考实现 adapters/threejs/systems/weather-system.js
（@approx PARTIAL：状态机/降水/雾参数已实渲标定；2026-12-18 文档层补深
12 组机制（§11）+盲评命名 5/8 未过判据，PARTIAL 不摘，见
spec/evidence-ledger.md §9）。

来源与许可证（2026-12-17 吸收轮）：机制提炼自开源项目
AllWeatherJS（github.com/maxliebscher/AllWeatherJS，MIT License，
commit 4876307de96e7be156c8932195aa4bba9bb71f4f）的公开文档
（README、docs/weather.md、docs/sky.md、docs/precipitation.md、
docs/research.md、docs/runoff.md，网页纯文本只读，未运行其代码）。
本包实现为原创重写：通道设计与机制取舍借鉴其原理，预设数值、
包络曲线、噪声与着色器均为本包 tuned 起始档，不复制其源码/数值表。
公开科学公式（太阳位置几何、Atlas 等雨滴终速近似、Koschmieder
能见度关系）按科学文献族引用，不属任一项目私有实现。

总原则：**天气不是一组特效开关，是一台状态机。** 同一阵风吹云、
带雨、弯树；同一片云遮太阳、投云影、压环境光；同一场雨打湿
地面、叶面与衣物且各按自己的时间常数干燥。各子系统若各自
随机、各自计时，画面必然互相拆台（晴空下雨、雨停地干、云影
与云反向）。规格先定状态与通道，渲染只是状态的投影。

与既有件的分工（去重，冲突时按此表）：
- 天空外观（渐变/日月盘/2D fbm 云/星空）：systems/skybox。
  本件只输出 coverage/cloudAlpha/stars/disc 衰减等覆盖参数。
- 氛围粒子（花粉/花瓣/萤火/尘）：systems/particle-system。
  本件降水是速度拉伸雨丝+雪花+地面接触，与氛围粒子分池。
- 体积介质 slab（云雾团/森林冠层）：systems/thickness-volume。
  本件雾是有限路径消光参数+雾团实例，二者不叠双雾（见 §5）。
- 体积云 raymarch：systems/volumetric-cloud（2026-12-18 新件
  PARTIAL）。本件 clouds 通道可映射其 coverage，云影仍解析式，
  体积云不投射云影；天空外观二选一勿叠双天（见 §3）。
- 植被风弯场：systems/motion-system windField。本件输出
  windX/windZ/gust 作为其输入，不另造风场。
- 水面/水下：systems/water-system。本件输出 wetness/雨强供
  涟漪/湿面参数，不改水体光学。
- 布光/曝光：systems/lighting + spec/color-and-light.md。
  本件输出 sunlight/ambient 等相对因子，绝对强度归宿主。

## 1. 状态机与通道

### 1.1 控制通道（目标值，指数趋近）

八个命名预设 clear/fair/cloudy/fog/drizzle/rain/storm/snow，
或任意部分补丁。控制量六个，语义固定：

| 通道 | 范围 | 语义 |
|---|---|---|
| clouds | 0–1 | 云量（覆盖+光学厚度合成量） |
| rain | 0–1 | 降雨强度（视觉强度，非 mm/h 实测） |
| snow | 0–1 | 降雪强度，与 rain 可共存（雨夹雪） |
| fog | 0–1 | 雾浓度（映射能见度，见 §5） |
| storm | 0–1 | 对流活动（闪电频率/阵风增益），不强制云量 |
| speed | 0–45 m/s | 参考风速（云层高），地面风另行折减 |

预设数值是起始档（tuned），逐场景标定；纪律在结构不在数值：
storm 是 rain 的同族加强（同池加量+风速+闪电），不是第二套
粒子系统；snow 与 rain 独立通道可混合；fog 与 clouds 独立
（高云满天可无雾，晴空可有谷雾）。

状态推进：当前值向目标指数趋近，时间常数 transition（默认
3 s，0=跳变）。指数趋近帧率无关、任意 dt 解析可算，禁止
逐帧 lerp 系数（帧率一变过渡速度就变）。immediate 跳变只动
控制通道，**湿润/积雪历史不跳变**——切到晴天地面仍湿，
这是天气可信度的核心细节。

### 1.2 派生通道（每步由控制量+时钟导出，宿主只读）

- 风：direction 为风**去向**方位角（自 −Z 顺时针，度；
  西风来向 90° 即向东吹）。windX/windZ 为地面层速度
  （参考风速 × 地面折减 0.45–0.7，tuned，随 storm 增益），
  gust 为 0–1 归一阵风驱动（双正弦/噪声解析，种子确定）。
  风不随相机旋转；改 direction 不瞬移云场（flow 积分连续）。
- flow：风位移的时间积分（米，云层采样偏移）。云/云影/
  雨胞都以 flow 为采样坐标，改风向只改未来增量不跳变图案。
- 光照因子 sunlight/ambient/daylight/moonlight/sunset/night
  均 0–1 相对量：sunlight 随太阳高度与云量衰减
  （云衰减近似 (1−0.82·clouds^1.3)，tuned），ambient 随
  云量先升后降（阴天漫射占比高但总量低）。宿主把因子乘到
  自己的绝对强度/EV 上（spec/color-and-light.md 口径）。
- tint/horizon：线性 RGB 地平线色，与雾色同源（§5 纪律：
  雾色=地平线色，ΔE 起始 ≤6，见 color-and-light §2.4）。

### 1.3 历史通道（积分量，各有响应时间）

| 通道 | 驱动 | 湿润 τ | 干燥 τ | 用途 |
|---|---|---|---|---|
| wetness 地面湿润 | rain | ~45 s | ~240 s | 地面变暗/粗糙度降/水洼 |
| fabric 衣物 | rain | ~90 s | ~600 s | 角色衣物变暗 |
| leafWater 叶面水 | rain | ~20 s | ~180 s | 叶面光泽/滴水 |
| snowCover 积雪 | snow | ~180 s 积 | ~420 s 融 | 朝上面覆雪（§7） |

τ 为 tuned 起始档。纪律：湿润快、干燥慢（非对称）；积雪
与落雪是两个变量（雪停后地面仍白、融化滞后）；rain 强时
加速融雪。历史通道用解析指数步进，大 dt 不爆、不需子步。

### 1.4 预报与确定性

可选自动预报：每 forecastEvery 秒按季节概率表+当前天气
确定性转移（种子哈希，nextWeather 纯函数：同输入同输出）。
季节只选概率分布，day-of-year 只控太阳赤纬，两者独立设置。
重放契约：存种子+控制变更序列+观察者路径+固定步长可复现；
事件类通道（闪电/接触）要求步长 ≤0.25 s 解析，大跳变只
保留最近事件不排队补发（防雷声积压）。

## 2. 昼夜与季节（太阳几何）

- hour 为地方太阳时（正午太阳过子午线），365 天年，
  赤纬 δ=−23.44°·cos(360°/365·(day+10))（derived）。
  时角 H=15°·(hour−12)。太阳单位向量（北=−Z、东=+X）：
  x=−cosδ·sinH，y=sinφ·sinδ+cosφ·cosδ·cosH，
  z=−(sinδ·cosφ−cosδ·sinφ·cosH)，φ 为纬度。
  north 参数整体旋转罗盘。时区/经度/大气折射/星历不在
  范围（声明省略，不冒充天文精度）。
- 月亮为简单对位近似（太阳时+12 h、赤纬反号，artistic），
  只保证夜空有方向一致的月光源，不做月相。
- timeScale：太阳秒/真实秒，0=冻太阳而风雨照走；暂停
  天气须停整个模拟或 update(0)，两者语义不同须声明。
- 季节的画面侧（叶色/积雪初始/花瓣落叶）归宿主场景，
  本件只给 season 通道与概率/太阳几何，不染场景。

## 3. 云与云影

- 云量 clouds 同时驱动：天空云覆盖（skybox coverage 阈值
  反向映射）、太阳衰减、环境光配比、云影强度。四者同源
  于一个通道，禁止各调各的（云满天而阳光直射=拆台）。
- 云影：世界空间噪声场（以 flow 平移）阈值化为遮蔽因子，
  只乘直射光不乘环境光；影的移动方向必须与云漂移一致
  （同 flow）。CPU 纯函数与 GLSL 同公式双供，宿主材质
  注入或逐物体采样二选一声明。云影在场边缘淡出防硬切。
- 体积云（raymarch 密度场+光线步进+时域重投影）是更高档：
  2026-12-18 起由 systems/volumetric-cloud 承担（单层 slab、
  多重散射八度、半分辨率时序重投影，PARTIAL/未独立盲评）；
  本件仍只输出 clouds 等覆盖参数+解析云影，2D fbm 云
  （skybox）为低档，二者同帧只选一档天空。

## 4. 降水（雨/雪/接触）

### 4.1 相机相对体积

降水池锚定相机周围有限体积（半径 14–22 m 分档），世界
尺度盒子必空（粒子密度被体积稀释）。粒子世界位置随相机
小步移动保持、边缘环绕回填（modulo wrap），大跳变/时间
反转/步长 >250 ms 时重铺体积并丢弃旧接触。密度随强度
用 drawRange/instanceCount 显隐池内实例，不重建缓冲：
毛毛雨与暴雨同池同内存，只差显隐比例。

### 4.2 雨丝

- 形态：速度对齐拉伸公告板（instanced quad），长轴沿
  速度矢量（下落+风）投影方向；点精灵做不了雨丝
  （particle-system 已声明此边界）。
- 长度=速度×曝光时长（exposure 默认 0.015 s，tuned；
  缩短曝光只短雨丝不改落速/接触时刻）。宽度近似雨滴
  直径投影，alpha 随足迹扩散反比衰减（能量守恒近似）。
- 雨滴直径分布可选米制采样（0.2–6 mm），终速用
  Atlas 等近似 v=9.65−10.3·exp(−600·d) m/s（d 米，
  文献公式）；直径同时定接触半径。宽景档可用放大尺寸
  换可读性，须声明非米制。
- 风斜：雨丝倾角由 windX/windZ 与终速合成，雪花受风
  漂移大于雨滴（终速低、耦合强）。

### 4.3 雪花

慢速下落（终速量级 0.5–1.5 m/s，tuned）+横摆+旋转，
软边圆片；冬季粉雪滞空更久（季节调制）。密度克制防
白团（particle-system 标定教训同此）。

### 4.4 地面接触

接触池与空中池分开预算：雨滴落点生涟漪环（湿地面）+
小水花喷溅（干地面也有喷溅、湿地面才有环，wetness
门控）；雪花落点生短暂粉末 puff，湿润抑制粉末。
- groundAt(x,z) 宿主供地面高，roofAt(x,z) 供遮蔽面高
  （null=露天）：屋檐下无雨、门口不进雨。单柱单地面+
  单遮蔽面模型，叠层室内/极薄障碍声明不支持。
- ringAt(x,z,r) 可把涟漪限定水面（距离场判据），
  喷溅不受限。接触半径不得超过空中半径。
- 接触生成率∝雨强×面积，池满时按期望到达率确定性
  抽样保留后续帧名额，不先到先得挤爆。雨停后已有
  接触走完短寿命，不瞬间消失。
- receiver 拦截接口（叶面/角色接雨）：线段-表面求交
  截获雨滴转入宿主池，空中池不重复生成接触。

## 5. 雾与空气透视

- fog 通道映射能见度：对数插值 20 km（fog=0）→80 m
  （fog=1）（tuned 端点）。消光系数 β=−ln(0.02)/V
  （Koschmieder 2% 对比阈，derived）。
- 有限路径消光：透射率 T=exp(−τ)，τ 为沿视线段的
  消光积分。高度雾密度 ρ(y)=ρ0·exp(−k·y) 时段积分
  解析可算（y 线性变化时闭式），k=0 退化均匀雾。
  雾色混合 C=C0·T+C雾·(1−T)，C雾=地平线色同源。
  前向散射增亮（朝太阳方向雾更亮）以相位近似调制
  雾色，sunWindow 类太阳窗增亮只加在有限路径上。
- **单雾纪律**：同一视线段只许一套雾模型。场景 FogExp2、
  高度雾注入、体积 slab 三选一为主，其余关闭或只作
  局部补充（雾团 wisps 补有限路径消光，不再叠全局雾）。
  双雾叠加=远景蒙双层纱且色不一致。
- 雾团（mist banks）：种子化实例软片贴地分布，amount
  常用 wetness·(1−rain) 驱动（雨后雾起、雨中雾散），
  深度测试、单 draw；是补充件不是雾本体。
- 天空同源纪律（2026-12-18 盲评修复）：雾色=地平线色不
  够，天空渐变与云受光/云影色也须随 fog 浓度向雾色收敛、
  云 alpha 与日盘随之衰减，否则暗云压雾白地平线硬切
  （fog 光色地板 2）。晴空天顶留去饱和地板防纯蓝过饱和。

## 6. 风暴锋面与闪电

### 6.1 移动锋面（可采样场）

锋面是世界空间可采样场而非时间轴动画：sample(elapsed,x,z)
任意点求值不推进模拟，返回 rain/gust/spray/weight 与
windX/windZ。序列相位（参考 30 s，可拉伸 8–3600 s）：
阵风先行（树冠先动）→短暂平静→雨带到达→闪电事件→
雨带过境→天开而地仍湿。雨带沿 direction 以 span 距离
推进，带宽与边缘羽化解析包络；weight 在进出时与背景
天气混合，锋面结束湿润/flow/时钟保留回背景。
手动 set() 取消锋面。植被风弯与锋面同场采样（stormBend
类接口：弯曲量∝高度比²），树冠动向与雨带推进同源。
- 可命名结构（2026-12-18 盲评修复）：front 与 rain 的区别
  必须是空间结构不是雨强——sample 输出 s/edgeOffset/shelf
  （搁架邻近度），呈现层在雨带前缘立搁架云墙（锯齿下缘+
  滚轴亮带+墙下雨幕）+向后渐清的云盖，天空基底转亮破云，
  阵风喷雾自动；只调 eff 通道强度必然读作 rain/storm。

### 6.2 闪电（事件+通道分离）

- 事件：种子化触发（速率∝storm²，tuned），位置世界
  固定不随观察者动；回调只报最近事件，大时间跳变不
  积压。声音延迟归宿主（距离/声速，见 §8）。
- 通道（0–1）：leader 下行先导（接触前 ~116 ms 为负
  age 段）、returnStroke/bolt 回击脉冲（多次回击衰减）、
  impact 地面接触光、afterglow 云内余辉（慢衰减，
  归天空/云层调制）。读 charge（当前脉冲）打光，
  不读旧事件年龄。
- 几何：种子中点位移分叉折线，核心+光晕双层，深度
  测试，同一几何跨回击复用；不解电势场、不做散射
  卷积（声明近似）。flashes=false 时光与事件同关
  （光敏安全：reduced-motion 宿主应关脉冲）。

## 7. 湿面与积雪响应（材质侧）

- 湿润：albedo 变暗（乘子 1−0.35·wetness 起始，tuned）、
  粗糙度下降（向 0.15–0.35 带靠）、环境反射增强；
  水洼只在低洼掩码处出现（宿主供掩码），全场均匀
  变镜面=假。叶面/衣物用各自历史通道不用地面 wetness。
- 积雪：朝上面（normal.y 阈值平滑）覆雪混合，陡面
  不积；积雪量 snowCover 驱动覆盖率而非落雪强度。
- 彩虹：rain 与阳光共存且观察者背对太阳时，42° 锥面
  附近主虹（几何 derived，强度 tuned）；云量高时抑制。
  本包只给 rainbowFactor 纯函数，天空侧绘制归 skybox
  扩展或宿主，当前生成件未绘虹（PARTIAL 声明）。

## 8. 帧序与宿主契约

每帧顺序固定：移相机→weather.update(dt,眼位) 一次→
宿主按状态更新光/材质→sky.update(state)→降水/雾团/
闪电 update→渲染。状态对象复用（零分配），宿主即时
消费或自行拷贝快照。单位米/秒/度，Y 上。dispose 分层：
降水/雾团/闪电/天空各自释放，宿主渲染器归宿主。
声音已落 systems/audio-scape（PARTIAL 单测/未实渲/未独立评审，听感
UNVERIFIED；规格 spec/astra-gallery-mechanisms.md §4）：环境床/混响/双耳/
混音预设可承接雨/风声景，延迟雷声仍由宿主以闪电事件+距离（距离/声速）
自接触发，接口预留事件回调。

## 9. 性能分档（与 spec/perf-tiers.md 对账）

降水池构造期定容，强度只改显隐数；每层至多 1 draw
（雨/雪/接触/雾团/闪电各一）。起始预算（tuned）：

| 档 | 空中半径 | 雨池 | 雪池 | 接触池 | 备注 |
|---|---|---|---|---|---|
| low | 14 m | 480 | 360 | 64 | mobile-low 粒子顶内 |
| medium | 18 m | 1400 | 1000 | 160 | 默认 |
| high | 22 m | 2600 | 1900 | 280 | desktop |

成本主账是透明 overdraw（雨丝细长、覆盖小；雾团大片
最贵，先砍雾团再砍雨池）。实测（2026-12-18 perf，
SwiftShader 机制场，真 GPU UNVERIFIED）：雾层占 medium
帧约 42%、降水约 50%，均为片元/overdraw 账非 draw 账
（天气层合计约 3 draw）；PRECIP_BUDGETS high→medium
粒子减半几乎不省时（雾层+场景底账淹没），分档必须
连雾层数/面积一起降，只降粒子数是假降级。植被逐
mesh draw 常远超天气层，批处理先于天气分档。CPU 更新 O(池) 解析求值，
或 GPU 实例着色器零 CPU，二选一声明；groundAt/roofAt
每帧可被采样数千次，须廉价（高度图/空间索引）。
体积云档成本参考（源文档口径，未在本包复现）：追踪
目标高 216/432/768、主步进 24/48/76、光采样 3/5/6、
云影宽 144/256/384（low/medium/high），半浮点目标
1365×768 约 24 MiB——量级声明供 declare 预算，
本包 2D 云档成本远低于此。真机帧时间 UNVERIFIED。

降级顺序：雾层数/面积→接触池→雪池→雨池半径→云影分辨率→
关闪电几何（保留光脉冲）。不降状态机真实性（通道/
历史/太阳几何三档一致）。

## 10. 验收判据

1. 同源性：云漂移/云影移动/雨斜/树弯四者方向一致；
   云量升则阳光降、星隐、盘面衰减同帧发生。
2. 历史性：雨停后 wetness 按 τ 衰减不跳变；雪停
   snowCover 滞留；切预设 immediate 历史不动。
3. 接触：屋檐下无接触、湿地有环干地只有喷溅、
   雨停接触走完寿命；接触池不超预算。
4. 雾：能见度映射单调、雾色=地平线色、单雾模型、
   高度雾段积分与数值积分对照误差 <1%。
5. 确定性：同种子同序列状态逐值一致；锋面 sample
   任意点可求值且与推进结果一致；闪电事件不积压。
6. bypass：关降水层同状态对照帧，差分只在雨丝/接触
   区域；关云影只差直射光斑。指认不出增益的层删除。
7. 预算：draw 增量 ≤7（含 squall/云墙层）、池容声明、overdraw 估算；
   SwiftShader 墙钟不冒充帧时间，真机 UNVERIFIED。

## 11. 2026-12-18 文档层补深登记（机制条目同步）

同 commit 4876307 未变，网页只读 README+docs 全册
（weather/sky/precipitation/runoff/sound/research）逐项对账，
补缺机制原创重写进参考实现（数值 tuned），单测
tests/weather-system.test.mjs，实渲与数值 check 见
validation/deep-impl-20261218/weather（包外）。未吸收项维持：
体积云 raymarch（已由 systems/volumetric-cloud 独立承担）、
大气散射 LUT、WebGPU TSL、彩虹绘制本体（音频合成已由 systems/audio-scape PARTIAL 承担，听感 UNVERIFIED，见 §8）。

| 机制 | 规格语义（引擎无关） | 归属节 |
|---|---|---|
| 锋面事件进回调 | 锋面两接触事件冻结表（绝对时间+递增 id），与闪电同一 onLightning 通道；跨步只报最近、age>1.6 s 不补发，flashes=false 同关；sample 输出 passage.elapsed | §6.1/§6.2 |
| 降水世界锚定 | 粒子世界平铺 wrap，相机小步移动图案不动（CPU 与着色器同公式）；时间反转/步长>250 ms/相机大跳变重铺并丢弃旧接触（repopulate 判据+stats 声明） | §4.1 |
| 近景降水选项 | volume 近景体积浓缩、rainDensity/snowDensity 池倍率、dropDiameters 米制滴径（Atlas 终速+接触半径）、contactRadius；强度仍只改显隐不重建池 | §4.1/§4.2 |
| receiver 截获 | receiver.intercept 线段截获可见雨滴下落段，地面/屋檐截短转入宿主池，stats.received 分账；叶面径流实现该接口 | §4.4 |
| 镜头光学 | update optics（focus/aperture/height/maxRadius/exposure）：离焦足迹扩宽、alpha 按面积稀释（能量守恒近似），纯函数与着色器同口径 | §4.2 |
| 接触 stats 分账 | rings/splashes/powder/impacts/received/groundSamples/roofSamples 分开计数；接触足迹角点屋檐判定、ringAt 八边形、台阶抑制、湿润抑制粉末 | §4.4 |
| 闪电几何 | core+halo 实例段单 mesh、深度测试、预分配缓冲跨回击复用（世界空间 side 向量，clip 空间法线在部分软件渲染下整层不光栅化为已知坑）；折线 spread 随高度比例 | §6.2 |
| squall 阵风携带层 | opt-in 落叶/花瓣+近地喷雾单 draw，平流 advect 不生接触；spray 随锋面 passage.spray 或雨×阵风 | §6.1 |
| stormBend/stormCell/stormRain | 锋面弯曲（∝高度比²）CPU 镜像+GLSL 片段+uniform 写入（passage 空清零），植被弯曲与雨带同场 | §6.1 |
| localAir 双层空气 | airProfile/airTransmission/mistDepth/airColour：双层消光+HG 前向散射+sunWindow 太阳窗，只加有限路径，单雾纪律不变 | §5 |
| 叶面径流+rainSkin | 参数叶面珠滴池：生珠/钉扎滑移/体积合并/边缘滴落/r² 蒸发/intercept 截获+stats；简化声明 uv 滑移近似非逐三角形扫掠。rainSkin 水膜 GLSL，wetness=0 恒等 | §4.4/§7 |
| rainbowColumn | 可见水滴柱为历史通道（雨补充 τ~60 s/慢散 τ~300 s，tuned），宿主可设；虹强度=柱×阳光×云抑制，绘制仍归天空侧 | §7 |
| 即时控制 | setWeatherDirection 不瞬移云场、setWeatherHour 不滚日；与指数过渡语义分开声明 | §1.2/§2 |
| thunderArrival | 雷声到达纯函数（343 m/s 距离延迟+pan+距离软化），音频合成仍归宿主 | §6.2/§8 |
| 冬季粉雪/阵风调制/雾团 origin | 冬季粉雪滞空、阵风通道调制有效风速、雾团 origin/radius 与无效地面跳过 | §4.3/§5 |

验收增补：世界锚定小步不变、锋面事件不积压、receiver
截获计数>0 且空中池不重复接触、lens 足迹 alpha 稀释
守恒、localAir 透射率单调、径流合并体积守恒，均以
tests/weather-system.test.mjs 指针为准运行得数。
盲评处置（2026-12-18）：八状态命名 5/8<判据 6/8、
地板维<3，PARTIAL 不摘；clear/snow/dusk/storm 四态地板
≥3 可先行视为已盲评通过（见 evidence-ledger §9）。
修复轮（同日，validation/fix-20261218/weather-poseidon）：
front 加搁架云墙/云盖+喷雾自动+天空转亮，fog 天空/云色
同源收敛，clear 去饱和、snow 剂量、dusk 曝光微调；
rain-bypass 是对照组非天气态，复盲评命名分母应排除
（其降水地板 1 是 bypass 定义本身）。复盲评未做，
PARTIAL 不摘。

- 画廊回指针：程序化音景与湿面三层见 spec/astra-gallery-mechanisms.md §4/§10，生成件 systems/audio-scape（PARTIAL，听感 UNVERIFIED）；天气状态与降水接触仍以本文件为本体。
