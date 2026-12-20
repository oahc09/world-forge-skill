# audio-scape @approx

> 参考实现（可移植）：理论/参数见 spec/astra-gallery-mechanisms.md §4，本文件只留用法与验证记录。
来源: 2026-12-19 Astra Worlds 画廊提炼（世界 #19 #20 #25 #32 #34 #62 #65 #72 #88 #89，见规格 §1）;
单测 tests/audio-scape.test.mjs（断言数运行取，不存放），独立评审待定，未实渲验证。

## 机制（纯函数核,零依赖）
- **与 swash-audio 的分工**: 彼为「近岸冲流模拟驱动的扇区契约」——sim 状态→8 扇区能量→
  块渲染合成器状态机，边模拟边出声；此为「通用音景合成核」——环境床/垫底/钟声/嗓音/引擎/
  脚步/混响 IR/双耳/混音表/记谱，全部离线一次性生成 Float32Array PCM，无 WebAudio/DOM 依赖，
  node 可单测。共用 swash-audio 的 mulberry32 与 itdSeconds（Woodworth ITD）；
  导出 WAV 与量测复用其 encodeWav/analyzePcm。音频侧 RNG 用独立种子（纪律：音频副作用
  不污染世界模拟）。
- **oscillator/noise**: 四种基本波形（f≥Nyquist 守卫抛错防混叠，saw/tri 与 sine 相位对齐）；
  white 直给 / pink=Kellet 级联一阶（教科书常用近似）/ brown=泄漏积分（防 DC 漂移）。
  失败模式：高 f 低 sr 混叠、brown 无泄漏积分会漂。
- **biquad**: RBJ Audio EQ Cookbook 系数（biquadCoeffs 导出，bandpass 取峰值增益 1 口径，
  peaking 用 A=10^(gainDb/40)）+ 直接 II 型转置逐样本；可选 state={s1,s2} 参数分段块渲染
  （与整段一次滤逐位一致，单测锁定）。输入样本先全验有限（同 convolve/mixStems 口径），
  NaN/Inf 样本抛错且 state 原样未动，不静默毒化后续整段。
  gainDb 域 [-60,60]（第6轮M组:20000 时 A=Inf、系数 Inf/NaN 毒化 state;
  EQ 常规 ±15~24dB,域外抛错不静默钳）;系数有限性兜底（Q 极小 al 溢出同抛）。
- **ambienceBed**: rain=白噪高通+雨滴颗粒；wind=pink 低通+阵风 LFO；underwater=brown 低通；
  sea=brown 低通+涌浪 LFO；stream=白噪带通+咕嘟颗粒。
  RMS 归一 0.16×intensity。失败模式：颗粒密度过高退化成嘶声床。
- **padCluster/bellPartials**: ±cents 失谐正弦簇=缓慢 beating 垫底；钟声=教科书小钟分音列
  （prime/小三度 tierce/五度 quint/八度 nominal 再往上）各自指数衰减叠加，高分音快衰减，4ms 起音防爆音。
- **voiceFormant**: 声门=逐周期抖动锯齿+气息噪声 → 3 并联带通共振峰（F1 权重最强）→ tanh 饱和
  （roughness 调 drive 与抖动幅度）；VOWELS 五元音三共振峰起始带（教科书成人男声量级）。
- **engineTone**: f=idle+挡内进度×span+速度小项，挡宽=speedMax/gears，speed 取模=换挡回绕；
  锯齿×2 微失谐+低八度三角→低通。
- **FOOTSTEPS/footstep**: 七材质表{带通中心/Q/衰减τ/thump 占比}×（噪声→带通→指数衰减+
  低频 thump 正弦）（#65 材质表机制、#72 阻尼正弦+噪声通路）；材质差异全在表里。
- **streetReverbIR/convolve**: 四墙（+可选天花）一阶图像源抽头，延迟=声程/343，
  增益=反射率/(1+d/4)；扩散尾=白噪声×exp(−6.9078·t/T60)（6.9078=ln1000，即 −60dB），
  T60=Sabine 0.161·V/(α·S)。吸收率只进 T60、反射率只进抽头，是早期/晚期解耦的起始带简化。
  convolve 直接卷积，乘积量>2e7 守卫抛错。
- **binauralCues/occlusionModel/applyBinaural**: ITD 复用 swash Woodworth 式（±0.65ms 截断）；
  头影=对侧耳增益降（1−0.45|sinθ|）且低通截止降（×(1−0.75|sinθ|)）；距离低通
  16000/(1+d/10)（空气吸收与远场高频损失的一阶近似）；遮挡=每面墙电平×0.45、低通截止再除
  (1+2.5w)，墙越多越闷越轻。walls>0 即生效（occluded 单独为真=1 面墙，兼容旧调用）；
  walls 须有限 ≥0 否则抛错（与 nav occlusionCutoff 同口径，NaN/负数不再静默钳 0，
  小数 floor）。applyBinaural 的 mono 样本同验有限。
  口径分工：本件 occlusionModel 是渲染低通（d=0、w=1 时 4571Hz），nav occlusionCutoff 是
  AI 听觉判定截止（w=1 时 2160Hz、压得狠），两数差一倍是分工，勿互换。
  applyBinaural=整数样本延迟+每耳单极点低通。
  非 HRTF，前后不可分（同 swash 声明）。
- **MIXER_PRESETS/mixStems/positionalGain**: 六通道×5 时段增益矩阵+solo 直通；混音峰值 >0.95
  整段等比峰值归一到 0.95 防削波（≤0.95 逐位直通）。
  **组合 caveat（第6轮M组）——无限幅契约:限幅只在 mixStems 出口,链尾无保证。**
  有界出口:mixStems≤0.95、peakNorm 家族（pad/bell/voice/engine/footstep/
  renderTrack≤0.85）、ambienceBed 硬钳 0.95、oscillator≤1、envAdsr≤1（乘子）;
  无界环节:noise（pink/brown 未归一）、biquad（peaking 正增益/谐振）、convolve
  （抽头求和,探针峰值 2.7）、applyBinaural（增益可 >1）、streetReverbIR 本身。
  mix→convolve/biquad/binaural 链尾峰值可 >1,送 DAC/编码前宿主须自加
  limiter 或峰值归一,本件不提供链尾限幅。（#88 的
  「时段/场所=一行预设」最小可行形态）；positionalGain=相机 z 的 smoothstep 窗（#32），
  [z0,z1] 平台 1，两侧各半挡宽渐变到 0。
- **parseTrack/renderTrack**: ASCII 记谱——首行 bpm=…；其后每行一小节（等长守卫），token 为
  音名 C4/D#4/bb3（#升 b 降，缺省八度 4），`.` 延续前音，`-` 休止 →{bpm,notes:[{step,midi,steps}]}；
  renderTrack pluck（指数衰减）/pad（淡入淡出）两音色离线渲染，长度=bars×stepsPerBar×步长秒×sr
  精确成立（#62 tracker 表、#89 音序器）。
- **envAdsr**: 线性 A/D/R+平台 S；a+d+r 超过 n 时按比缩；s∈[0,1] 守卫。
  a/d/r×sr 须有限（第6轮M组:a=1e308 旧版段长 Inf、比例 NaN 整段包络 NaN,
  现抛错;段长各有限但和溢出时按最大值归一比例缩,语义不变）。

## 用法
```js
import { ambienceBed, bellPartials, footstep, streetReverbIR, convolve,
  binauralCues, applyBinaural, mixStems, parseTrack, renderTrack, envAdsr }
  from './systems/audio-scape.js';
import { encodeWav } from './systems/swash-audio.js';
const sr = 22050;
const bed = ambienceBed('rain', sr * 8, sr, 7, 0.8);       // 环境床(RMS≈0.13)
const bell = bellPartials(220, null, null, sr * 2, sr);      // 教科书小钟分音列
const { ir, taps, t60 } = streetReverbIR({ width: 8, height: 5, length: 30 },
  { src: [1, 0], listener: [-1, 0], reflectivity: .7, absorption: .3, ceiling: true }, sr);
const wet = convolve(bell.slice(0, sr), ir);               // 小规模直接卷积
const cues = binauralCues(Math.PI / 4, 6);                 // {itdSec, gainL/R, lowpassHzL/R}
const { left, right } = applyBinaural(footstep('gravel', sr, 3), cues, sr);
const wav = encodeWav({ left, right, sampleRate: sr });    // swash-audio 导出 16bit WAV
const track = parseTrack('bpm=96\nC4 . . . E4 . G4 .\nA4 . . - . . . .');
const music = renderTrack(track, { voice: 'pluck', sr, stepsPerBeat: 4 });
// 混音: mixStems({sea: bed, music}, 'dusk'); 引擎/嗓音: engineTone({speed}, n, sr),
// voiceFormant({formants: VOWELS.o, dur: .6, sr})
```

## 验证记录
- 单测覆盖: 振荡器频谱峰/谐波/守卫；噪声确定性+brown 低频能量占比>white（一阶低通能量比）；
  biquad DC 增益=1、Nyquist 正弦显著衰减、带通中心选择性、块渲染=整段（逐位）、非法 type/f0/Q
  抛错；环境床谱质心序 underwater<rain、五床 RMS∈(0,.5)、确定性；pad 有界+确定性；bell 主峰=f0
  （粗 DFT）+后半 RMS<前半；voiceFormant 在 f1/f2 附近（saw 谐波栅格上）有谱峰+确定性+VOWELS
  形状守卫；engineTone 挡内过零率随 speed 单调、换挡回绕回落、跨 sr 频率一致；footstep 短（0.16s）
  +尾段 RMS 小+质心 gravel>grass+确定性+种子区分；streetReverbIR 抽头延迟=声程/343（±1 样本）、
  街道越宽首回声越迟、天花抽头、IR 双阈斜率反演 T60 与 Sabine 值差<35%、尾段能量分段单调、
  convolve δ 恒等+规模守卫；binaural ITD 零点/±0.65ms 界/侧向翻转符号/对侧耳更暗更闷、
  脉冲延迟落位（±1 样本）；遮挡墙数↔截止与增益单调、距离↔增益单调；mixStems solo 直通逐位、
  预设增益∈[0,1]、加权和、未知预设/通道抛错；positionalGain 窗单调+端点；parseTrack 音名↔midi
  往返、`.` 延续计 steps、`-` 休止、坏 token/不等长小节/坏 bpm 抛错；renderTrack 长度公式精确、
  音符时域跨度、确定性、坏 voice 抛错；ADSR 峰值=1、平台=s、尾部归零、跨 sr 平台一致；
  encodeWav（RIFF/采样率）→analyzePcm 解码回读 RMS 一致。
- 守卫补强(2026-12-19 第1轮B组,探针复现后修):非有限参数(NaN/Infinity)一律抛错而非静默
  产 NaN PCM——oscillator phase/n、noise rng 返回值、biquad Q/gainDb/state、ambienceBed
  intensity 与 sr≤2×床 f0、padCluster 失谐越 Nyquist、bellPartials 负 ratio、voiceFormant
  roughness/breath 与 formant=0、engineTone idle/span、footstep sr≤2×材质 f0 与原型链材质名、
  streetReverbIR src/listener、convolve 非有限样本、distance/occlusion/binaural dist=Infinity、
  applyBinaural 负截止(单极点发散)、mixStems 原型链预设名/空 stems/NaN stem、renderTrack
  bpm、envAdsr a/d/r。解析真值新增:biquad |H| LP DC=1/Nyquist=0、HP DC=0、BP 中心=1、
  peaking 中心=10^(dB/20)(系数传递函数独立计算);oscillator RMS sine=1/√2、square=1。
  听感仍 UNVERIFIED,PARTIAL 不变。
- 第4轮J组回归（模糊探针）: biquad/applyBinaural 非有限样本抛错且 biquad state 未动；
  occlusionModel/binauralCues walls=NaN/负/Inf/字符串抛错、小数 floor（nav 口径统一）。
  听感仍 UNVERIFIED,PARTIAL 不变。
- 四类通用覆盖: 确定性（噪声/床/脚步/嗓音/IR 尾，同种子逐位）；步长/帧率无关（biquad 块渲染=
  整段逐位、engineTone 与 ADSR 跨采样率不变量）；守卫（类型/范围/规模，均抛错）；数学不变量
  （DC 增益、ITD 上界、Sabine T60、单调性、记谱往返、长度公式）。
- 失败模式: 低 sr 测试（8k）下 >3.6kHz 的参数被 Nyquist 截断属预期（bellPartials 高分音自动跳过）；
  卷积规模爆炸靠守卫拦截；混响尾统计涨落使 T60 反演有约 ±7% 块抖动（容差 35% 内）；
  Float32 输出与十进制期望比较需 ≥1e-6 容差。
- A线客观量测(2026-12-19,探针 validation/upgrade-20261219/A/probe-audio.mjs,回归入 tests):
  FFT 谐波结构 saw=1/k、square 奇次 1/k、triangle 奇次 1/k²(误差<0.001);噪声谱斜率
  white -0.02/pink -3.04(理论-3.01)/brown -6.00 dB/oct;biquad 扫频稳态增益与系数解析
  |H(e^jw)| 24 点全差<0.001dB,LP/HP 在 f0 处 -3.012dB、BP 中心 0dB、peaking 中心 +6.00dB;
  钟分音 FFT 峰 220/264/331/439/551/659Hz=220×[1,1.2,1.5,2,2.5,3];五床 RMS 皆 -15.92dBFS
  (=0.16),谱质心 rain 12156/stream 3862/wind 121/underwater 48/sea 44Hz;混音六预设峰值
  ≤-0.45dBFS,K 加权响度近似(无门控)-21.3..-11.9 LUFS,storm 最响。遮挡低通截止修复:
  applyBinaural 单极点改 -3dB 精确解系数(旧 exp 系数 fc=16k@48k 实测截止 23.9k=声称×1.49),
  修后 walls0-3×dist0/5/20 十二点实测/声称比全 1.000。听感仍 UNVERIFIED,PARTIAL 不变。
- UNVERIFIED（无真人听测，全部只有信号统计证据，无任何听测）: 一切「像不像」——雨/风/水下/海/
  溪环境床的听感、钟与垫底的音色、嗓音元音可懂度、引擎换挡感、七种脚步材质差、混响空间感、
  双耳方向感。具体未验参数（皆为起始带 tuned/estimated）: Kellet pink 系数、环境床颗粒密度与
  LFO 深度、共振峰 Q=[6,8,10] 与 F1/F2/F3 权重、抖动幅度 0.15、引擎速度项 0.7、七材质脚步表、
  混响尾幅度 0.45 与 d0=4m、头影 0.45/0.75/0.08、遮挡 0.45/墙与截止 /(1+2.5w)、距离低通 16000/(1+d/10)、
  ITD 0.65ms 截断、混音矩阵全部增益、VOWELS 表数值。另: applyBinaural 用整数样本延迟（亚样本
  ITD 未插值）；streetReverbIR 的 reflectivity/absorption 各管早期/晚期是简化；VOWELS 为教科书
  成人男声量级，女声/童声需另行移调共振峰。
