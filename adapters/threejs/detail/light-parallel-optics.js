// detail/light-parallel-optics @approx PARTIAL
// 光物理三件套纯核(2026-12-26 parallel 光线):真反射斜切近平面 /
// froxel 体积雾积分 / 可分离 SSS 核。机制原创实现,理论来源:
//  - Lengyel 2005 "Oblique View Frustum Depth Projection and Clipping"
//    (斜切近平面=把近平面搬到反射面,免用户裁剪面全 shader 变体)
//  - Wronski SIGGRAPH 2014 froxel 体积雾 + Hillaire SIGGRAPH 2015
//    解析段积分(能量守恒步进);Henyey-Greenstein 相位函数
//  - Jimenez et al. 2014 "Separable Subsurface Scattering"
//    (两遍 1D 卷积近似 2D 扩散剖面,只糊漫射不糊高光)
// 与既有件关系:planar-reflection.js 给反射矩阵/Fresnel,本件补斜切
// 投影;volume-kernels.js 给段积分原语,本件补 froxel 切片与相位;
// tissue-system.js 是 wrap+界线带经验 SSS,本件补屏幕空间扩散核。
// 诚实边界:纯核只保证公式层;实渲证据见
// research/astra-theory-kb/validation/parallel-20261226/light/。
const fin = (v, n) => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new RangeError(`light-parallel: ${n} finite`); return v; };
const clamp01 = v => Math.min(1, Math.max(0, v));

// ---------- 1) 真反射:斜切近平面投影 ----------
// 输入:标准透视投影矩阵(列主序 16 元) + 相机空间裁剪面 C=(nx,ny,nz,d),
// 约定 dot(n,P)+d>0 为保留侧(反射面朝向场景的一侧)。
// 输出:新投影矩阵,近平面与 C 重合,四条侧平面不变;远平面被破坏
// (Lengyel 已证不可避免),深度精度在掠射角下降——调用方须给
// clipBias 把裁剪面沿 -n 退 0.01~0.05m 防水线 z-fight。
// 算法:q = P^-1 * (sgn(Cx),sgn(Cy),1,1) 的闭式解(Lengyel eq.),
// 第三行替换为 C * (2/(C·q)) - 第四行。
export function obliqueProjection(proj, clipCam) {
  if (!Array.isArray(proj) || proj.length !== 16) throw new RangeError('light-parallel: proj 16');
  const [cx, cy, cz, cw] = clipCam.map((v, i) => fin(v, 'clip' + i));
  const m = proj.slice();
  // q:视锥远角点(与 C 同号象限)在相机空间的齐次坐标
  const qx = (Math.sign(cx) + m[8]) / m[0];
  const qy = (Math.sign(cy) + m[9]) / m[5];
  const qz = -1;
  const qw = (1 + m[10]) / m[14];
  const denom = cx * qx + cy * qy + cz * qz + cw * qw;
  if (Math.abs(denom) < 1e-12) throw new RangeError('light-parallel: clip plane degenerate');
  const s = 2 / denom;
  // 第三行(列主序下标 2,6,10,14)= C*s - 第四行(3,7,11,15)
  m[2] = cx * s - m[3];
  m[6] = cy * s - m[7];
  m[10] = cz * s - m[11];
  m[14] = cw * s - m[15];
  return m;
}
// 世界平面 (n,d) -> 相机空间平面:平面按逆转置变换。
// view 为列主序世界->相机矩阵;返回相机空间 (n',d') 且保持
// dot(n,P)+d>0 保留侧约定。法线不重归一(Lengyel 式对尺度不变)。
export function planeToCameraSpace(plane, view) {
  const [nx, ny, nz, d] = plane;
  // (view^-1)^T 的行 = view 的列组合:直接用伴随式展开刚体变换假设
  // view=[R|t;0 1],则 n' = R n, d' = d - (R^T t)·n ... 推导:
  // P_cam = R P + t => P = R^T(P_cam - t);n·P+d = (R n)·P_cam + (d - n·R^T t)
  const R = [view[0], view[4], view[8], view[1], view[5], view[9], view[2], view[6], view[10]]; // 行主序 R
  const t = [view[12], view[13], view[14]];
  const nc = [
    R[0] * nx + R[1] * ny + R[2] * nz,
    R[3] * nx + R[4] * ny + R[5] * nz,
    R[6] * nx + R[7] * ny + R[8] * nz,
  ];
  // R^T t
  const rt = [
    R[0] * t[0] + R[3] * t[1] + R[6] * t[2],
    R[1] * t[0] + R[4] * t[1] + R[7] * t[2],
    R[2] * t[0] + R[5] * t[1] + R[8] * t[2],
  ];
  return [nc[0], nc[1], nc[2], d - (nx * rt[0] + ny * rt[1] + nz * rt[2])];
}

// ---------- 2) 体积雾:froxel 切片 + HG 相位 + 解析积分 ----------
// 指数切片:z(k)=zNear*(zFar/zNear)^(k/N),近处密远处疏,
// 使 froxel 近似立方(Wronski 2014)。返回 N+1 个切片近面深度。
export function froxelSliceDepths(zNear, zFar, slices) {
  fin(zNear, 'zNear'); fin(zFar, 'zFar');
  if (zNear <= 0 || zFar <= zNear) throw new RangeError('light-parallel: z range');
  if (!Number.isInteger(slices) || slices <= 0) throw new RangeError('light-parallel: slices');
  const ratio = zFar / zNear;
  return Array.from({ length: slices + 1 }, (_, k) => zNear * Math.pow(ratio, k / slices));
}
// 深度 -> 切片坐标 w∈[0,1](逆映射,复合时按像素深度查积分体积)
export function froxelDepthToW(z, zNear, zFar) {
  fin(z, 'z');
  const w = Math.log(Math.max(z, zNear) / zNear) / Math.log(zFar / zNear);
  return clamp01(w);
}
// Henyey-Greenstein 相位:g>0 前向散射(雾中看向太阳更亮),
// g=0 各向同性=1/(4π)。cosTheta=视线与入射光方向夹角余弦,
// 约定光传播方向与视线同向时 cosTheta=1(逆光前向峰)。
export function phaseHG(cosTheta, g) {
  fin(cosTheta, 'cosTheta'); fin(g, 'g');
  if (Math.abs(g) >= 1) throw new RangeError('light-parallel: |g|<1');
  const c = Math.min(1, Math.max(-1, cosTheta));
  const denom = Math.pow(1 + g * g - 2 * g * c, 1.5);
  return (1 - g * g) / (4 * Math.PI * denom);
}
// 解析段积分(Hillaire):均匀段内散射源 S(已含 sigma_s*phase*光强),
// 消光 sigma_t,段长 dz -> 本段贡献 S*(1-exp(-sigma_t dz))/sigma_t,
// 段透射 exp(-sigma_t dz)。sigma_t->0 退化 S*dz(级数展开防除零)。
// 与欧拉步进 S*dz 的差别:粗步长/浓雾下欧拉高估且不守恒。
export function froxelSegment(S, sigmaT, dz) {
  fin(S, 'S'); fin(sigmaT, 'sigmaT'); fin(dz, 'dz');
  if (sigmaT < 0 || dz < 0) throw new RangeError('light-parallel: sigmaT/dz >= 0');
  const trans = Math.exp(-sigmaT * dz);
  const x = sigmaT * dz;
  const integral = x < 1e-4 ? S * dz * (1 - x / 2 + x * x / 6) : S * (1 - trans) / sigmaT;
  return { integral, transmittance: trans };
}
// 前到后积分一列 froxel:segments=[{S,sigmaT,dz}] ->
// {inScatter, transmittance};复合:color = surface*T + inScatter。
export function integrateFroxelColumn(segments) {
  let L = 0, T = 1;
  for (const seg of segments) {
    const { integral, transmittance } = froxelSegment(seg.S, seg.sigmaT, seg.dz);
    L += T * integral;
    T *= transmittance;
  }
  return { inScatter: L, transmittance: T };
}
// 高度雾密度:地面密度 sigma0,标高 H(密度降到 1/e 的高度)。
// h 为离地高度;h<0 按地面值(不外推爆炸)。
export function heightFogDensity(sigma0, h, H) {
  fin(sigma0, 'sigma0'); fin(h, 'h'); fin(H, 'H');
  if (sigma0 < 0 || H <= 0) throw new RangeError('light-parallel: sigma0/H');
  return sigma0 * Math.exp(-Math.max(h, 0) / H);
}
// 高度雾沿斜射线光学深度解析式(视线与水平夹角余弦分量 dy=sin仰角):
// tau = sigma0*H/|dy| * |exp(-h0/H)-exp(-h1/H)|;dy->0 退化 sigma(h0)*dist。
// 这是"距离雾公式"缺的那块:同样距离,贴地看比俯看浓得多。
export function heightFogOpticalDepth(sigma0, h0, dy, dist, H) {
  fin(sigma0, 'sigma0'); fin(h0, 'h0'); fin(dy, 'dy'); fin(dist, 'dist'); fin(H, 'H');
  if (dist < 0 || H <= 0) throw new RangeError('light-parallel: dist/H');
  if (Math.abs(dy) < 1e-6) return heightFogDensity(sigma0, h0, H) * dist;
  const h1 = h0 + dy * dist;
  return sigma0 * H / Math.abs(dy) * Math.abs(Math.exp(-Math.max(h0, 0) / H) - Math.exp(-Math.max(h1, 0) / H));
}

// ---------- 3) 可分离 SSS:双高斯核 + 深度缩放步长 ----------
// Jimenez 艺术家友好模型:1D 核 = w*G(sigmaNear)+(1-w)*G(sigmaFar),
// 逐通道 sigma 不同(R 最宽 B 最窄=红光穿透最深的身份项)。
// 生成对称离散核:offsets 以"世界散射半径"为单位(见 sssStepUV),
// weights 逐通道归一和=1(能量守恒的离散保证)。
export function sssKernel({ taps = 7, weight = 0.55, sigmaNear = 0.35, sigmaFar = 1.0, channelScale = [1, 0.55, 0.32] } = {}) {
  if (!Number.isInteger(taps) || taps < 3 || taps % 2 === 0) throw new RangeError('light-parallel: taps odd >=3');
  fin(weight, 'weight'); fin(sigmaNear, 'sigmaNear'); fin(sigmaFar, 'sigmaFar');
  if (sigmaNear <= 0 || sigmaFar <= sigmaNear) throw new RangeError('light-parallel: sigma order');
  const half = (taps - 1) / 2;
  // 采样偏移:中心密、边缘疏的非均匀分布(Jimenez 重要性采样思想的
  // 简化:二次分布),最大偏移=1 个散射半径单位
  const offsets = [];
  for (let i = -half; i <= half; i++) {
    const u = i / half;
    offsets.push(Math.sign(u) * u * u);
  }
  const gauss = (r, s) => Math.exp(-(r * r) / (2 * s * s)) / (Math.sqrt(2 * Math.PI) * s);
  const weights = channelScale.map(cs => {
    const raw = offsets.map(o => weight * gauss(o, sigmaNear * cs) + (1 - weight) * gauss(o, sigmaFar * cs));
    // 非均匀采样须乘区间宽权重(梯形),否则边缘权重被高估
    const cell = offsets.map((o, i) => {
      const l = i === 0 ? o : (o + offsets[i - 1]) / 2;
      const r = i === offsets.length - 1 ? o : (o + offsets[i + 1]) / 2;
      return Math.max(r - l, 1e-6);
    });
    const w = raw.map((v, i) => v * cell[i]);
    const sum = w.reduce((a, b) => a + b, 0);
    return w.map(v => v / sum);
  });
  return { offsets, weights }; // weights[ch][tap]
}
// 深度缩放步长:世界散射半径 r(m) 在深度 z 处占的 UV 宽。
// projScale = 1/tan(fovY/2);stepUV = r*projScale/(2*z)(全高 NDC->UV)。
// 不缩放的固定像素核在推近时糊成一片、拉远时消失——这是 SSSS
// 最常见的翻车点,check 见实渲轮次。
export function sssStepUV(scatterRadiusM, depthM, projScale) {
  fin(scatterRadiusM, 'r'); fin(depthM, 'z'); fin(projScale, 'projScale');
  if (scatterRadiusM < 0 || depthM <= 0 || projScale <= 0) throw new RangeError('light-parallel: sss step args');
  return scatterRadiusM * projScale / (2 * depthM);
}
// 轮廓防漏权重:邻居深度与中心差越大权重越小(双边),
// 防扩散糊过鼻翼/耳廓剪影到背景。depthSigma 以散射半径量级给。
export function sssDepthWeight(centerDepth, sampleDepth, depthSigma) {
  fin(centerDepth, 'zc'); fin(sampleDepth, 'zs'); fin(depthSigma, 'sigma');
  if (depthSigma <= 0) throw new RangeError('light-parallel: depthSigma');
  const d = (sampleDepth - centerDepth) / depthSigma;
  return Math.exp(-d * d);
}
