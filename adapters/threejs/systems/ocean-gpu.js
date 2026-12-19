// systems/ocean-gpu @approx PARTIAL — 海洋 GPU IFFT 生成件
// (补 systems/ocean-system 的诚实边界「CPU IFFT 参考实现,GPU
// compute 为移植路径」:本件即 WebGL2 fragment ping-pong 蝶形
// 移植,谱形/级联/choppiness+lean/λmin 泡沫历史/Jerlov 全部
// 复用 ocean-system 的纯函数与参数,不另立海况模型)。
// 链路(每级联每帧):谱演化 pass(H(k,t)=h0e^{-iωt}+conj(h0(-k))
// e^{iωt},8 个场乘子打包成 2 张 RGBA 复数纹理)→ 行蝶形
// log2N pass → 列蝶形 log2N pass(Cooley-Tukey DIT gather 蝶形,
// 位反转折进首 stage 的 fetch,不单独占 pass;1/N 归一化折进
// 每轴末 stage)→ 合并 pass(×N²·(-1)^{x+y} 还原 CPU synth
// 口径,出位移/导数/λmin 两张纹理)→ 泡沫历史 pass(λmin 注入
// +指数衰减+tent 耗散+漂移平流,ping-pong)→ 海面网格顶点
// 纹理采样位移、片元导数法线着色。
// 数值口径与 CPU 版逐项对齐:h0 生成同种子同抽样序(见
// createOceanSpectrumH0),JS 镜像 synthFieldsJS 与
// createOceanCascade.fields 对照、GPU readback 与 JS 镜像对照,
// 误差量级见 .md 与 validation。Float RT 不可渲染时降 HalfFloat
// 并在 stats.rtType 声明(精度随之降,不冒充)。
// 诚实边界:海面着色为 ocean-system 光学的简化版(精确 Fresnel/
// Jerlov 波峰透光/GGX 闪光/泡沫破碎保留,空中透视/包络/年龄色
// 阶梯从简);平面网格非径向到地平线(远边靠雾化,大场景仍
// ocean-system 径向网格或宿主自备);真 GPU 帧时间 UNVERIFIED
// (SwiftShader 小分辨率实渲+pass 计数见 validation)。
// 泡沫尺度修复(2026-12-18 实渲:近景大片米色斑块):旧标定有
// 三处口径错位——(1)着色 ff=foam×foamGain(1.5)而标定分位数
// 未折 gain,有效阈值低 1.5 倍;(2)分位数池化前两级联 texel,
// 而表面取各级联 max 且级联面积不等,池化分位≠表面覆盖;
// (3)乳化带 smoothstep(0.3f0,1.8f0) 覆盖半个海面。实测旧
// meanCov 0.139 vs Monahan 物理靶 0.0083(17×)。现标定按
// 表面 max 场二分反解 meanCov=靶并折 gain
// (foamThresholdForMeanCoverage;只取分位数仍差 2.5×,因
// cov 是 smoothstep 带面积积分而泡沫场呈平台分布),乳化带
// 收窄贴泡沫,漂移对齐 ocean-system 的 windSpeed×0.03
// (旧 wind×1.2 拖出长条筏)。2026-12-18 盲评剂量修复:
// 标定靶改 foamVisualCoverage(物理 W×4.2 钳制,见
// ocean-system),ocean-system 同步折 gain 标定。
import { SEA_PRESETS, cascadePlan, choppinessWeight,
  directionalSpectrum, oceanOmega, oceanOmegaDeriv, oceanRng,
  foamTauForCascade, diffusionAttenuation, foamVisualCoverage }
  from './ocean-system.js';

export const OCEAN_GPU_FIELDS =
  ['h', 'dx', 'dz', 'dhx', 'dhz', 'jxx', 'jxz', 'jzz'];

// ---------- h0 谱生成(与 createOceanCascade 同种子同序) ----------
function gaussPair(rng) {
  const u = Math.max(rng(), 1e-12), v = rng();
  const r = Math.sqrt(-2 * Math.log(u));
  return [r * Math.cos(2 * Math.PI * v), r * Math.sin(2 * Math.PI * v)];
}
export function createOceanSpectrumH0({ N = 128, lengthScale = 144,
    band, sea = SEA_PRESETS.moderate, seed = 7, depth = 500,
    g = 9.81 } = {}) {
  const L = lengthScale, dk = 2 * Math.PI / L;
  const trains = [sea,
    { ...sea.swell, swellAmt: 0.88, spreadBlend: 0.96,
      shortFade: 2.2, tailFalloff: 1.6, tailFloor: 0.16,
      scale: (sea.swell.scale ?? 0.34) *
        Math.pow(Math.min(1.7, Math.max(0.35, sea.windSpeed / 10.5)),
          0.7) }];
  const windRad = (sea.windDirDeg ?? 0) * Math.PI / 180;
  const rng = oceanRng(seed * 7919 + Math.round(L));
  const h0re = new Float64Array(N * N), h0im = new Float64Array(N * N);
  let variance = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const kx = (x - N / 2) * dk, kz = (y - N / 2) * dk;
    const k = Math.hypot(kx, kz);
    if (k < band.kLow || k > band.kHigh || k < 1e-9) continue;
    const theta = Math.atan2(kz, kx);
    const w = oceanOmega(Math.max(k, 1e-6), depth, g);
    let S = 0;
    for (const t of trains) S += directionalSpectrum(w, theta, t, depth, g);
    const Sk = S * oceanOmegaDeriv(k, depth, g) / k;
    const modeVar = Sk * dk * dk;
    variance += modeVar;
    const c = Math.sqrt(modeVar) / 2;
    const [gr, gi] = gaussPair(rng);
    h0re[i] = gr * c; h0im[i] = gi * c;
  }
  return { N, lengthScale: L, band, h0re, h0im, variance,
    wind: [Math.cos(windRad), Math.sin(windRad)] };
}

// ---------- 场乘子(与 CPU synth 同公式,GLSL 镜像) ----------
// 返回 8 个复乘子,序同 OCEAN_GPU_FIELDS;打包对 (h,dx)(dz,dhx)
// (dhz,jxx)(jxz,jzz):每对 A+iB 一次 IFFT 得两实场。
export function oceanFieldMultipliers(kx, kz, { lambda = 2.0,
    lean = 0.55, wind = [1, 0], chopKnee = 0.30,
    chopFloor = 0.18 } = {}) {
  const k = Math.hypot(kx, kz);
  if (k < 1e-9) return OCEAN_GPU_FIELDS.map((_, i) =>
    i === 0 ? [1, 0] : [0, 0]);
  const chop = choppinessWeight(k, chopKnee, chopFloor);
  const leanP = lean * chop * (kx * wind[0] + kz * wind[1]) / k;
  const disp = comp => {
    const kh = (comp === 0 ? kx : kz) / k;
    return [kh * leanP * lambda, kh * chop * lambda];
  };
  const deriv = (m, axis) => {
    const kk = axis === 0 ? kx : kz;
    return [-kk * m[1], kk * m[0]]; // i·k·m
  };
  const dx = disp(0), dz = disp(1);
  return [[1, 0], dx, dz, [0, kx], [0, kz],
    deriv(dx, 0), deriv(dz, 0), deriv(dz, 1)];
}
// 谱演化:H(k,t)=h0(k)e^{-iωt}+conj(h0(-k))e^{iωt}
export function evolveSpectrumJS(h0, { depth = 500, g = 9.81 } = {}, t) {
  const { N, lengthScale: L, h0re, h0im } = h0;
  const dk = 2 * Math.PI / L;
  const Hre = new Float64Array(N * N), Him = new Float64Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const ic = ((N - y) % N) * N + ((N - x) % N);
    const k = Math.hypot((x - N / 2) * dk, (y - N / 2) * dk);
    const ph = oceanOmega(Math.max(k, 1e-6), depth, g) * t;
    const c = Math.cos(ph), s = Math.sin(ph);
    Hre[i] = (h0re[i] * c + h0im[i] * s) + (h0re[ic] * c + h0im[ic] * s);
    Him[i] = (h0im[i] * c - h0re[i] * s) + (-h0im[ic] * c + h0re[ic] * s);
  }
  return { Hre, Him };
}

// ---------- 蝶形 IFFT(JS 镜像,与 GLSL 同 gather 公式) ----------
export function bitReverseIndex(i, logN) {
  let r = 0;
  for (let b = 0; b < logN; b++) r = (r << 1) | ((i >> b) & 1);
  return r;
}
// data: Float64Array(N*N*4),两复通道 (RG,BA) 同蝶形并行。
// axis 0=行(变 x) 1=列(变 y);stage 0..logN-1,len=2^{stage+1};
// 首 stage fetch 位反转下标(DIT 输入置换折叠);scale 折归一化。
export function butterflyStageJS(data, N, axis, stage, scale = 1) {
  const logN = Math.round(Math.log2(N));
  const len = 2 << stage, half = len >> 1;
  const out = new Float64Array(data.length);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = axis === 0 ? x : y;
    const j = i % len;
    const tw = j < half ? j : j - half;
    const sign = j < half ? 1 : -1;
    let aIdx = j < half ? i : i - half;
    let bIdx = j < half ? i + half : i;
    if (stage === 0) {
      aIdx = bitReverseIndex(aIdx, logN);
      bIdx = bitReverseIndex(bIdx, logN);
    }
    const ang = 2 * Math.PI * tw / len; // 逆变换 +号(同 CPU ifft1d)
    const wr = Math.cos(ang), wi = Math.sin(ang);
    const ax = axis === 0 ? aIdx : x, ay = axis === 0 ? y : aIdx;
    const bx = axis === 0 ? bIdx : x, by = axis === 0 ? y : bIdx;
    const aO = (ay * N + ax) * 4, bO = (by * N + bx) * 4;
    const oO = (y * N + x) * 4;
    for (let ch = 0; ch < 2; ch++) {
      const ar = data[aO + ch * 2], ai = data[aO + ch * 2 + 1];
      const br = data[bO + ch * 2], bi = data[bO + ch * 2 + 1];
      const vr = br * wr - bi * wi, vi = br * wi + bi * wr;
      out[oO + ch * 2] = (ar + sign * vr) * scale;
      out[oO + ch * 2 + 1] = (ai + sign * vi) * scale;
    }
  }
  return out;
}
// 通用 2D IFFT(归一化,同 ocean-system ifft2 口径)走蝶形管线
export function ifft2ButterflyJS(re, im, N) {
  let data = new Float64Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = re[i]; data[i * 4 + 1] = im[i];
  }
  const logN = Math.round(Math.log2(N));
  for (let s = 0; s < logN; s++)
    data = butterflyStageJS(data, N, 0, s, s === logN - 1 ? 1 / N : 1);
  for (let s = 0; s < logN; s++)
    data = butterflyStageJS(data, N, 1, s, s === logN - 1 ? 1 / N : 1);
  const outRe = new Float64Array(N * N), outIm = new Float64Array(N * N);
  for (let i = 0; i < N * N; i++) {
    outRe[i] = data[i * 4]; outIm[i] = data[i * 4 + 1];
  }
  return { re: outRe, im: outIm };
}
// 全场合成 JS 镜像:演化→打包乘子→蝶形→×N²·(-1)^{x+y},
// 输出 fields 同 createOceanCascade.evolve 的 8 场(+lMin)。
export function synthFieldsJS(h0, params = {}, t = 0) {
  const { N, lengthScale: L } = h0;
  const dk = 2 * Math.PI / L;
  const { Hre, Him } = evolveSpectrumJS(h0, params, t);
  const fields = {};
  for (const f of OCEAN_GPU_FIELDS) fields[f] = new Float64Array(N * N);
  const logN = Math.round(Math.log2(N));
  for (let tex = 0; tex < 2; tex++) {
    let data = new Float64Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const kx = (x - N / 2) * dk, kz = (y - N / 2) * dk;
      const mults = oceanFieldMultipliers(kx, kz,
        { wind: h0.wind, ...params });
      for (let ch = 0; ch < 2; ch++) {
        const pair = tex * 2 + ch;
        const A = mults[pair * 2], B = mults[pair * 2 + 1];
        const mr = A[0] - B[1], mi = A[1] + B[0]; // (A+iB)
        data[i * 4 + ch * 2] = mr * Hre[i] - mi * Him[i];
        data[i * 4 + ch * 2 + 1] = mr * Him[i] + mi * Hre[i];
      }
    }
    for (let s = 0; s < logN; s++)
      data = butterflyStageJS(data, N, 0, s, s === logN - 1 ? 1 / N : 1);
    for (let s = 0; s < logN; s++)
      data = butterflyStageJS(data, N, 1, s, s === logN - 1 ? 1 / N : 1);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const scale = N * N * (((x + y) % 2 === 0) ? 1 : -1);
      for (let ch = 0; ch < 2; ch++) {
        const pair = tex * 2 + ch;
        fields[OCEAN_GPU_FIELDS[pair * 2]][i] =
          data[i * 4 + ch * 2] * scale;
        fields[OCEAN_GPU_FIELDS[pair * 2 + 1]][i] =
          data[i * 4 + ch * 2 + 1] * scale;
      }
    }
  }
  fields.jxx = fields.jxx.map(v => v + 1);
  fields.jzz = fields.jzz.map(v => v + 1);
  fields.lMin = new Float64Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const half = (fields.jxx[i] + fields.jzz[i]) / 2;
    const disc = 0.5 * Math.sqrt((fields.jxx[i] - fields.jzz[i]) ** 2 +
      4 * fields.jxz[i] ** 2);
    fields.lMin[i] = half - disc;
  }
  return fields;
}
// 误差审计:两组同名场的最大/均方根误差(check 用)
export function fieldErrorStats(a, b, names = OCEAN_GPU_FIELDS) {
  const out = {};
  for (const name of names) {
    let maxAbs = 0, sumSq = 0, refSq = 0;
    const n = a[name].length;
    for (let i = 0; i < n; i++) {
      const d = a[name][i] - b[name][i];
      maxAbs = Math.max(maxAbs, Math.abs(d));
      sumSq += d * d; refSq += b[name][i] ** 2;
    }
    out[name] = { maxAbs, rms: Math.sqrt(sumSq / n),
      relRms: Math.sqrt(sumSq / Math.max(refSq, 1e-30)) };
  }
  return out;
}

// ---------- 泡沫标定(表面 max 场口径,纯函数核) ----------
// 表面着色 foam=max_c foam_c(xz)、ff=foam×foamGain、覆盖
// cov=smoothstep(0.88f0,1.28f0,ff+(lace-0.5)·0.3f0)^0.8,
// f0=1-foamThreshold。标定须在同一口径反解:在最大级联 extent
// 网格上采样 max 场(双线性周期,同表面纹理采样映射
// uv=xz/L+0.5/N),取 (1-覆盖靶) 分位数 q,令 f0=gain×q。
// fields:[{data,N,lengthScale}],data 为 N×N 标量场(row-major)。
export function sampleFoamField(field, x, z) {
  const { data, N, lengthScale: L } = field;
  const gx = x * N / L, gz = z * N / L; // uv*N-0.5 化简
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const g = (a, b) => data[(((b % N) + N) % N) * N +
    (((a % N) + N) % N)];
  return (g(ix, iz) * (1 - fx) + g(ix + 1, iz) * fx) * (1 - fz) +
    (g(ix, iz + 1) * (1 - fx) + g(ix + 1, iz + 1) * fx) * fz;
}
export function foamSurfaceSamples(fields, grid = 128) {
  const L = Math.max(...fields.map(f => f.lengthScale));
  const out = new Float64Array(grid * grid);
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) {
    const x = (i + 0.5) / grid * L, z = (j + 0.5) / grid * L;
    let m = -Infinity;
    for (const f of fields) m = Math.max(m, sampleFoamField(f, x, z));
    out[j * grid + i] = m;
  }
  return out;
}
export function foamMaxFieldQuantile(fields, coverage, grid = 128) {
  const s = [...foamSurfaceSamples(fields, grid)]
    .sort((a, b) => a - b);
  if (!s.length) return 0;
  const idx = Math.min(s.length - 1, Math.max(0,
    Math.floor((1 - coverage) * s.length)));
  return s[idx];
}
// gain 折入:阈值使 f0=gain×q(着色 ff=foam×gain 与 f0 同尺度)
export const foamThresholdFromQuantile = (q, gain = 1.5) =>
  1 - gain * q;
// 覆盖审计:给定阈值/gain 的表面 meanCov 与 cov>0.5 占比
// (lace 取均值 0.5,即无破碎项;实渲 lace 只在边缘再分配)
export function foamCoverageEstimate(fields, threshold,
    gain = 1.5, grid = 128) {
  const f0 = Math.max(1 - threshold, 0.02);
  const s = foamSurfaceSamples(fields, grid);
  let sum = 0, hit = 0;
  for (const foam of s) {
    const t = Math.min(1, Math.max(0,
      (foam * gain - f0 * 0.88) / (f0 * 0.40)));
    const cov = Math.pow(t * t * (3 - 2 * t), 0.8);
    sum += cov; if (cov > 0.5) hit++;
  }
  return { meanCov: sum / s.length, fracGtHalf: hit / s.length, f0 };
}
// 标定正解:二分反解 f0 使 meanCov(f0)=覆盖靶。只取分位数
// 不够——cov 是 smoothstep(0.88f0,1.28f0) 的面积积分,泡沫
// 场在分位数附近呈平台分布时,带内面积数倍于尾部分数
// (实测分位标定 meanCov 0.021 vs 靶 0.0083)。meanCov 对 f0
// 单调递减,二分 48 轮到机器精度量级,一次性成本。
export function foamThresholdForMeanCoverage(fields, coverage,
    gain = 1.5, grid = 128) {
  const s = foamSurfaceSamples(fields, grid);
  const meanCovAt = f0 => {
    let sum = 0;
    for (const foam of s) {
      const t = Math.min(1, Math.max(0,
        (foam * gain - f0 * 0.88) / (f0 * 0.40)));
      sum += Math.pow(t * t * (3 - 2 * t), 0.8);
    }
    return sum / s.length;
  };
  let lo = 1e-4, hi = Math.max(...s) * gain * 2 + 0.02;
  if (meanCovAt(hi) > coverage) return 1 - hi;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (meanCovAt(mid) > coverage) lo = mid; else hi = mid;
  }
  return 1 - (lo + hi) / 2;
}

// ---------- GLSL pass 族(RawShaderMaterial GLSL3) ----------
export const OCEAN_GPU_PASS_VERT = /* glsl */`
precision highp float;
in vec3 position;
out vec2 vUv;
void main(){ vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const OCEAN_GPU_EVOLVE_FRAG = /* glsl */`
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uH0;
uniform int uN, uTexPair;
uniform float uLengthScale, uTime, uDepth, uGravity;
uniform float uLambda, uLean, uChopKnee, uChopFloor;
uniform vec2 uWind;
vec2 cmul(vec2 a, vec2 b){
  return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
float chopWeight(float k){
  float r = k / uChopKnee, r2 = r * r;
  return uChopFloor + (1.0 - uChopFloor) / (r2 * r2 + 1.0);
}
void main(){
  ivec2 tc = ivec2(gl_FragCoord.xy);
  int N = uN;
  float dk = 6.28318530718 / uLengthScale;
  float kx = (float(tc.x) - float(N) * 0.5) * dk;
  float kz = (float(tc.y) - float(N) * 0.5) * dk;
  float k = length(vec2(kx, kz));
  // tanh 参数钳 20:tanh(20)=1-4e-18,而 SwiftShader/ANGLE 的
  // tanh 大参数 exp 溢出出 NaN(实渲定位,勿去掉钳制)
  float omega = sqrt(uGravity * max(k, 1e-6) *
    tanh(min(max(k, 1e-6) * uDepth, 20.0)));
  vec2 h0 = texelFetch(uH0, tc, 0).rg;
  ivec2 tcM = ivec2((N - tc.x) % N, (N - tc.y) % N);
  vec2 h0m = texelFetch(uH0, tcM, 0).rg;
  float ph = omega * uTime, c = cos(ph), s = sin(ph);
  vec2 H = vec2((h0.x*c + h0.y*s) + (h0m.x*c + h0m.y*s),
                (h0.y*c - h0.x*s) + (-h0m.y*c + h0m.x*s));
  // 8 场乘子(同 oceanFieldMultipliers);不用局部数组动态索引
  // (ANGLE/SwiftShader 下读未初始化寄存器出 NaN,实渲教训)
  vec2 dispX = vec2(0.0), dispZ = vec2(0.0);
  if(k >= 1e-9){
    float chop = chopWeight(k);
    float leanP = uLean * chop * (kx*uWind.x + kz*uWind.y) / k;
    dispX = vec2(kx/k * leanP * uLambda, kx/k * chop * uLambda);
    dispZ = vec2(kz/k * leanP * uLambda, kz/k * chop * uLambda);
  }
  vec4 outv;
  for(int ch = 0; ch < 2; ch++){
    int pair = uTexPair * 2 + ch;
    vec2 A = vec2(0.0), B = vec2(0.0);
    if(pair == 0){ A = vec2(1.0, 0.0); B = dispX; }
    else if(pair == 1){ A = dispZ; B = vec2(0.0, kx); }
    else if(pair == 2){ A = vec2(0.0, kz);
      B = vec2(-kx*dispX.y, kx*dispX.x); }
    else { A = vec2(-kx*dispZ.y, kx*dispZ.x);
      B = vec2(-kz*dispZ.y, kz*dispZ.x); }
    vec2 m = vec2(A.x - B.y, A.y + B.x);
    vec2 v = cmul(m, H);
    if(ch == 0) outv.rg = v; else outv.ba = v;
  }
  fragColor = outv;
}`;

export const OCEAN_GPU_BUTTERFLY_FRAG = /* glsl */`
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSrc;
uniform int uN, uLogN, uAxis, uStage;
uniform float uScale;
int bitReverse(int i){
  int r = 0;
  for(int b = 0; b < 12; b++){
    if(b >= uLogN) break;
    r = (r << 1) | ((i >> b) & 1);
  }
  return r;
}
void main(){
  ivec2 tc = ivec2(gl_FragCoord.xy);
  int i = (uAxis == 0) ? tc.x : tc.y;
  int len = 2 << uStage;
  int halfLen = len >> 1;
  int j = i % len;
  int tw = (j < halfLen) ? j : j - halfLen;
  float sign = (j < halfLen) ? 1.0 : -1.0;
  int aIdx = (j < halfLen) ? i : i - halfLen;
  int bIdx = (j < halfLen) ? i + halfLen : i;
  if(uStage == 0){ aIdx = bitReverse(aIdx); bIdx = bitReverse(bIdx); }
  ivec2 aTc = (uAxis == 0) ? ivec2(aIdx, tc.y) : ivec2(tc.x, aIdx);
  ivec2 bTc = (uAxis == 0) ? ivec2(bIdx, tc.y) : ivec2(tc.x, bIdx);
  float ang = 6.28318530718 * float(tw) / float(len);
  vec2 w = vec2(cos(ang), sin(ang));
  vec4 a = texelFetch(uSrc, aTc, 0);
  vec4 b = texelFetch(uSrc, bTc, 0);
  vec2 v0 = vec2(b.r*w.x - b.g*w.y, b.r*w.y + b.g*w.x);
  vec2 v1 = vec2(b.b*w.x - b.a*w.y, b.b*w.y + b.a*w.x);
  fragColor = vec4(a.rg + sign * v0, a.ba + sign * v1) * uScale;
}`;

export const OCEAN_GPU_COMBINE_FRAG = /* glsl */`
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex0, uTex1;
uniform int uN, uMode;
void main(){
  ivec2 tc = ivec2(gl_FragCoord.xy);
  float sgn = ((tc.x + tc.y) % 2 == 0) ? 1.0 : -1.0;
  float scale = float(uN * uN) * sgn;
  vec4 t0 = texelFetch(uTex0, tc, 0) * scale; // h,dx,dz,dhx
  vec4 t1 = texelFetch(uTex1, tc, 0) * scale; // dhz,jxx,jxz,jzz
  if(uMode == 0){
    fragColor = vec4(t0.g, t0.r, t0.b, t0.a); // dx,h,dz,dhx
  } else {
    float jxx = t1.g + 1.0, jxz = t1.b, jzz = t1.a + 1.0;
    float halfSum = (jxx + jzz) * 0.5;
    float disc = 0.5 * sqrt((jxx-jzz)*(jxx-jzz) + 4.0*jxz*jxz);
    float lMin = halfSum - disc;
    fragColor = vec4(t1.r, lMin, jxx, jxz); // dhz,lMin,jxx,jxz
  }
}`;

export const OCEAN_GPU_FOAM_FRAG = /* glsl */`
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uFoamPrev, uDeriv;
uniform int uN;
uniform float uDt, uTau, uSpread, uLengthScale;
uniform vec2 uDrift;
float sampleFoam(vec2 uv){
  // 手工双线性(周期),与 CPU updateFoam.sample 同口径
  vec2 g = fract(uv) * float(uN) - 0.5;
  vec2 i0 = floor(g);
  vec2 f = g - i0;
  ivec2 a = ivec2(i0);
  int N = uN;
  float v00 = texelFetch(uFoamPrev,
    ivec2(((a.x % N)+N)%N, ((a.y % N)+N)%N), 0).r;
  float v10 = texelFetch(uFoamPrev,
    ivec2((((a.x+1) % N)+N)%N, ((a.y % N)+N)%N), 0).r;
  float v01 = texelFetch(uFoamPrev,
    ivec2(((a.x % N)+N)%N, (((a.y+1) % N)+N)%N), 0).r;
  float v11 = texelFetch(uFoamPrev,
    ivec2((((a.x+1) % N)+N)%N, (((a.y+1) % N)+N)%N), 0).r;
  return mix(mix(v00, v10, f.x), mix(v01, v11, f.x), f.y);
}
void main(){
  ivec2 tc = ivec2(gl_FragCoord.xy);
  float lMin = texelFetch(uDeriv, tc, 0).g;
  vec2 uv = (vec2(tc) + 0.5) / float(uN) - uDrift * uDt / uLengthScale;
  float tx = 1.0 / float(uN);
  float tent = 0.25 * (sampleFoam(uv + vec2(tx, tx) * 0.5)
    + sampleFoam(uv + vec2(-tx, tx) * 0.5)
    + sampleFoam(uv + vec2(tx, -tx) * 0.5)
    + sampleFoam(uv + vec2(-tx, -tx) * 0.5));
  float fPrev = sampleFoam(uv);
  float blurW = min(uDt * uSpread, 0.30);
  float mixed = fPrev + (tent - fPrev) * blurW;
  float tauEff = max(min(uTau, uDt * 1500.0), 1e-3);
  float decayed = mixed * exp(-uDt / tauEff);
  float injected = min((1.0 - lMin) * 1.03, 8.0);
  fragColor = vec4(max(max(injected, decayed), 0.0), 0.0, 0.0, 1.0);
}`;

// 海面着色:ocean-system 光学简化版(见文件头诚实边界)
export const OCEAN_GPU_SURFACE_VERT = /* glsl */`
precision highp float;
in vec3 position;
uniform mat4 modelViewMatrix, projectionMatrix;
uniform sampler2D uDisp0, uDisp1, uDisp2;
uniform vec3 uLengthScales;
uniform float uTexelOffset, uBypass, uFadeDistance;
out vec3 vWorld;
out float vHeight;
vec3 sampleDisp(sampler2D tex, float L, vec2 xz){
  return texture(tex, xz / L + uTexelOffset).rgb;
}
void main(){
  vec3 pos = position;
  float fade = 1.0 - smoothstep(uFadeDistance * 0.55,
    uFadeDistance, length(pos.xz));
  vec3 d = vec3(0.0);
  if(uBypass < 0.5){
    d += sampleDisp(uDisp0, uLengthScales.x, pos.xz);
    if(uLengthScales.y > 0.0)
      d += sampleDisp(uDisp1, uLengthScales.y, pos.xz);
    if(uLengthScales.z > 0.0)
      d += sampleDisp(uDisp2, uLengthScales.z, pos.xz);
    d *= fade;
  }
  pos += d;
  vWorld = pos;
  vHeight = d.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}`;

export const OCEAN_GPU_SURFACE_FRAG = /* glsl */`
precision highp float;
in vec3 vWorld;
in float vHeight;
out vec4 fragColor;
uniform vec3 uCamPos, uSunDir, uSunColor;
uniform vec3 uSkyHorizon, uSkyZenith, uMu;
uniform sampler2D uDisp0, uDisp1, uDisp2;
uniform sampler2D uDeriv0, uDeriv1, uDeriv2;
uniform sampler2D uFoam0, uFoam1, uFoam2;
uniform vec3 uLengthScales;
uniform float uTexelOffset, uBypass, uTime, uFoamThreshold;
uniform float uHazeRange, uPalette, uFoamGain, uAgeToneFloor;
float hash21(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i+vec2(1,0)), f.x),
             mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), f.x), f.y);
}
float fbm2(vec2 p){
  return vnoise(p)*0.55 + vnoise(p*2.17)*0.28 + vnoise(p*4.53)*0.17;
}
float fresnelExact(float cosI, float eta){
  float ci = abs(cosI);
  float k = 1.0 - eta*eta*(1.0-ci*ci);
  float ct = sqrt(max(k, 0.0));
  float rs = (eta*ci-ct)/max(eta*ci+ct, 1e-5);
  float rp = (eta*ct-ci)/max(eta*ct+ci, 1e-5);
  return 0.5*(rs*rs+rp*rp);
}
vec3 skyGrad(vec3 d){
  return mix(uSkyHorizon, uSkyZenith,
    pow(clamp(d.y, 0.0, 1.0), 0.55));
}
void main(){
  vec2 xz = vWorld.xz;
  float dhx = 0.0, dhz = 0.0, foam = 0.0;
  if(uBypass < 0.5){
    vec4 dv0 = texture(uDeriv0, xz/uLengthScales.x + uTexelOffset);
    dhx += texture(uDisp0, xz/uLengthScales.x + uTexelOffset).a;
    dhz += dv0.r;
    foam = max(foam, texture(uFoam0,
      xz/uLengthScales.x + uTexelOffset).r);
    if(uLengthScales.y > 0.0){
      vec4 dv1 = texture(uDeriv1, xz/uLengthScales.y + uTexelOffset);
      dhx += texture(uDisp1, xz/uLengthScales.y + uTexelOffset).a;
      dhz += dv1.r;
      foam = max(foam, texture(uFoam1,
        xz/uLengthScales.y + uTexelOffset).r);
    }
    if(uLengthScales.z > 0.0){
      vec4 dv2 = texture(uDeriv2, xz/uLengthScales.z + uTexelOffset);
      dhx += texture(uDisp2, xz/uLengthScales.z + uTexelOffset).a;
      dhz += dv2.r;
      foam = max(foam, texture(uFoam2,
        xz/uLengthScales.z + uTexelOffset).r);
    }
  }
  vec3 V = normalize(uCamPos - vWorld);
  float dist = length(uCamPos - vWorld);
  // 亚格涟漪法线,随距离淡出
  float rippleFade = exp(-dist / 260.0);
  vec2 rip = vec2(vnoise(xz*1.7 + uTime*0.7),
                  vnoise(xz*1.7 + 31.7 - uTime*0.6)) - 0.5;
  vec3 N = normalize(vec3(-dhx - rip.x*0.14*rippleFade, 1.0,
                          -dhz - rip.y*0.14*rippleFade));
  float cosV = max(dot(N, V), 0.0);
  float F = fresnelExact(cosV, 1.0/1.34);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 refl = skyGrad(R);
  // 水体色:palette 沿岸绿→开阔蓝;Jerlov 扩散衰减波峰透光
  vec3 deep = mix(vec3(0.015,0.10,0.085), vec3(0.008,0.045,0.10),
    uPalette);
  float cosSV = dot(normalize(vec3(uSunDir.x,0.0,uSunDir.z)),
    normalize(vec3(-V.x,0.0,-V.z)) + vec3(1e-5));
  float crest = clamp(vHeight * 0.55 + 0.25, 0.0, 1.0);
  vec3 sss = uSunColor * exp(-uMu * mix(3.2, 0.7, crest)) *
    pow(max(cosSV, 0.0), 3.0) * crest * 1.7; // 盲评剂量
  vec3 col = mix(deep + sss, refl, clamp(F * 1.15, 0.0, 1.0));
  // GGX 闪光(膝部压缩,同 ocean-system ggxKnee 口径)
  vec3 H = normalize(V + uSunDir);
  float ndh = max(dot(N, H), 0.0);
  float rough = 0.16 + 0.30 * exp(-dist / 500.0);
  float a2 = rough * rough;
  float ggx = a2 / (3.14159265 *
    pow(ndh*ndh*(a2-1.0)+1.0, 2.0) + 1e-6);
  float knee = ggx / (ggx + 2.2) * 4.0;
  col += uSunColor * knee * max(F, 0.12) * max(dot(N, uSunDir), 0.0) * 0.55;
  // 泡沫:历史深度→覆盖,细胞噪声破碎,年龄色调,乳化(同
  // ocean-system 着色口径;单噪声破碎会读作整片地毯)
  float ff = foam * uFoamGain;
  // lace 三八度:1.25m/0.32m 破碎边缘 + 0.14m 细泡纹理(近景
  // 泡沫内部不读作光滑毯;细八度随距离淡出防远景闪烁)
  float laceFine = exp(-dist / 160.0);
  float lace = fbm2(xz*0.80 + vec2(uTime*0.008, -uTime*0.005))*0.50
             + fbm2(xz*3.1)*0.32
             + (fbm2(xz*7.3 + 17.0) - 0.5) * 0.36 * laceFine + 0.09;
  float f0 = max(1.0 - uFoamThreshold, 0.02);
  float cov = pow(smoothstep(f0*0.88, f0*1.28,
    ff + (lace - 0.5) * 0.30 * f0), 0.8);
  // ageTone 底抬高:标定修正后泡沫稀疏,阈值处 ff=f0 的帽须
  // 读作白(旧底 0.52 在大面积覆盖时靠量取胜,稀疏时成灰褐)
  float ageTone = mix(uAgeToneFloor, 1.0, clamp(ff/(2.4*f0), 0.0, 1.0));
  float relief = 1.0 + (lace - 0.5) * 0.45 *
    clamp(uSunDir.y + 0.35, 0.0, 1.0);
  float sunFace = max(dot(N, uSunDir), 0.0);
  vec3 foamCol = vec3(1.02, 1.05, 1.06) * (0.42 + 0.68*sunFace) *
    ageTone * relief * mix(vec3(1.0), uSunColor, 0.35);
  // 乳化只贴泡沫边缘(旧 0.3–1.8f0 带宽覆盖半海面成米色洗)
  float milk = smoothstep(0.6*f0, 1.2*f0, ff) * 0.20;
  col = mix(col, mix(deep, vec3(0.55, 0.72, 0.70), 0.55),
    milk * (1.0 - cov));
  col = mix(col, foamCol, clamp(cov, 0.0, 1.0));
  // 空中透视:目标天空×0.82,海沉于天之下
  float haze = 1.0 - exp(-dist / uHazeRange);
  col = mix(col, skyGrad(normalize(vec3(-V.x, 0.02, -V.z))) * 0.82,
    haze);
  fragColor = vec4(col, 1.0);
}`;

// ---------- Three.js 集成 ----------
// 用法:const ocean=makeOceanGPU(THREE,{sea});scene.add(ocean.mesh);
// 每帧 ocean.update(renderer,t,dt) 后 renderer.render(scene,camera)。
// bypass:海面变平(同着色链),对照帧用;update 仍跑 pass 时
// stats.passes 如实计数,setBypass(true,{skipPasses:true}) 可停 pass。
export function makeOceanGPU(THREE, opts = {}) {
  const { sea = SEA_PRESETS.moderate, seed = 7, N = 128,
    lengthScales = [1024, 144, 24], depth = 500,
    size = 1600, segments = 220, sunDir = [0.45, 0.62, -0.64],
    sunColor = [1.0, 0.92, 0.78], skyHorizon = [0.62, 0.74, 0.88],
    skyZenith = [0.16, 0.34, 0.66], palette = 0.35,
    foamThreshold = null, foamGain = 1.5, foamSpread = 1.3, hazeRange = 9000,
    ageToneFloor = 0.66,
    drift = null } = opts;
  if (lengthScales.length > 3)
    throw new Error('ocean-gpu: at most 3 cascades (shader slots)');
  const logN = Math.round(Math.log2(N));
  if (2 ** logN !== N) throw new Error('ocean-gpu: N must be power of 2');
  const lambda = sea.lambda ?? 2.0, lean = sea.lean ?? 0.55;
  const plan = cascadePlan(lengthScales, N);
  const cascades = plan.map((band, i) => {
    const h0 = createOceanSpectrumH0({ N,
      lengthScale: band.lengthScale, band, sea, seed: seed + i * 131,
      depth });
    return { band, h0, tau: foamTauForCascade(band.lengthScale),
      rts: null, foamFlip: false };
  });
  // 泡沫阈值自动标定一段:注入代理场 max_c(1-λmin)×1.03 的
  // 表面 max 场分位数反解 Monahan 覆盖并折 foamGain(JS 镜像
  // t=0 合成一次,非逐帧 CPU 成本;历史累积后由二次标定修正)
  let foamThresholdUsed = foamThreshold;
  if (foamThresholdUsed == null) {
    const fields = cascades.map(c => {
      const f = synthFieldsJS(c.h0, { lambda, lean }, 0);
      return { data: Float64Array.from(f.lMin,
          v => Math.max(0, (1 - v) * 1.03)),
        N, lengthScale: c.band.lengthScale };
    });
    foamThresholdUsed = foamThresholdForMeanCoverage(fields,
      foamVisualCoverage(sea.windSpeed), foamGain);
  }
  const quadGeo = new THREE.BufferGeometry();
  quadGeo.setAttribute('position', new THREE.BufferAttribute(
    new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const passScene = new THREE.Scene();
  const passCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const passMesh = new THREE.Mesh(quadGeo, null);
  passMesh.frustumCulled = false;
  passScene.add(passMesh);
  const mkMat = frag => new THREE.RawShaderMaterial({
    vertexShader: OCEAN_GPU_PASS_VERT, fragmentShader: frag,
    uniforms: {}, glslVersion: THREE.GLSL3,
    depthTest: false, depthWrite: false });
  const evolveMat = mkMat(OCEAN_GPU_EVOLVE_FRAG);
  const butterflyMat = mkMat(OCEAN_GPU_BUTTERFLY_FRAG);
  const combineMat = mkMat(OCEAN_GPU_COMBINE_FRAG);
  const foamMat = mkMat(OCEAN_GPU_FOAM_FRAG);
  // 必须原地改 .value:THREE 编译时捕获 uniform 对象引用,
  // 替换对象后后续 stage 参数不生效(实渲 NaN 教训,勿回退)
  const setU = (mat, obj) => {
    for (const [k, v] of Object.entries(obj)) {
      if (mat.uniforms[k]) mat.uniforms[k].value = v;
      else mat.uniforms[k] = { value: v };
    }
  };
  let rtType = null, bypass = false, skipPasses = false;
  let warmTime = 0, foamCalibrated2 = foamThreshold != null;
  const stats = { passes: 0, drawsPerCascade: 0, rtType: 'uninit',
    N, cascades: cascades.length, bypass: false, time: 0,
    foamThresholdUsed };
  function ensureRTs(renderer) {
    if (rtType) return;
    const floatOk = renderer.extensions?.has('EXT_color_buffer_float');
    rtType = floatOk ? THREE.FloatType : THREE.HalfFloatType;
    stats.rtType = floatOk ? 'float' : 'half';
    // pack 纹理只被 texelFetch 读:Nearest(避 Float 线性过滤
    // 扩展缺失致纹理不完整);disp/deriv/foam 被表面双线性采样:
    // HalfFloat(线性过滤通用支持,场值量级半浮点足够)
    const mkRT = (wrap = THREE.ClampToEdgeWrapping,
        type = rtType, filter = THREE.NearestFilter) =>
      new THREE.WebGLRenderTarget(N, N, { type,
        format: THREE.RGBAFormat, minFilter: filter,
        magFilter: filter, wrapS: wrap, wrapT: wrap,
        depthBuffer: false, stencilBuffer: false });
    const mkSampleRT = () => mkRT(THREE.RepeatWrapping,
      THREE.HalfFloatType, THREE.LinearFilter);
    for (const c of cascades) {
      const h0data = new Float32Array(N * N * 4);
      for (let i = 0; i < N * N; i++) {
        h0data[i * 4] = c.h0.h0re[i];
        h0data[i * 4 + 1] = c.h0.h0im[i];
      }
      const h0tex = new THREE.DataTexture(h0data, N, N,
        THREE.RGBAFormat, THREE.FloatType);
      h0tex.minFilter = h0tex.magFilter = THREE.NearestFilter;
      h0tex.needsUpdate = true;
      c.rts = { h0tex,
        // 两打包纹理各一对 ping-pong(蝶形),采样纹理开 Repeat
        pack: [[mkRT(), mkRT()], [mkRT(), mkRT()]],
        disp: mkSampleRT(),
        deriv: mkSampleRT(),
        foam: [mkSampleRT(), mkSampleRT()] };
    }
    // 泡沫历史 RT 必须清零:ping-pong 首帧读 foamPrev,未清
    // RT 内容未定义→泡沫初值/二次标定分位数逐次运行漂移
    // (实测同场景 threshold 0.593 vs 0.639,覆盖 0.007 vs
    // 0.021)。disp/deriv/pack 每帧全覆盖写,不需清。
    const prevTarget = renderer.getRenderTarget();
    const prevClear = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    for (const c of cascades) for (const rt of c.rts.foam) {
      renderer.setRenderTarget(rt);
      renderer.clear(true, false, false);
    }
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.setRenderTarget(prevTarget);
    bindSurfaceTextures();
  }
  const muClear = diffusionAttenuation('1C');
  const muTurbid = diffusionAttenuation('3C');
  const mu = muClear.map((v, i) => v + (muTurbid[i] - v) * (1 - palette));
  const surfUniforms = {
    uDisp0: { value: null }, uDisp1: { value: null },
    uDisp2: { value: null },
    uDeriv0: { value: null }, uDeriv1: { value: null },
    uDeriv2: { value: null },
    uFoam0: { value: null }, uFoam1: { value: null },
    uFoam2: { value: null },
    uLengthScales: { value: new THREE.Vector3(
      lengthScales[0] ?? 0, lengthScales[1] ?? 0, lengthScales[2] ?? 0) },
    uTexelOffset: { value: 0.5 / N },
    uBypass: { value: 0 }, uTime: { value: 0 },
    uFadeDistance: { value: size * 0.5 },
    uCamPos: { value: new THREE.Vector3() },
    uSunDir: { value: new THREE.Vector3(...sunDir).normalize() },
    uSunColor: { value: new THREE.Vector3(...sunColor) },
    uSkyHorizon: { value: new THREE.Vector3(...skyHorizon) },
    uSkyZenith: { value: new THREE.Vector3(...skyZenith) },
    uMu: { value: new THREE.Vector3(...mu) },
    uFoamThreshold: { value: foamThresholdUsed },
    uFoamGain: { value: foamGain },
    uAgeToneFloor: { value: ageToneFloor },
    uHazeRange: { value: hazeRange }, uPalette: { value: palette },
  };
  function bindSurfaceTextures() {
    cascades.forEach((c, i) => {
      surfUniforms[`uDisp${i}`].value = c.rts.disp.texture;
      surfUniforms[`uDeriv${i}`].value = c.rts.deriv.texture;
      surfUniforms[`uFoam${i}`].value =
        c.rts.foam[c.foamFlip ? 1 : 0].texture;
    });
    for (let i = cascades.length; i < 3; i++) {
      surfUniforms[`uDisp${i}`].value = cascades[0].rts.disp.texture;
      surfUniforms[`uDeriv${i}`].value = cascades[0].rts.deriv.texture;
      surfUniforms[`uFoam${i}`].value = cascades[0].rts.foam[0].texture;
    }
  }
  // 平面网格(XZ),顶点位移在 shader
  const seg = segments, vcount = (seg + 1) * (seg + 1);
  const pos = new Float32Array(vcount * 3);
  for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) {
    const v = j * (seg + 1) + i;
    pos[v * 3] = (i / seg - 0.5) * size;
    pos[v * 3 + 2] = (j / seg - 0.5) * size;
  }
  const idx = [];
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), size);
  const surfMat = new THREE.RawShaderMaterial({
    vertexShader: OCEAN_GPU_SURFACE_VERT,
    fragmentShader: OCEAN_GPU_SURFACE_FRAG,
    uniforms: surfUniforms, glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, surfMat);
  mesh.frustumCulled = false;

  function runPass(renderer, mat, target) {
    passMesh.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(passScene, passCam);
    stats.passes++;
  }
  function update(renderer, t, dt = 1 / 30, camera = null) {
    ensureRTs(renderer);
    stats.passes = 0; stats.time = t; stats.bypass = bypass;
    surfUniforms.uTime.value = t;
    surfUniforms.uBypass.value = bypass ? 1 : 0;
    if (camera) surfUniforms.uCamPos.value.copy(camera.position);
    if (skipPasses) { stats.drawsPerCascade = 0; return stats; }
    const prevTarget = renderer.getRenderTarget();
    // 漂移对齐 ocean-system 口径 windSpeed×0.03(表面漂流约
    // 风速 3%);旧 wind×1.2 在 moderate 下快 4.2 倍,泡沫被
    // 拖成长条筏(近景斑块偏大的一因)
    const driftVec = drift ?? [cascades[0].h0.wind[0] *
        sea.windSpeed * 0.03,
      cascades[0].h0.wind[1] * sea.windSpeed * 0.03];
    for (const c of cascades) {
      const L = c.band.lengthScale;
      const finals = [];
      for (let tex = 0; tex < 2; tex++) {
        setU(evolveMat, { uH0: c.rts.h0tex, uN: N, uTexPair: tex,
          uLengthScale: L, uTime: t, uDepth: depth, uGravity: 9.81,
          uLambda: lambda, uLean: lean, uChopKnee: 0.30,
          uChopFloor: 0.18,
          uWind: new THREE.Vector2(...c.h0.wind) });
        let src = c.rts.pack[tex][0], dst = c.rts.pack[tex][1];
        runPass(renderer, evolveMat, src);
        for (let axis = 0; axis < 2; axis++) {
          for (let s = 0; s < logN; s++) {
            setU(butterflyMat, { uSrc: src.texture, uN: N,
              uLogN: logN, uAxis: axis, uStage: s,
              uScale: s === logN - 1 ? 1 / N : 1 });
            runPass(renderer, butterflyMat, dst);
            [src, dst] = [dst, src];
          }
        }
        finals.push(src);
      }
      for (let mode = 0; mode < 2; mode++) {
        setU(combineMat, { uTex0: finals[0].texture,
          uTex1: finals[1].texture, uN: N, uMode: mode });
        runPass(renderer, combineMat,
          mode === 0 ? c.rts.disp : c.rts.deriv);
      }
      const foamSrc = c.rts.foam[c.foamFlip ? 1 : 0];
      const foamDst = c.rts.foam[c.foamFlip ? 0 : 1];
      if (dt > 0) {
        setU(foamMat, { uFoamPrev: foamSrc.texture,
          uDeriv: c.rts.deriv.texture, uN: N, uDt: dt, uTau: c.tau,
          uSpread: foamSpread, uLengthScale: L,
          uDrift: new THREE.Vector2(...driftVec) });
        runPass(renderer, foamMat, foamDst);
        c.foamFlip = !c.foamFlip;
      }
    }
    // 二次标定:瞬时注入阈值经历史累积覆盖超靶,预热 2.5s 后
    // 按表面 max 场(全级联)分位数反解并折 foamGain,使覆盖
    // 命中 Monahan;一次性 GPU 读回(管线停顿一次,stats 声明)
    if (dt > 0) warmTime += dt;
    if (!foamCalibrated2 && warmTime > 2.5) {
      const fields = cascades.map(c => {
        const raw = new Uint16Array(N * N * 4);
        renderer.readRenderTargetPixels(
          c.rts.foam[c.foamFlip ? 1 : 0], 0, 0, N, N, raw);
        const data = new Float64Array(N * N);
        for (let i = 0; i < N * N; i++) {
          const h = raw[i * 4], exp = (h >> 10) & 0x1f,
            frac = h & 0x3ff;
          data[i] = exp === 0 ? frac / 1024 * 2 ** -14
            : (1 + frac / 1024) * 2 ** (exp - 15);
        }
        return { data, N, lengthScale: c.band.lengthScale };
      });
      const q = foamMaxFieldQuantile(fields,
        foamVisualCoverage(sea.windSpeed));
      foamThresholdUsed = foamThresholdForMeanCoverage(fields,
        foamVisualCoverage(sea.windSpeed), foamGain);
      surfUniforms.uFoamThreshold.value = foamThresholdUsed;
      stats.foamThresholdUsed = foamThresholdUsed;
      stats.foamQuantileUsed = q;
      stats.foamCalibrated2 = true;
      foamCalibrated2 = true;
    }
    renderer.setRenderTarget(prevTarget);
    bindSurfaceTextures();
    stats.drawsPerCascade = stats.passes / cascades.length;
    return stats;
  }
  return { mesh, uniforms: surfUniforms, stats, update, cascades,
    setBypass(v, { skipPasses: sp = false } = {}) {
      bypass = v; skipPasses = sp && v;
      surfUniforms.uBypass.value = v ? 1 : 0;
    },
    // 验证用读回(慢):disp=(dx,h,dz,dhx) deriv=(dhz,lMin,jxx,jxz)
    readback(renderer, cascadeIndex = 0) {
      const c = cascades[cascadeIndex];
      if (!c.rts) return null;
      const read = rt => { // disp/deriv/foam 为 HalfFloat
        const raw = new Uint16Array(N * N * 4);
        renderer.readRenderTargetPixels(rt, 0, 0, N, N, raw);
        const buf = new Float32Array(raw.length);
        for (let i = 0; i < raw.length; i++) {
          const h = raw[i], sign = (h >> 15) & 1,
            exp = (h >> 10) & 0x1f, frac = h & 0x3ff;
          buf[i] = exp === 0 ? (sign ? -1 : 1) * frac / 1024 * 2 ** -14
            : exp === 31 ? (frac ? NaN : (sign ? -Infinity : Infinity))
            : (sign ? -1 : 1) * (1 + frac / 1024) * 2 ** (exp - 15);
        }
        return buf;
      };
      return { N, disp: read(c.rts.disp), deriv: read(c.rts.deriv),
        foam: read(c.rts.foam[c.foamFlip ? 1 : 0]) };
    },
    dispose() {
      for (const c of cascades) if (c.rts) {
        c.rts.h0tex.dispose();
        c.rts.pack.flat().forEach(rt => rt.dispose());
        c.rts.disp.dispose(); c.rts.deriv.dispose();
        c.rts.foam.forEach(rt => rt.dispose());
      }
      quadGeo.dispose(); geo.dispose();
      [evolveMat, butterflyMat, combineMat, foamMat, surfMat]
        .forEach(m => m.dispose());
    } };
}
