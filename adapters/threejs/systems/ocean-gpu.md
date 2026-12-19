# ocean-gpu @approx PARTIAL

> 参考实现（可移植）：理论/参数见 spec/water-rendering.md §19，本文件只留 GPU 移植用法与验证记录。
来源: 2026-12-18 深实现轮，ocean-system CPU IFFT 参考实现的 WebGL2 fragment ping-pong 蝶形移植（谱/级联/乘子/泡沫/Jerlov 全部复用 ocean-system 纯函数，不另立海况）；单测 tests/ocean-gpu.test.mjs
精确度: @approx PARTIAL 蝶形/演化/泡沫历史机制成立，已实渲标定（validation/deep-impl-20261218/cloud-ocean，未随包）/未独立盲评

## 分工（去重）
- 本件：开阔海面 GPU 合成（谱演化→蝶形 IFFT→位移/导数/λmin→泡沫历史→顶点位移海面）。
- systems/ocean-system：CPU 参考实现 + 完整光学（径向网格到地平线/空中透视/包络）；本件海面着色为其简化版，数值口径与之逐项对齐。
- systems/water-system：池塘/近岸（本件不重复）。

## 机制
- **管线**（每级联每帧 33 draw @N=128）：谱演化 2 pass（H(k,t)=h0e^{−iωt}+conj(h0(−k))e^{iωt}，8 场乘子打包 2 张 RGBA 复数纹理，每对 A+iB 一次 IFFT 得两实场）→ 行蝶形 7 + 列蝶形 7 pass ×2 纹理（Cooley-Tukey DIT gather 蝶形，位反转折进首 stage fetch，1/N 归一化折进每轴末 stage）→ 合并 2 pass（×N²·(−1)^{x+y} 还原 CPU synth 口径，出 disp=(dx,h,dz,dhx)/deriv=(dhz,λmin,jxx,jxz)）→ 泡沫历史 1 pass（λmin 注入+指数衰减+tent 耗散+漂移平流，手工双线性周期采样）。3 级联共 99 draw（stats.passes 实测）。
- **数值对齐**：h0 生成与 createOceanCascade 同种子同抽样序（createOceanSpectrumH0）；JS 镜像 synthFieldsJS vs CPU 级联 8 场+lMin maxAbs ~1e-15（float64 同数学）；GPU readback vs JS 镜像 relRms 3–4e-4、h maxAbs 7.4e-4 m（disp/deriv HalfFloat 存储主导）；通用蝶形 ifft2ButterflyJS vs ifft2 maxerr 4e-17。
- **泡沫标定**：阈值自动两段——init 时 JS 镜像注入代理场 max_c(1−λmin)×1.03、预热 2.5s 后一次性 GPU 读回全级联泡沫历史，两段均按表面 max 场（着色 foam=max_c、ff=foam×foamGain 的同一口径）二分反解 meanCov=foamVisualCoverage 靶并折 foamGain（foamThresholdForMeanCoverage/foamCoverageEstimate 纯函数核可审计；只取分位数因 smoothstep 带面积积分仍超靶约 2.5×；管线停顿一次，stats.foamCalibrated2 声明；泡沫历史 RT 建时清零，否则首帧读未定义内容使标定逐次漂移）；手填 foamThreshold 则跳过。2026-12-18 修复近景泡沫斑块偏大：旧标定池化级联 texel 分位且未折 gain，实测覆盖 0.139 vs Monahan 物理靶 0.0083（17×），修后命中视觉剂量靶 0.0348 量级（W×4.2，见 ocean-system）；乳化带收窄至 0.6–1.2f0 贴泡沫边缘，lace 加 0.14m 细泡八度（距离淡出），泡沫漂移对齐 ocean-system 的 windSpeed×0.03（旧 wind×1.2 拖长条筏）。
- **纹理格式**：pack 纹理 Float（EXT_color_buffer_float 缺失降 HalfFloat，stats.rtType 声明）+ Nearest（只被 texelFetch 读）；disp/deriv/foam HalfFloat+Linear（表面双线性采样）。
- **海面**：平面网格顶点纹理采样三级联位移（远距淡出），片元导数法线+亚格涟漪、精确 Fresnel、Jerlov 扩散波峰透光、GGX 膝部闪光、泡沫 lace/年龄色/乳化、空中透视。bypass 只平海面（同着色链），setBypass(true,{skipPasses:true}) 可停 pass。
- **实渲教训（勿回退）**：GLSL tanh(k·depth) 大参数在 SwiftShader/ANGLE exp 溢出 NaN，参数钳 20；uniform 必须原地改 .value（THREE 编译时捕获对象引用，替换对象后续 stage 参数不生效）；evolve 不用局部数组动态索引。

## 用法
```js
import { makeOceanGPU } from '.../systems/ocean-gpu.js';
import { SEA_PRESETS } from '.../systems/ocean-system.js';
const ocean = makeOceanGPU(THREE, { sea: SEA_PRESETS.moderate,
  seed: 7, N: 128, lengthScales: [1024, 144, 24],
  sunDir: [0.45, 0.62, -0.64], palette: 0.35 });
scene.add(ocean.mesh);
// 泡沫预热后每帧 update 再主渲染
for (let i = 0; i < 84; i++) ocean.update(renderer, i / 30, 1 / 30, camera);
ocean.update(renderer, t, dt, camera);
renderer.render(scene, camera);
```
返回 {mesh, uniforms, stats, update, cascades, setBypass, readback, dispose}。stats 含 passes/drawsPerCascade/rtType/foamThresholdUsed/foamCalibrated2。readback(renderer,i) 读回 disp/deriv/foam（慢，验证用）。

## 三档参数（spec/perf-tiers.md §4 纪律）
| 档 | N | 级联 | draw/帧 | 适用 |
|---|---|---|---|---|
| low | 64 | 1 | 30 | mobile-low（seg96；edge 保留 89%，近景泡沫/位移损失在简化海面被低估） |
| medium | 128 | 2 | 67 | mobile-mid（seg128） |
| high | 128 | 3 | 99 | desktop 默认上限（seg192）；N256/c3（111 draw）只给桌面特写例外声明 |

pass 数公式（进 draw 预算账，勿漏计）：draw ≈ casc×(2×(2+2·log2N)+1)+1（海面），N128 三级联=99+1。依据（2026-12-18 perf 实测，SwiftShader 比例，真 GPU UNVERIFIED）：N256→128 省 2.3×、MAD 0.002；级联 3→2 draw −33% 但 ms 不变（小 RT pass 便宜、海面片元主导，真 GPU 提交/带宽账不同不可外推，draw 账成立）；N64/c1 省 8.4×。

降级顺序：N→级联数→网格 segments；不降 Fresnel/Jerlov/级联不交带（身份项）。SwiftShader 实渲 3 级联 84 帧预热+定版约 23s（软件渲染含云 pass，非 GPU 帧时间）；真 GPU 帧时间 UNVERIFIED。

失败模式: lengthScales 与场景尺度不配（泡沫 texel=L/N，近景泡沫斑块随级联 texel 变粗，lace 细八度只破边缘不补场分辨率）；手填 foamGain 改动后自动标定已折 gain 不失控，但手填 foamThreshold 时 gain 仍放大覆盖须自算 f0=gain×q；平面网格远边硬切（size/hazeRange 须配，大场景用 ocean-system 径向网格）；dt 大跳变泡沫历史注入突变（固定步预热）；手填 foamThreshold 照搬他机值覆盖率失控（用自动标定）。
诚实边界: 海面着色简化版（无世界锚定包络/年龄色阶梯细化/径向地平线网格）；无岸线/浅水破碎/尾流/喷雾；反射天空梯度 R1；泡沫近景细节受级联 texel 限；真机帧时间 UNVERIFIED。
