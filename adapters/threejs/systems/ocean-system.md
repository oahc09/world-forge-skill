# ocean-system @approx PARTIAL

> 参考实现（可移植）：理论/参数见 spec/water-rendering.md §19，本文件只留 Three.js 用法与验证记录。
来源: 2026-12-17 吸收轮，机制提炼自 owenyuwono/poseidon（MIT）公开原理，原创重写（CPU IFFT 参考实现/谱参数/着色器本包 tuned）；单测 tests/ocean-system.test.mjs
精确度: @approx PARTIAL 谱/泡沫历史/扩散衰减机制成立、数值经验标定，已实渲标定（validation/poseidon-20261217，未随包）；2026-12-18 盲评 moderate 增量不可读后剂量标定（validation/fix-20261218/weather-poseidon），复盲评未做 PARTIAL 不摘

## 分工（去重）
- 本件：开阔海面——FFT 谱合成三级联、双列海况、破碎泡沫历史、波峰透光、海平线。
- systems/water-system：池塘/近岸——深度色、焦散、岸线软边、Snell 窗（本件不重复）。
- helpers/reflector：真平面倒影主体（本件反射为天空梯度 R1，无近景倒影）。

## 机制
- **谱** directionalSpectrum：JONSWAP（α/ωp 由风速+风区导出）×TMA 水深修正×Donelan-Banner 方向扩散（涌浪集中项带通防 corduroy）×尾部滚降带地板（买主导尺度不删毛细涟漪）；风海+涌浪双列，涌浪波长固定、振幅弱耦合本地风速（指数 0.7）；spectrumVariance 数值积分审计 Hs=4σh。
- **级联** cascadePlan：三级联不交波数带，最短波 ≥6 texel、最长波 tile 内重复 ≥4；modeLatticeAudit 查峰值波环模式数（太少=衍射光栅直轨波峰）。
- **位移** createOceanCascade：h0 谱→色散演化→CPU IFFT（打包两实场/次）得位移+导数场；choppinessWeight 四次滚降（雕涌浪不捏涟漪）+ lean 同相分量投影风向（压缩点前移波唇，前脸陡背脸缓，leanCompressionPhase=atan2(lean,chop)）。
- **泡沫历史**：雅可比最小特征值 λmin 注入深度 f=1−λmin（非 det、非高度），指数衰减 τ∝√(L/144)（海水基 3.9s）+ tent 空间耗散 + 漂移半拉格朗日平流；阈值自动标定分位数反解并折 foamGain（着色同单位）；标定靶为视觉剂量 foamVisualCoverage=clamp(W×4.2,0.4%,8.5%)（artistic 声明：moderate 物理 W=0.83% 静帧不可读，视觉靶 3.48%；whitecapCoverage 物理审计不变，stats 双报 whitecapTarget/foamVisualTarget），不照搬他机阈值；foamGain=0 关泡沫并跳过历史更新省成本（默认开，剂量已标定不默认关）；着色含年龄色调阶梯/微起伏/气泡羽流乳化。
- **透光/闪光剂量（盲评修复）**：SSS 加多次散射各向同性地板+噪声破碎（纯 HG 前向瓣在 moderate 机位仅 0.09 不可读，系数 1.9→2.2 软钳防 golden 过曝）；GGX 膝部 3→2.6、Fresnel 地板 0.05→0.09。
- **光学**：Jerlov IOP 扩散衰减 μ=√(3a(a+b(1−g)))（g=0.924）波峰透光三因子（入射 Fresnel×HG 前向瓣×exp(−μd)，薄唇暖/厚基玉绿同指数）；精确介电 Fresnel 双向（Schlick 无临界角）；GGX 膝部闪光（Fresnel 在压缩后）；反射放松封顶+暖色回收；自合成空中透视（目标天空×0.82，海沉于天之下）；世界锚定振幅包络破 tile 重复；径向网格（奇环半扇区错位）到地平线。

## 用法
```js
import { makeOceanSurface, SEA_PRESETS } from '.../systems/ocean-system.js';
const ocean = makeOceanSurface(THREE, { sea: SEA_PRESETS.moderate, seed: 7,
  sunDir: [0.45, 0.62, -0.64], palette: 0.35 });
scene.add(ocean.mesh); // 返回 {mesh,cascades,plan,uniforms,update,stats,dispose}
// 预热泡沫历史（固定步，确定性）后每帧 update(t, dt)
for (let i = 0; i < 90; i++) ocean.update(i / 30, 1 / 30);
ocean.update(t, dt); // stats: sigmaH/theorySigma/foamCoverage/foamThresholdUsed/updateMs
```
三档：N=64（mobile，级联带整体上移、短波靠法线涟漪）/128（默认）/256（desktop，CPU 更新更贵，移植 GPU compute 后再用）；rings/sectors 控网格。降级顺序：N→rings→关泡沫历史预热步数；不降 Fresnel/扩散衰减/级联不交带（身份项）。

失败模式: λ 过大整峰折叠成对称金字塔（先降 λ 再动泡沫阈值）；lean>0.8 前脸整面白毯；foamThreshold 手填照搬他机值覆盖率失控（用自动标定）；tailFloor=0 毛细涟漪删尽成铬镜面；涌浪/风海分离比 <2.4 并成一坨；CPU update 在 N=128 约百毫秒级（实测见 validation），实时帧循环须降 N 或移植 GPU，禁止宣称实时。
诚实边界: CPU IFFT 参考实现非 WebGPU compute（移植路径 spec §19.8）；泡沫破碎纹理为程序噪声非烘焙细胞纹理；无岸线/浅水破碎/尾流/喷雾粒子；反射 R1；真机帧时间 UNVERIFIED。
- 老泡沫色调地板 opt ageToneFloor（默认 0.68，ocean-gpu 0.66 同名）：2026-12-19 rough 机位 0.40–1.0 两轮盲评全平（meanLum Δ≤0.0006），该机位泡沫覆盖太稀、旋钮无杠杆，勿再调此向；真杠杆在覆盖/机位。
