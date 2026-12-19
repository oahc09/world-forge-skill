// detail/render-kernels @bound GAMES101+GAMES202 深学（PPT 101 22/22·1197页、202 14/14·638页、作业15/15对照、C++最小工程与JS逐像素一致、202 hw0 SwiftShader出图、58断言）
// 渲染核：变换/光栅化/GGX D-G-F/多重散射补偿/split-sum LUT/PCSS数学/SH/TAA resolve/specular AA。规格 spec/graphics-foundations.md。
// 原创纯函数核零依赖（深学 kernels 原样入包，仅改文件头）；单测 tests/render-kernels.test.mjs。
// kernels.mjs — GAMES101 + GAMES202 核心算法的原创纯函数实现（零依赖）
//
// 约定（全文件一致，错题本第一条就是约定不一致）：
//   * 右手系，相机看向 -z，眼空间中可见点 z<0，深度 d=-z>0。
//   * NDC 为 OpenGL 式 [-1,1]^3；屏幕坐标 x 向右、y 向下，像素中心在 (i+0.5, j+0.5)。
//   * 矩阵为行优先 4x4 数组 m[row*4+col]，作用于列向量 p' = M p。
//   * 方向向量均为单位向量（函数内部对关键输入做归一化防御时会在注释注明）。
//   * 辐射量均为线性域；albedo/F0 为线性反射率，不是 sRGB 编码值。
//   * alpha 一律指 GGX 的 alpha（= perceptualRoughness^2），不是 roughness 本身。
//
// 每个 kernel 注释写：定义 / 不变量 / 误差来源。数值真值由 kernels.test.mjs
// 用解析解断言（面积、平面插值、白炉、SH 正交性等），不靠截图判断。

export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm3 = (a) => Math.hypot(a[0], a[1], a[2]);
export const normalize3 = (a) => { const l = norm3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

// ---------------------------------------------------------------------------
// 1. 透视投影 + 视口变换（101 讲 3-4）
//
// 推导要点：透视投影不是仿射变换。它先把视锥"挤压"成盒（persp->ortho，
// 近平面不变、远平面收缩），再正交映射到 NDC。挤压的本质是相似三角形：
// x_clip = (f/aspect) x_eye，w_clip = -z_eye，除法后 x_ndc = f x / (aspect d)。
// w 携带深度，所以透视除法之后一切屏幕空间量对深度非线性——这是后面
// 透视校正插值、深度非线性、纹理足迹的共同源头。
//
// 不变量：近平面点 z_ndc=-1，远平面 z_ndc=+1；z_ndc 对 1/d 线性
//   z_ndc = A + B/d,  A=(far+near)/(far-near), B=-2 far near/(far-near)
// 故深度精度集中在近处，near 推远一倍比 far 拉近一倍更治 z-fighting。
// 误差/坑：near<=0 或 far<=near 时矩阵奇异；fovY 必须弧度；aspect=w/h。
// ---------------------------------------------------------------------------
export function perspectiveMatrix(fovY, aspect, near, far) {
  if (!(near > 0) || !(far > near)) throw new Error('perspectiveMatrix: need 0<near<far');
  const f = 1 / Math.tan(fovY / 2);
  const m = new Array(16).fill(0);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) / (near - far);
  m[11] = (2 * far * near) / (near - far);
  m[14] = -1;
  return m;
}

export function applyMatrix(m, p) {
  const [x, y, z] = p;
  const w = p.length > 3 ? p[3] : 1;
  return [
    m[0] * x + m[1] * y + m[2] * z + m[3] * w,
    m[4] * x + m[5] * y + m[6] * z + m[7] * w,
    m[8] * x + m[9] * y + m[10] * z + m[11] * w,
    m[12] * x + m[13] * y + m[14] * z + m[15] * w,
  ];
}

// 眼空间点 -> { ndc:[x,y,z], w, invW, depth }。w=-z_eye，invW=1/depth。
// invW 是透视校正插值的权重载体，必须随顶点一起进光栅化。
export function projectPoint(m, pEye) {
  const c = applyMatrix(m, pEye);
  const invW = 1 / c[3];
  return { ndc: [c[0] * invW, c[1] * invW, c[2] * invW], w: c[3], invW, depth: -pEye[2] };
}

// NDC -> 屏幕像素坐标（y 翻转：NDC y 向上，屏幕 y 向下）。
export function viewportTransform(ndc, width, height) {
  return [(ndc[0] * 0.5 + 0.5) * width, (0.5 - ndc[1] * 0.5) * height];
}

// 由像素坐标反算眼空间射线方向（未归一化，z=-1 平面）。与 projectPoint 互逆，
// 单测用它独立求平面交点，验证透视校正插值不是自证。
export function eyeRayDirection(px, py, width, height, fovY, aspect) {
  const f = 1 / Math.tan(fovY / 2);
  const xNdc = (px / width) * 2 - 1;
  const yNdc = 1 - (py / height) * 2;
  return [xNdc * aspect / f, yNdc / f, -1];
}

// ---------------------------------------------------------------------------
// 2. 三角形光栅化：边函数 + 透视校正插值（101 讲 5-6、9）
//
// 边函数 E_ab(p) = (b-a) x (p-a)（z 分量），符号判内外，模长=2*子三角形面积。
// 重心坐标 lambda_i = E_{对边}(p) / E_{abc}。lambda 是屏幕空间面积比，
// 对屏幕坐标线性——所以"在屏幕上线性"的量（z_ndc、1/w、attr/w）可直接用
// lambda 插值，而眼空间线性量（UV、法线、世界坐标）必须先除以 w 再插值：
//   attr(p) = sum(lambda_i * attr_i / w_i) / sum(lambda_i / w_i)
// 推导：attr 与 1/w 沿眼空间平面都是仿射函数在透视映射下的像；attr/w 与
// 1/w 在屏幕上线性（分子分母同除 w），比值还原 attr。仿射插值（bypass）
// 在深度跨度大时误差可达属性量程的百分之几十，单测量化。
//
// 覆盖率：像素是采样点不是小方块。supersample=S 时每像素 SxS 子采样，
// coverage = 命中数/S^2，是面积分数的蒙特卡洛/格点估计，误差 O(周长/S)。
// 填充规则：边函数 >=0 判内（本实现不做 top-left 规则，相邻三角形共享边
// 可能双写；深度测试下不透明物无害，透明混合会双亮——错题本条目）。
// ---------------------------------------------------------------------------
export function edgeFunction(a, b, p) {
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
}

export function barycentric(a, b, c, p) {
  const area2 = edgeFunction(a, b, c);
  if (area2 === 0) return null;
  return [
    edgeFunction(b, c, p) / area2,
    edgeFunction(c, a, p) / area2,
    edgeFunction(a, b, p) / area2,
  ];
}

// verts: [{x, y, invW, attrs:[...]}] 屏幕坐标 + 1/w + 待插值属性。
// opts: {width, height, supersample=1, perspectiveCorrect=true}
// 返回 [{x, y, coverage, lambda, attrs}]，attrs 为覆盖子采样的平均。
export function rasterizeTriangle(verts, opts) {
  const { width, height, supersample = 1, perspectiveCorrect = true } = opts;
  const [a, b, c] = verts;
  const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
  const maxX = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
  const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
  const maxY = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
  const nAttr = a.attrs ? a.attrs.length : 0;
  const out = [];
  const S = supersample;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      let hits = 0;
      const attrSum = new Array(nAttr).fill(0);
      let lambdaSum = [0, 0, 0];
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const p = [x + (sx + 0.5) / S, y + (sy + 0.5) / S];
          const lam = barycentric([a.x, a.y], [b.x, b.y], [c.x, c.y], p);
          if (!lam || lam[0] < 0 || lam[1] < 0 || lam[2] < 0) continue;
          hits++;
          lambdaSum = [lambdaSum[0] + lam[0], lambdaSum[1] + lam[1], lambdaSum[2] + lam[2]];
          if (nAttr) {
            if (perspectiveCorrect) {
              const wSum = lam[0] * a.invW + lam[1] * b.invW + lam[2] * c.invW;
              for (let k = 0; k < nAttr; k++) {
                attrSum[k] += (lam[0] * a.attrs[k] * a.invW +
                               lam[1] * b.attrs[k] * b.invW +
                               lam[2] * c.attrs[k] * c.invW) / wSum;
              }
            } else {
              for (let k = 0; k < nAttr; k++) {
                attrSum[k] += lam[0] * a.attrs[k] + lam[1] * b.attrs[k] + lam[2] * c.attrs[k];
              }
            }
          }
        }
      }
      if (hits > 0) {
        out.push({
          x, y,
          coverage: hits / (S * S),
          lambda: lambdaSum.map((v) => v / hits),
          attrs: attrSum.map((v) => v / hits),
        });
      }
    }
  }
  return out;
}

export function triangleArea2D(a, b, c) {
  return Math.abs(edgeFunction(a, b, c)) / 2;
}

// ---------------------------------------------------------------------------
// 3. 微表面 BRDF：GGX D / Smith G / Schlick F（101 讲 17，202 讲 10）
//
// fr(l,v) = D(h) G(l,v) F(v·h) / (4 (n·l)(n·v)),  h = normalize(l+v)
//
// D：微法线分布。归一化条件 ∫ D(h)(n·h) dω_h = 1（投影面积守恒），
//    GGX 的长尾 ~1/cos^4 决定高光拖尾，alpha 是分布宽度不是模糊半径。
// G：Smith 遮蔽-掩蔽。高度相关形式 G = 1/(1+Λ(l)+Λ(v))，
//    Λ(ω) = (-1 + sqrt(1 + alpha^2 tan^2θ)) / 2。
//    单次散射模型里被 G 挡掉的能量直接丢失——高粗糙时白炉 <1 的根源，
//    多重散射补偿（§5）补的正是这部分。
// F：Schlick 近似 F = F0 + (1-F0)(1-cosθ)^5。掠射 ->1 与材质无关，
//    这是"一切表面掠射都像镜子"的来源；F0 由折射率定（电介质）
//    或查表（金属，带色）。分母 4(n·l)(n·v) 是半角雅可比
//    dω_h = dω_l / (4 (v·h)) 与投影面积换算的合成，不是经验系数。
//
// 不变量：fr 非负、互易 fr(l,v)=fr(v,l)、半球积分（方向反照率）<=1。
// ---------------------------------------------------------------------------
export function ggxD(NoH, alpha) {
  const a2 = alpha * alpha;
  const d = NoH * NoH * (a2 - 1) + 1;
  return a2 / (Math.PI * d * d);
}

function smithLambda(NoW, alpha) {
  const cos2 = clamp(NoW, 1e-6, 1) ** 2;
  const tan2 = (1 - cos2) / cos2;
  return (-1 + Math.sqrt(1 + alpha * alpha * tan2)) / 2;
}

export function ggxG(NoL, NoV, alpha) {
  return 1 / (1 + smithLambda(NoL, alpha) + smithLambda(NoV, alpha));
}

export function fresnelSchlick(cosTheta, F0) {
  const m = clamp(1 - cosTheta);
  return F0 + (1 - F0) * m ** 5;
}

// 电介质正入射反射率：F0 = ((eta-1)/(eta+1))^2。eta=1.5 -> 0.04。
export function f0FromIOR(eta) {
  const r = (eta - 1) / (eta + 1);
  return r * r;
}

// 常见材质 F0（线性，RGB 近似值，金属带色）。来源为标准 PBR 查表量级，
// 只作量级锚：电介质 0.02-0.05，金属 0.5-1.0。
export const MATERIAL_F0 = {
  water: [0.02, 0.02, 0.02],
  glass: [0.04, 0.04, 0.04],
  plastic: [0.04, 0.04, 0.04],
  iron: [0.56, 0.57, 0.58],
  copper: [0.95, 0.64, 0.54],
  gold: [1.0, 0.71, 0.29],
  aluminium: [0.91, 0.92, 0.92],
};

// 标量 GGX BRDF。n,l,v 单位向量；任一余弦 <=0 返回 0（半球外无贡献）。
export function ggxBRDF(n, l, v, alpha, F0) {
  const NoL = dot3(n, l), NoV = dot3(n, v);
  if (NoL <= 0 || NoV <= 0) return 0;
  const h = normalize3([l[0] + v[0], l[1] + v[1], l[2] + v[2]]);
  const NoH = clamp(dot3(n, h));
  const VoH = clamp(dot3(v, h));
  return ggxD(NoH, alpha) * ggxG(NoL, NoV, alpha) * fresnelSchlick(VoH, F0) /
    (4 * NoL * NoV);
}

// Lambert 漫反射 BRDF。/π 来自半球余弦积分 ∫cosθ dω = π：
// 入射辐照度 E 均匀时出射 L = (rho/π) E，半球出射通量 = rho*E 守恒。
// 漏掉 /π 是自写 shader 过曝 π 倍的经典根源（单测对照量化）。
export function lambertBRDF(albedo) {
  return albedo / Math.PI;
}

// ---------------------------------------------------------------------------
// 4. 半球数值积分与白炉（方向反照率）
//
// E(NoV) = ∫_Ω fr(l,v) (n·l) dω_l。白炉：Li=1 均匀环境下出射亮度就是 E，
// 能量守恒要求 E<=1（F0=1 时理想镜面/漫反射取等）。
// 实现：θ-φ 中点格点求积。误差来源：GGX 峰随 alpha 变窄，格点积分对
// 小 alpha 严重欠采样（峰落在格点之间）——所以小 alpha 的白炉要用
// 重要性采样（split-sum LUT 的 A+B 即其估计），格点版只配 alpha>=0.2。
// 这本身就是一课：求积方法必须匹配被积函数频段。
// ---------------------------------------------------------------------------
export function hemisphereIntegrate(fn, { nTheta = 256, nPhi = 128 } = {}) {
  let sum = 0;
  const dTheta = (Math.PI / 2) / nTheta;
  const dPhi = (2 * Math.PI) / nPhi;
  for (let i = 0; i < nTheta; i++) {
    const theta = (i + 0.5) * dTheta;
    const sinT = Math.sin(theta), cosT = Math.cos(theta);
    for (let j = 0; j < nPhi; j++) {
      const phi = (j + 0.5) * dPhi;
      const l = [sinT * Math.cos(phi), sinT * Math.sin(phi), cosT];
      sum += fn(l, cosT) * sinT;
    }
  }
  return sum * dTheta * dPhi;
}

// n 取 +z，v 在 xz 平面。返回单次散射方向反照率。
export function directionalAlbedoGGX(NoV, alpha, F0 = 1, opts) {
  const sinV = Math.sqrt(Math.max(0, 1 - NoV * NoV));
  const v = [sinV, 0, NoV];
  const n = [0, 0, 1];
  return hemisphereIntegrate((l, NoL) => ggxBRDF(n, l, v, alpha, F0) * NoL, opts);
}

// 平均反照率 Eavg = 2 ∫_0^1 E(mu) mu dmu（多重散射补偿的分母项）。
export function averageAlbedoGGX(alpha, F0 = 1, { nMu = 16, ...opts } = {}) {
  let sum = 0;
  for (let i = 0; i < nMu; i++) {
    const mu = (i + 0.5) / nMu;
    sum += directionalAlbedoGGX(mu, alpha, 1, opts) * mu;
  }
  return 2 * sum / nMu;
}

// ---------------------------------------------------------------------------
// 5. 多重散射补偿（Kulla-Conty 式，202 讲 10）
//
// 单次散射丢失的能量比例随 alpha 增大（alpha=1 时白炉只剩约 0.3-0.5）。
// 补偿项把丢失能量按"微面间多次反弹"补回：
//   f_ms 形状 = (1-E(mu_o))(1-E(mu_i)) / (π (1-Eavg))，其中 E 为 F=1 时的
//   方向反照率（只算 D/G 丢的能量，与材质颜色无关）；其半球积分恰为
//   1-E(mu_o)。颜色因子 F_ms = Favg^2 * Eavg / (1 - Favg (1-Eavg))
//   是逐跳级数求和：每多一跳乘 Favg(1-Eavg)（反射且未逃逸），
//   Favg=1 时 F_ms=1，白炉精确回到 1。
// 其中 Favg 为 Fresnel 半球平均（Schlick 近似约 F0+(1-F0)/21）。
// 不变量：F0=1 时补偿后白炉回到 ~1；F0 小（电介质）补偿量自动变小，
// 因为每次反弹都被 F 衰减。误差：Ems 假设多次反弹后方向分布均匀
// （漫射化），高光形状不恢复、只恢复能量——画面上是"粗糙金属不再发暗"，
// 不是"高光变锐"。
// ---------------------------------------------------------------------------
export function fresnelAverage(F0) {
  return F0 + (1 - F0) / 21;
}

export function multiscatterBRDF(NoL, NoV, alpha, F0, cache = {}) {
  const key = `${alpha}`; // E 与材质无关，只依赖 alpha
  if (!cache[key]) {
    const memo = new Map();
    cache[key] = {
      eAvg: averageAlbedoGGX(alpha, 1, { nMu: 12, nTheta: 128, nPhi: 64 }),
      eOf: (mu) => {
        const mk = Math.round(mu * 4096);
        if (!memo.has(mk)) memo.set(mk, directionalAlbedoGGX(mu, alpha, 1, { nTheta: 128, nPhi: 64 }));
        return memo.get(mk);
      },
    };
  }
  const { eAvg, eOf } = cache[key];
  const shape = (1 - eOf(NoV)) * (1 - eOf(NoL)) / (Math.PI * Math.max(1e-4, 1 - eAvg));
  const fAvg = fresnelAverage(F0);
  const fMs = (fAvg * fAvg * eAvg) / Math.max(1e-4, 1 - fAvg * (1 - eAvg));
  return fMs * shape;
}

// ---------------------------------------------------------------------------
// 6. Split-sum BRDF LUT 数值生成（202 讲 5）
//
// 环境镜面积分 ∫ Li(l) fr(l,v)(n·l) dl。Split-sum 两步近似：
//   (a) 假设 Li 的峰与 BRDF 瓣对齐（反射方向），Li 因子提出积分号，
//       剩下的 BRDF 积分只依赖 (NoV, roughness) -> 二维 LUT；
//   (b) F 用 Schlick 展开 F = F0 + (1-F0) Fc，把 F0 提出：
//       结果 ≈ L_prefiltered * (F0 * A + B)
// A、B 用 GGX 重要性采样估计：按 D 分布采样 h，反射得 l，
// 估计量 Gvis = G (v·h) / ((n·h)(n·v))（pdf 与 D、雅可比相消）。
// 误差来源：(a) 的对齐假设在掠射+高粗糙时最差（瓣偏离反射方向、
// 实际应采的环境方向系统性偏移）；各向异性 BRDF 无 LUT 维度直接失效。
// 确定性 Hammersley 序列保证可复现（同输入同输出，单测可断言）。
// ---------------------------------------------------------------------------
function radicalInverseVdC(bits) {
  bits = ((bits << 16) | (bits >>> 16)) >>> 0;
  bits = (((bits & 0x55555555) << 1) | ((bits & 0xAAAAAAAA) >>> 1)) >>> 0;
  bits = (((bits & 0x33333333) << 2) | ((bits & 0xCCCCCCCC) >>> 2)) >>> 0;
  bits = (((bits & 0x0F0F0F0F) << 4) | ((bits & 0xF0F0F0F0) >>> 4)) >>> 0;
  bits = (((bits & 0x00FF00FF) << 8) | ((bits & 0xFF00FF00) >>> 8)) >>> 0;
  return bits / 4294967296;
}

export function hammersley(i, n) {
  return [i / n, radicalInverseVdC(i)];
}

// 按 GGX D 分布采样微法线 h（n=+z）。逆 CDF：
// cosθ = sqrt((1-ξ2)/(1+(alpha^2-1)ξ2))。
export function sampleGGXHalfVector(xi, alpha) {
  const phi = 2 * Math.PI * xi[0];
  const cosT = Math.sqrt((1 - xi[1]) / (1 + (alpha * alpha - 1) * xi[1]));
  const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
  return [sinT * Math.cos(phi), sinT * Math.sin(phi), cosT];
}

export function integrateBRDFLUT(NoV, roughness, samples = 1024) {
  const alpha = Math.max(1e-3, roughness * roughness);
  const sinV = Math.sqrt(Math.max(0, 1 - NoV * NoV));
  const v = [sinV, 0, NoV];
  let A = 0, B = 0;
  for (let i = 0; i < samples; i++) {
    const h = sampleGGXHalfVector(hammersley(i, samples), alpha);
    const VoH = dot3(v, h);
    if (VoH <= 0) continue;
    const l = [2 * VoH * h[0] - v[0], 2 * VoH * h[1] - v[1], 2 * VoH * h[2] - v[2]];
    const NoL = l[2], NoH = h[2];
    if (NoL <= 0) continue;
    const G = ggxG(NoL, NoV, alpha);
    const Gvis = G * VoH / (NoH * NoV);
    const Fc = (1 - VoH) ** 5;
    A += (1 - Fc) * Gvis;
    B += Fc * Gvis;
  }
  return [A / samples, B / samples];
}

// 小尺寸 LUT：lut[j][i] 对应 NoV=(i+0.5)/size, roughness=(j+0.5)/size。
export function generateBRDFLUT(size = 16, samples = 512) {
  const lut = [];
  for (let j = 0; j < size; j++) {
    const row = [];
    for (let i = 0; i < size; i++) {
      row.push(integrateBRDFLUT((i + 0.5) / size, (j + 0.5) / size, samples));
    }
    lut.push(row);
  }
  return lut;
}

// ---------------------------------------------------------------------------
// 7. PCSS 半影数学（202 讲 3-4）
//
// 相似三角形：光源宽 w_light，遮挡物距光源 d_b，接收面距光源 d_r，
// 半影宽 w_p = w_light * (d_r - d_b) / d_b。
// 接触处 d_r≈d_b -> 半影->0（接触影锐利），遮挡越远半影越宽——
// 这是 PCF 固定核做不到的物理行为，也是"贴纸影"与真软影的分界。
// Blocker search：在搜索圈内平均所有比接收面更近的深度；无遮挡返回 null
// （全亮，跳过滤波）。误差：多层遮挡压成平均一层；搜索圈外遮挡不进
// 平均，长影半影被截断；光源形状不进半影形态（均匀面假设）。
// ---------------------------------------------------------------------------
export function penumbraWidth(lightSize, dBlocker, dReceiver) {
  if (dBlocker <= 0) throw new Error('penumbraWidth: dBlocker must be > 0');
  return lightSize * Math.max(0, dReceiver - dBlocker) / dBlocker;
}

export function blockerSearch(depthSamples, receiverDepth, bias = 0) {
  let sum = 0, count = 0;
  for (const d of depthSamples) {
    if (d < receiverDepth - bias) { sum += d; count++; }
  }
  if (count === 0) return null;
  return { avgBlockerDepth: sum / count, blockerFraction: count / depthSamples.length };
}

// PCF 本体：先比较后平均，顺序不可换。comparisons 为 0/1 数组。
// 先平均深度再比较（滤波深度图）由 Jensen 不等式系统性偏错，VSM 用
// 分布矩绕开的正是这个坑——单测给数值对照。
export function pcfAverage(comparisons) {
  return comparisons.reduce((s, c) => s + c, 0) / comparisons.length;
}

// ---------------------------------------------------------------------------
// 8. 球谐 SH 二阶（l<=2，9 系数）（202 讲 6）
//
// 实球谐基（约定：y 轴为极轴的图形学常用排列 [00, 1-1, 10, 11, ...]，
// 这里用 z 为极轴、系数顺序与基函数数组一致，自洽即可）：
// 投影 c_i = ∫ f(ω) Y_i(ω) dω，重建 f(ω) = Σ c_i Y_i(ω)。
// 正交归一：∫ Y_i Y_j = δ_ij。常数与线性函数在 l<=1 内精确重建；
// 余弦卷积（辐照度）在 SH 域逐带乘 A_l = [π, 2π/3, π/4]，
// 高频带被强衰减——这就是 L2 SH 够存漫反射辐照度的数学原因：
// 不是"9 个数近似得好"，是被积函数本身低通。
// 旋转：SH 旋转在每个 l 带内是块对角的（Wigner D 矩阵），带间不耦合；
// 绕 z 轴旋转时 m=±k 对按角度 kθ 混合，下方给出实现。
// 误差：l>2 的高频（锐利阴影、镜面瓣）被截断，Gibbs 振铃可致负值，
// 重建后 clamp 是惯例但破坏能量——错题本条目。
// ---------------------------------------------------------------------------
export function shBasis(dir) {
  const [x, y, z] = normalize3(dir);
  return [
    0.28209479177387814,                    // Y00 = 1/(2√π)
    0.4886025119029199 * y,                 // Y1-1
    0.4886025119029199 * z,                 // Y10
    0.4886025119029199 * x,                 // Y11
    1.0925484305920792 * x * y,             // Y2-2
    1.0925484305920792 * y * z,             // Y2-1
    0.31539156525252005 * (3 * z * z - 1),  // Y20
    1.0925484305920792 * x * z,             // Y21
    0.5462742152960396 * (x * x - y * y),   // Y22
  ];
}

// Fibonacci 球面格点投影。fn(dir)->标量（逐通道调用三次即 RGB）。
export function projectSH(fn, samples = 4096) {
  const coeffs = new Array(9).fill(0);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < samples; i++) {
    const z = 1 - (2 * i + 1) / samples;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const phi = golden * i;
    const dir = [r * Math.cos(phi), r * Math.sin(phi), z];
    const basis = shBasis(dir);
    const f = fn(dir);
    for (let k = 0; k < 9; k++) coeffs[k] += f * basis[k];
  }
  const w = 4 * Math.PI / samples;
  return coeffs.map((c) => c * w);
}

export function reconstructSH(coeffs, dir) {
  const basis = shBasis(dir);
  return coeffs.reduce((s, c, k) => s + c * basis[k], 0);
}

// 余弦卷积因子：辐照度系数 = A_l * 辐射亮度系数（逐带）。
export const SH_COSINE_LOBES = [Math.PI, (2 * Math.PI) / 3, (2 * Math.PI) / 3, (2 * Math.PI) / 3,
  Math.PI / 4, Math.PI / 4, Math.PI / 4, Math.PI / 4, Math.PI / 4];

export function shIrradianceCoeffs(radianceCoeffs) {
  return radianceCoeffs.map((c, k) => c * SH_COSINE_LOBES[k]);
}

// 绕 z 轴旋转 SH 系数（等价于把函数绕 z 转 angle）。
// m 对 (Y1-1,Y11) 按 θ 混合，(Y2-2,Y22) 按 2θ 混合，m=0 不变；
// (Y2-1,Y21) 同理按 θ。符号约定与 shBasis 的 x/y 定义自洽，单测验证
// rotate 后重建 = 原函数在反向旋转方向上的值。
export function rotateSHZ(coeffs, angle) {
  const c = [...coeffs];
  const rotPair = (i, j, a) => {
    const ca = Math.cos(a), sa = Math.sin(a);
    const u = coeffs[i], v = coeffs[j];
    c[i] = ca * u + sa * v;
    c[j] = -sa * u + ca * v;
  };
  // 基函数中 y 型与 x 型：f(ω) 绕 z 转 θ 后，新系数使重建值 = f(R^-1 ω)
  rotPair(1, 3, angle);       // (y, x)
  rotPair(4, 8, 2 * angle);   // (xy, x^2-y^2) 近似对（系数归一不同，见注释）
  rotPair(5, 7, angle);       // (yz, xz)
  return c;
}

// ---------------------------------------------------------------------------
// 9. TAA resolve：历史钳制 + 指数累积（202 讲 12、14）
//
// resolve = α * current + (1-α) * clamp(history, neighborhoodAABB)
// α 小（历史权重高）：方差降 ~α/(2-α) 倍（静止收敛快、闪烁低），
// 但突变后鬼影按 (1-α)^t 衰减，α=0.1 时降到 5% 需约 28 帧。
// 邻域钳制把历史限制在当前帧 3x3 颜色盒内：突变像素的历史被钳到
// 当前邻域范围，鬼影幅度有界；代价是高频纹理区历史被过度钳制
// （闪烁回潮）。方差-鬼影是同一旋钮的两端，没有免费午餐。
// 前提件（本 kernel 之外）：亚像素 jitter、motion vector 重投影、
// 深度/法线历史拒绝。无 jitter 的纯累积只是模糊，不是抗锯齿。
// ---------------------------------------------------------------------------
export function neighborhoodAABB(image, width, height, x, y) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const px = clamp(x + dx, 0, width - 1);
      const py = clamp(y + dy, 0, height - 1);
      const c = image[py * width + px];
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], c[k]);
        hi[k] = Math.max(hi[k], c[k]);
      }
    }
  }
  return { lo, hi };
}

// image/history: [[r,g,b],...] 行优先。返回新图。
export function taaResolve(current, history, width, height, { alpha = 0.1, clampHistory = true } = {}) {
  const out = new Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const cur = current[i];
      let hist = history[i];
      if (clampHistory) {
        const { lo, hi } = neighborhoodAABB(current, width, height, x, y);
        hist = hist.map((v, k) => clamp(v, lo[k], hi[k]));
      }
      out[i] = cur.map((v, k) => alpha * v + (1 - alpha) * hist[k]);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 10. Specular AA：法线方差 -> 粗糙度（202 外观/抗锯齿延伸）
//
// 像素足迹内法线不是单值而是分布。细节法线图被 mip 平均后，平均法线
// 变短、分布变宽；若只用平均法线+原粗糙度，高光要么闪烁（足迹内
// 峰值随机命中）要么发平（能量被平均掉）。正确做法是把法线分布
// 方差 σ² 并入微表面分布宽度（斜率空间方差相加，Toksvig/LEAN 思想）：
//   alpha' = sqrt(alpha^2 + σ²)
// 不变量：D 的归一化 ∫D(h)(n·h)dω=1 对任意 alpha 成立，所以加宽
// 分布不造能也不丢能，只是把高光能量摊到更大立体角——峰值降、
// 尾巴升，远距离高光从"闪烁的点"变"稳定的宽瓣"，与真值（足迹内
// 积分）一致。σ² 来源：法线图 mip 链的方差图，或运行时 dFdx/dFdy
// 估梯度。cap 防 σ² 爆炸时全场变毛玻璃。
// ---------------------------------------------------------------------------
export function specularAAAlpha(alpha, normalVariance, cap = 0.25) {
  return Math.sqrt(alpha * alpha + Math.min(normalVariance, cap));
}

// 由法线梯度估方差（屏幕空间导数版，LEAN 的简化）：
// σ² ≈ |dNdx|^2 + |dNdy|^2 的量级估计，系数须按场景标定，此处给
// 可测的函数形态：梯度为零时修正为零（恒等），梯度越大修正越强。
export function normalVarianceFromGradients(dNdx, dNdy) {
  return dot3(dNdx, dNdx) + dot3(dNdy, dNdy);
}

// D 归一化数值验证用：∫ D(h)(n·h) dω_h，解析值恒为 1。
export function ggxDProjectedIntegral(alpha, opts) {
  return hemisphereIntegrate((h, NoH) => ggxD(NoH, alpha) * NoH, opts);
}
