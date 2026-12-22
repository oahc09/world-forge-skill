# 感知世界四机制提炼（引擎无关）

> 来源（2026-12-21 只读，未运行外部代码）：Michalogene/cloud-atlas
> （MIT，HEAD 939de5e；导出天空/体积作者声明 CC0 无法律文本，强度弱于
> LICENSE 原文）；tokyoaivisuals.club/tideclock（KanaWorks_AI，无许可
> 声明，权利保留）；franpiaggio/visualizador tornasol/orbita（无
> LICENSE）；Zambrini/spider-view（无 LICENSE）。后三者**只学抽象
> 机制思想，原创重写，不复制代码/常量/参数表/叙事编排/资产**。
> 实现：`detail/perceptual-kernels` 纯核。效果层 PARTIAL。

## 0. 方法论总纲：四作共同点

四件作品表面无关（天空工厂/湖边一日/虹彩星球/蜘蛛微距片），方法论
同构：**单一事实源 → 多投影**。cloud-atlas 是 SkyRecipe 贯穿
UI/URL/CLI/MCP/HDRI；tideclock 是单相位 φ 派生全部环境状态；
tornasol 是单一标量场被波长错位采样、单一剧本时间点喂画面与音频；
spider-view 是单一解析波场被丝/水滴/足端/相机/声音共同采样。
与本包「世界模型先于画面」同源，四作各补一个此前缺的投影维度：
分层交接、时间相位、光谱维度、感知通道。

## 1. 分层交接（cloud-atlas，MIT）

- 病灶：hero 主体层与程序化远景层同框打架（双计能量、前景被远景
  噪声淹没、覆盖率变化时层间跳变）。
- 机制：`heroClearRadius` 交接半径——远景层在半径内主动让位，
  权重随距离 smoothstep 回升；阴天/高空 hero 淡出时远景权重回升
  补位（`handoffWeight`）。合成用预乘透射率 `L=hero+T·far`
  （`premultipliedOver`），能量账不双计。
- Weather 四通道契约：coverage/breaks/height/type 分开声明，
  breaks 独立通道 + holeSeal 耦合（覆盖 >0.89 破洞封死，起始带
  tuned，`weatherChannels`）。此前 weather-system 只有单通道同源
  纪律，breaks/height/type 与封洞耦合是新增。
- Recipe 执行级单一事实源：seed 派生表确定性（`recipeSeedDerive`，
  同 seed 深相等）、recipe↔URL/JSON 编解码、语义 delta 词表；
  反面教材：双份维护 codec 必漂移，单源生成。
- 高度分层验收帧：ground/below/inside/above 四视点作天空系统
  固定诊断机位（并入 diagnostic-views 的题材专属判据）。
- 未吸收：离线流体 hero 密度资产路线（成本最高、包内零资产定位
  冲突，仅登记 forcing 配方思想：云型=init/forcing/post 三段，
  如砧云中性浮力盖/KH 剪切层）；HDRI 自产管线登记为后续候选。
- 证据：架构源码已证实；性能/画质数字作者自述且与仓内 benchmark
  不一致，不作定数。

## 2. 单相位时钟与循环闭合（tideclock，无许可只学思想）

- 证据边界：页面文本仅证实 24 秒读数+loop 音频+湖景加载，
  「24s=24h」为中强推断，真实潮汐数据未证实——吸收的是抽象
  方法，不是该站实现。
- 机制：全部状态写成相位 φ∈[0,1) 的纯函数（`phaseClock`），
  子系统只读 φ，禁止各自定义时长；任意 seek 确定性复现。
- 谐波分潮：`h(t)=ΣA·cos(ωt−g)`，M2/S2/N2/K1/O1 周期为天文
  measured 值（`TIDE_CONSTITUENTS`/`tideHeight`）；**provenance
  必须声明 measured|model|decorative，装饰曲线不得冒充数据**。
  涨/落/憩由导数判，憩流导数≈0 本身是可读信号。
- 循环闭合门：终帧状态=重入帧状态（机位/相位/音频电平，
  `loopClosureVerdict`）才算无缝，首尾淡化不算；与 tornasol
  HOME 状态合同互证（两作独立收敛到同一不变量）。
- 环境即表盘：水位线/光色温/反射粗糙度冗余编码时间，数字读数
  只作辅助；多尺度嵌套相位（昼夜/潮汐/月相）同源派生、各层
  独立 bypass。

## 3. 光谱色散与尺度揭示（tornasol/orbita，无许可只学思想）

- 虹彩涌现：缎带=标量场零等值带（level set），N 个波长层在同
  一场上错位采样，中心重叠叠出主体色、边缘分离出彩虹边
  （`spectralBands`）；**spread=0 严格回到中性白**是 check，
  关展开只剩单色带是 bypass。虹彩不是贴渐变，是几何被波长
  错位采样的涌现——适用油膜/水面/玻璃/贝壳/极光/能量带，
  与 material-effects 薄膜干涉分工：薄膜管物理相位，本件管
  呈现层错位采样。
- 等值带宽度由梯度决定（`levelSetWidth`）：梯度陡处自动变细，
  扭转=变细+变色同场耦合，替代手工描边/ribbon mesh。
- 尺度揭示镜头语法：对数变焦（`scaleReveal`）+ 同构机位匹配，
  地面→星球靠距离透视揭示、零形变零剪辑；揭示前地面图案须
  能在球面复现（图案周期与球面参数化对齐）。
- Timeline-as-data：剧本时间点单一事实源，画面与音频共用节拍
  表（0–1 缓动曲线），不双写。
- 证据：源码/README 已证实机制；画面效果作者自述未亲验。

## 4. 感知波场与具身视角（spider-view，无许可只学思想）

- 感知场规格槽：事件波包原语（源点/传播速度/衰减律/频率/
  包络，`wavePacket`），几何/相机/音频/UI 必须采样同一场；
  check=源事件与接收响应间可测传播延迟（r/v），bypass 关延迟
  同步消失。把「唯一事实源多投影」落到感知层。
- 距离定义步态+逆解接触账本（`gaitContacts`）：先定义行进
  距离函数，逆解接触时刻表，同一账本喂 IK/地面形变/声音/
  特效；适合确定性可 seek 场景，check=接触与音画事件对齐误差。
- 具身相机 recipe：锚定支撑面采样点+身体高度+步态摆动+延迟
  波场晃动，焦点/光圈/FOV 作注意力变量在屈光度空间插值；
  替代微观/动物/载具题材的默认轨道相机。
- 分层快门（`layeredShutter`）：每层独立曝光样本数+理由，
  快主体长曝光、结构层短曝光，禁全画面统一 motion blur 糊
  结构；层板合成（背景光场/散焦平面/英雄主体/前景解析线条
  各带 CoC 与采样率，线性光合成统一显影）登记为 adapter 路线。
- 点听觉转译：非人类感知（振动/气压）转译为低频声音/相机
  微晃，保留到达时间差作信息；闭式时间世界（全解析 f(t)）
  列为电影型交付合法架构选项，与模拟型并列写明取舍。
- 证据：源码逐文件已证实；成片质量/渲染成本作者自述未核实；
  生物学准确性作者自称电影化诠释，不作科学引用。

## 5. declare 审计与验收

`perceptualDeclareVerdict`：handoff/phaseClock/provenance/
loopHome/spectralSpread/perceptField 六项缺一 FAIL。验收三件套：
check（spread=0 回白、延迟=r/v、闭合状态相等、交接权重单调）、
bypass（关展开/关延迟/关 hero 层各只关一机制）、像素帧亲眼判。
起始带 tuned/estimated，PARTIAL 不摘：真独立评审、真 GPU、
听感、真实潮汐数据接入均 UNVERIFIED。

## 6. 深挖细化（2026-12-22，探针实测后修复）

输入纪律：数值核域外/NaN 抛 Error 明错（旧版静默产 NaN 混入画面）；
clamp 只保留规格声明的钳制量；verdict 核收集问题判 FAIL 不崩溃。
无许可证来源仍只学思想，本轮未引入任何外部代码/常量。

| 核 | 原理 | 边界 | 失败模式（探针实测→处置） |
|---|---|---|---|
| handoffWeight | 交接带 smoothstep+hero 淡出补位，权重单调（0→30000m 扫掠单调，端点 0/1） | coverage 钳[0,1]，altitude 负=地面 | clearRadius=0 除零产 NaN、coverage=NaN 产 NaN → 抛错；dist<0 抛错 |
| premultipliedOver | L=hero+T·far 能量不双计 | T 钳[0,1] | 两数组不等长逐项 NaN → 抛错 |
| weatherChannels | 四通道+holeSeal 耦合 | 四通道钳[0,1] | NaN 通道 → 抛错 |
| recipeSeedDerive | Mulberry32 确定性派生 | 负 seed 按 uint32 回绕 | n=2.5 产 3 个、n 巨值挂死 → n 整数∈[1,1e5] |
| phaseClock | 单相位纯函数，负 t 回绕 | \|t/period\| 极大时双精度相位分辨率退化，须先按周期取模 | period=0 产 NaN、period<0 反向相位冒充 → 抛错 |
| tideHeight | 谐波叠加+导数判涨落憩 | slack 绝对阈 0.01m/h 为 tuned：amp 0.001/1/5m 时 slack 占比实测 100%/1.4%/0.2%，附 rateRatio 相对量供判读 | provenance 任意串透传可冒充 measured → 只认 measured\|model\|decorative；periodH<=0 抛错 |
| loopClosureVerdict | 终帧=重入帧递归比数值叶 | circularKeys 相位键按圆周距（0.999 vs 0.001 距 0.002） | 旧版 end 多键/NaN/嵌套对象/空状态全假 PASS → 键集全等+非有限判 mismatch+空 FAIL |
| spectralBands | 波长错位采样，spread=0 回白 | bands∈[1,1024] | weight 四舍五入致 bands=3/6/7 权重和 0.9999/1.0002/1.0003 能量账不闭 → weight 精确 1/bands，和严格=1 |
| levelSetWidth | 宽度=2·bandHalf/\|grad\| | grad→0 宽度发散是真信号不钳，附 degenerate 标记 | bandHalf<0 产负宽 → 抛错 |
| scaleReveal | 对数变焦 | h1<h0 反向揭示合法 | h0=0/h1<0 产 NaN → 抛错 |
| wavePacket | 到达延迟 r/v，单场多投影 | 衰减律 1/(1+11r) 为 tuned | speed<=0 产 Inf/负延迟、damp<0 时 t=100 amp~2.6e28 → 域收紧抛错 |
| gaitContacts | 距离逆解接触账，时刻量化 dt 网格（误差<dt，不冒充解析解） | 非单调距离不重复发接触（next 只进不退） | 跳变跨 10 步旧版摊到 10 个 dt 伪造时序 → 同采样时刻补齐；dt<=0 死循环、stepLen=0 乱发 → 抛错+步数上限 5e6 |
| layeredShutter | 每层样本数+理由 | — | 空层表真空 PASS、samples=1.5 → FAIL |
| perceptualDeclareVerdict | 六项声明审计 | spectralSpread=0 合法（无色散） | false/'' 只查 null 全假 PASS、provenance 任意串 → 收紧 |

PARTIAL 处置：真独立评审/真 GPU/听感/真实潮汐数据接入仍 UNVERIFIED（保留）；
代码层假 PASS 与 NaN 传播已清。效果层 PARTIAL 不摘。

打磨轮 C（2026-12-22）：`fin` 拒 ±Inf（旧版 phaseClock/tideHeight/
wavePacket 传 Inf 静默产 NaN 且 state/arrived 照常报），声明钳制量
（coverage/spread/u/T）±Inf 仍钳端点；loopClosure tol 非法判 FAIL
（tol=NaN 旧版全 PASS）、数组 vs 同键对象判 mismatch、circularKeys
支持全路径；gait 首采样已走距离不压 t=0 接触簇；declare 0 值判
未声明（spectralSpread=0 除外）；空分潮表抛错不报 slack。
