// water-system.js @approx — 水体四场生成件(spec/water-rendering.md 落地)。
// 界面+体积: 高度场(Gerstner 分量, omega 由色散导出不手填速度) /
// 流场(泡沫与细节平流方向+冲击涟漪环) / 光学体积(Beer-Lambert 逐通道
// 吸收 + 内散射, 路径长度 L=d/cosθt 非竖直深度) / 泡沫状态(波峰陡度+
// 岸线 swash 同相位+冲击环三源注入, 噪声破碎掩码, 受光非纯白)。
// 界面能量分配 Fresnel F0=0.020(n=1.333): L=F*Lref+(1-F)*Ltrans,
// 反射=R1 天空梯度+太阳闪光(声明等级, 无平面反射); 焦散只在水底
// (makePondBed), 水面不双份计数。水下: makeUnderwaterBackdrop
// (逐通道吸收梯度+Snell 窗+光束散射调制) + applyVolumeFog
// (逐通道消光替均匀蓝雾, 远景先丢红)。
// 输出变换(2026-12-16 亮度标定轮): 三个 ShaderMaterial 均补
// tonemapping_fragment+colorspace_fragment(与 grass-system 同口径)——
// 缺失时水面/床/背景绕过相机 EV 曝光与 sRGB 编码, 线性值直写画布必偏暗,
// EV 补偿对主体(水)无效。补齐是相机侧标定, 不改 Beer/Fresnel 物理口径。
// 光学深挖(2026-12-16, spec §18): 焦散太阳投影位移/拉长+RGB 色散分裂+
// Beer 逐通道衰减+能量守恒暗区; 体积散射 σt=σa+σs 逐通道+Henyey–
// Greenstein 前向相位+波峰透光(crest SSS); Snell 窗真临界角映射
// (makeUnderwaterSurface 逐通道 refract, 窗外全内反射镜面, 边缘色散
// 镶边自然涌现); 色散 Cauchy n(λ) 逐通道折射偏移(物理 Δn≈0.006,
// 默认夸张倍率声明见 dispersion 参数); 水下光场逐通道辐照度衰减。
// 诚实边界: 泡沫为解析掩码无历史缓冲(声明无输运历史, spec 7.4 分级);
// 折射为解析床色偏移采样(床色函数与 makePondBed 同源近似, 非屏幕空间);
// 焦散仍 C1 亮网(太阳投影+色散+Beer 已物理化, 与波浪法线场未同步,
// gerstnerJacobian 提供 C2 聚焦度纯函数核但未接床面); 单次散射近似,
// 无多次散射积分; THREE 由调用方注入, 纯函数核可 node 单测。

export const WATER_IOR = 1.333;
export const WATER_F0 = ((WATER_IOR - 1) / (WATER_IOR + 1)) ** 2; // ≈0.0204
export const SIGMA_PRESETS = {           // σa RGB 1/m, measured 量级+水质 tuned
  clear:    [0.40, 0.07, 0.02],          // 清澈海水感
  pond:     [0.46, 0.20, 0.12],          // 藻类池塘(绿吸收抬高)
  tropical: [0.30, 0.05, 0.015],         // 高散射乳青靠 volumeColor
  murky:    [0.55, 0.42, 0.30],          // 沉积浑水
  reef:     [0.34, 0.06, 0.018],         // 水下体积雾
};
import { fresnelSchlick as schlick } from '../detail/render-kernels.js';
export const fresnelSchlick = (cosTheta, f0 = WATER_F0) => schlick(cosTheta, f0);
export const beerTransmittance = (sigma, L) => sigma.map(s => Math.exp(-s * Math.max(0, L)));
// 色散: ω²=g·k·tanh(k·d); 深水长波快, 浅水 c=√(g·d)
export const dispersionOmega = (k, depth, g = 9.81) =>
  Math.sqrt(g * k * Math.tanh(k * Math.max(depth, 0.01)));
export function waveComponent(wavelength, amplitude, dirDeg, depth, Q = 0.6) {
  const k = 2 * Math.PI / wavelength, a = dirDeg * Math.PI / 180;
  return { dir: [Math.cos(a), Math.sin(a)], k, omega: dispersionOmega(k, depth),
           amplitude, Q, steepness: k * amplitude };   // 陡度 kA≤0.44 查
}
export const gerstnerSumQKA = waves =>
  waves.reduce((s, w) => s + w.Q * w.k * w.amplitude, 0); // 约束 ≤1
// 光线路径长度: Snell sinθt=sinθi/n, L=d/cosθt(斜视更长, spec 2.2)
export function pathLength(depth, cosView, n = WATER_IOR) {
  const sinI = Math.sqrt(Math.max(0, 1 - cosView * cosView));
  const cosT = Math.sqrt(Math.max(0.05, 1 - (sinI / n) ** 2));
  return depth / cosT;
}
// 泡沫状态方程解析解: df/dt = source − f/τ
export const foamStep = (f, source, tau, dt) =>
  source * tau + (f - source * tau) * Math.exp(-dt / tau);

// ---- 光学深挖纯函数核(spec §18) ----
// 色散: Cauchy n(λ)=1.324+0.00311/λ²(λ 单位 µm), 拟合实测
// n(656nm)=1.3311 / n(589nm)=1.3330 / n(486nm)=1.3371(measured)。
// 物理 Δn(R→B)≈0.006, 折射偏移差仅 ~2% 肉眼难辨; 生成件 dispersion
// 参数为夸张倍率(1=物理, 默认 6≈可见镶边), 声明为 artistic 标定。
export const iorAtWavelength = nm => { const um = nm / 1000;
  return 1.324 + 0.00311 / (um * um); };
export const WATER_N_RGB = [iorAtWavelength(656), iorAtWavelength(546),
                            iorAtWavelength(486)]; // ≈[1.3312,1.3344,1.3372]
// 临界角(水→空气全内反射): asin(1/1.333)≈48.61°, Snell 窗半角
export const CRITICAL_ANGLE = Math.asin(1 / WATER_IOR);
// 精确 Fresnel(非偏振平均), n1→n2; 超临界角返回 1(全内反射)。
// Schlick 只适用 n1<n2 且近似; 水下看水面必须用精确式, 否则窗外不镜面。
export function fresnelExact(cosI, n1 = 1, n2 = WATER_IOR) {
  const sin2T = (n1 / n2) ** 2 * (1 - cosI * cosI);
  if (sin2T >= 1) return 1;
  const cosT = Math.sqrt(1 - sin2T);
  const rs = ((n1 * cosI - n2 * cosT) / (n1 * cosI + n2 * cosT)) ** 2;
  const rp = ((n1 * cosT - n2 * cosI) / (n1 * cosT + n2 * cosI)) ** 2;
  return (rs + rp) / 2;
}
// Snell 窗映射: 水下视线与竖直夹角 θw → 空气中 θa=asin(n·sinθw)。
// 整个天空半球压缩进 48.61° 半角锥; 压缩比 dθa/dθw=n·cosθw/cosθa,
// 窗心 ≈1.33、近边缘→∞(地平线挤成亮环, 边缘色散镶边来源)。
export function snellWindow(thetaWater, n = WATER_IOR) {
  const s = n * Math.sin(thetaWater);
  if (s >= 1) return { inside: false, thetaAir: Math.PI / 2,
                       compression: Infinity, fresnel: 1 };
  const thetaAir = Math.asin(s);
  return { inside: true, thetaAir,
           compression: n * Math.cos(thetaWater) / Math.cos(thetaAir),
           fresnel: fresnelExact(Math.cos(thetaWater), n, 1) };
}
// Henyey–Greenstein 相位函数(归一化 ∫p dΩ=1); g≈0.85 水中颗粒前向强。
// hgPhaseNorm = 4π·p, 各向同性=1, 逆光(θ≈0)可达 ~50 量级须 clamp 标定。
export const hgPhase = (cosTheta, g = 0.85) =>
  (1 - g * g) / (4 * Math.PI * Math.pow(1 + g * g - 2 * g * cosTheta, 1.5));
export const hgPhaseNorm = (cosTheta, g = 0.85) => 4 * Math.PI * hgPhase(cosTheta, g);
// 单次散射内散射因子: σs/σt·(1−exp(−σt·L)) 逐通道(spec 6.2 的逐通道版;
// 旧标量版 1−exp(−0.85L) 三通道同衰减, 远景留红是其病灶)。
export const inScatterFactor = (sigmaA, sigmaS, L) => sigmaA.map(a => {
  const t = a + sigmaS; return t <= 0 ? 0 : (sigmaS / t) * (1 - Math.exp(-t * Math.max(0, L))); });
// 焦散聚焦度: 光线映射雅可比行列式 detJ 决定亮度 ∝1/detJ(能量守恒,
// 压缩处亮、拉伸处暗); clamp 上限防奇点爆白(spec 9.1)。
export const causticIrradiance = (detJ, maxGain = 3.2) =>
  Math.min(1 / Math.max(detJ, 1e-4), maxGain);
// Gerstner 水平位移雅可比行列式: x'=x+ΣQ·A·d·cos(ph) 的解析导数
// J=I−Σ(Q·A·k·sin(ph))·d·dᵀ; detJ<1 表面压缩(波峰聚焦/泡沫注入同源),
// detJ≤0 表面折叠(破碎)。C2 焦散与 7.1 注入的共同纯函数核。
export function gerstnerJacobian(waves, p, t) {
  let a = 1, b = 0, c = 0, d = 1;
  for (const w of waves) {
    const ph = w.k * (w.dir[0] * p[0] + w.dir[1] * p[1]) - w.omega * t;
    const s = w.Q * w.amplitude * w.k * Math.sin(ph);
    a -= s * w.dir[0] * w.dir[0]; b -= s * w.dir[0] * w.dir[1];
    c -= s * w.dir[1] * w.dir[0]; d -= s * w.dir[1] * w.dir[1];
  }
  return a * d - b * c;
}
// 水下光场: 下行辐照度逐通道衰减 E(z)=E0·exp(−Kd·z), Kd≈σa+σs(量级);
// 上行光≈下行×水体反照率(0.05–0.15), 水平光居中。供半球光/雾色标定,
// 禁止水下环境光三方向同色同强(那是蓝滤镜病灶的另一半)。
export function underwaterLightField(depth, sigma = SIGMA_PRESETS.reef,
                                     sigmaS = 0.045, albedo = 0.10) {
  const down = sigma.map(s => Math.exp(-(s + sigmaS) * Math.max(0, depth)));
  return { down, up: down.map(v => v * albedo),
           horizontal: down.map(v => v * (0.35 + 0.65 * albedo)) };
}
// 色散折射偏移因子: 通道 c 相对绿通道的偏移比例 (n_c−n_g)/(n_g−1),
// 乘夸张倍率与基础偏移即逐通道采样位移; R 负 B 正(蓝弯折更强)。
export const dispersionFactors = (exaggeration = 6) =>
  WATER_N_RGB.map(n => (n - WATER_N_RGB[1]) / (WATER_N_RGB[1] - 1) * exaggeration);

// ---- 共享 GLSL: 噪声/焦散/Fresnel/Beer(与纯函数同口径) ----
export const WATER_GLSL = /* glsl */`
float wHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float wNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(wHash(i),wHash(i+vec2(1,0)),f.x),
             mix(wHash(i+vec2(0,1)),wHash(i+vec2(1,1)),f.x),f.y);}
float wFbm(vec2 p){return wNoise(p)*.55+wNoise(p*2.13)*.28+wNoise(p*4.41)*.17;}
float wFresnel(float cosT){float m=1.-clamp(cosT,0.,1.);
  return ${WATER_F0.toFixed(4)}+(1.-${WATER_F0.toFixed(4)})*pow(m,5.);}
vec3 wBeer(vec3 sigma,float L){return exp(-sigma*max(L,0.));}
// 焦散 C1 程序化亮网(voronoi F2-F1 双层), clamp 防爆(spec: 焦散须 clamp)
float wCaustEdge(vec2 uv,float scale,float t){vec2 g=uv*scale;vec2 id=floor(g);
  float f1=9.,f2=9.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 c=id+vec2(float(i),float(j));
    vec2 pp=c+.5+.42*vec2(sin(t*.7+wHash(c)*6.283),cos(t*.6+wHash(c.yx)*6.283));
    float d=length(g-pp);if(d<f1){f2=f1;f1=d;}else if(d<f2)f2=d;}
  return f2-f1;}
float wCaustics(vec2 p,float t){
  float c=exp(-wCaustEdge(p,.55,t)*7.)+.6*exp(-wCaustEdge(p+.37,.94,t*1.3)*8.4);
  return clamp(c,0.,1.25);}
// 色散焦散: RGB 三通道沿太阳方位错开采样同一亮网, 亮纹边缘出光谱镶边;
// dispAmt=0 退化为单色(旧行为)。成本 3x voronoi, 床面专用。
vec3 wCausticsRGB(vec2 p,float t,vec2 dispDir,float dispAmt){
  return vec3(wCaustics(p-dispDir*dispAmt,t),
              wCaustics(p,t),
              wCaustics(p+dispDir*dispAmt,t));}
// Henyey-Greenstein 前向散射(4π 归一, 各向同性=1), clamp 防逆光爆白
float wHG(float cosT,float g){
  float d=1.+g*g-2.*g*cosT;
  return clamp((1.-g*g)/pow(max(d,1e-4),1.5),0.,14.);}
// 精确 Fresnel(n1->n2, 超临界角=1 全内反射), 水下看水面专用
float wFresnelExact(float cosI,float n1,float n2){
  float sin2T=(n1/n2)*(n1/n2)*(1.-cosI*cosI);
  if(sin2T>=1.)return 1.;
  float cosT=sqrt(1.-sin2T);
  float rs=(n1*cosI-n2*cosT)/(n1*cosI+n2*cosT);
  float rp=(n1*cosT-n2*cosI)/(n1*cosT+n2*cosI);
  return .5*(rs*rs+rp*rp);}
// 解析床色(卵石 cell+沙), 水面折射采样与床面共用同源近似
vec3 wBedColor(vec2 p,vec3 sand,vec3 pebble){
  float cell=wNoise(p*1.35),grain=wFbm(p*5.5);
  vec3 c=mix(sand,pebble,smoothstep(.35,.75,cell));
  return c*(.82+.36*grain);}
`;

const V3 = (THREE, c) => new THREE.Color(c);

// 水面生成件。shape:'disc'(池塘,径向深度剖面) | 'plane'(湖/海,常深+岸距)
// impacts: [[x,z,strength],...] 冲击泡沫/涟漪环源(机构/礁石/船首)
export function makeWaterSurface(THREE, {
  shape = 'disc', radius = 9.4, size = 40, segments = 96,
  maxDepth = 2.6, depthPow = 1.7, sigma = SIGMA_PRESETS.pond,
  volumeColor = 0x0a5a66, sandColor = 0x8a9a6a, pebbleColor = 0x3d6b52,
  skyHorizon = 0x9fd4cc, skyZenith = 0x3d7ea6, sunDir = [-0.62, 0.55, 0.28],
  sunColor = 0xffe0b0, windDirDeg = 35, waveScale = 1,
  foamShore = 0.85, foamCrest = 0.5, foamImpact = 0.8, impacts = [],
  glitter = 2.2, alphaDeep = 0.88, alphaShore = 0.35,
  dispersion = 6,          // 色散夸张倍率(1=物理 Δn, 0=关, spec §18.4)
  sigmaS = 0.045,          // 散射系数 1/m(σt=σa+σs 逐通道, spec §18.2)
  scatterG = 0.85,         // HG 前向不对称因子
  crestSSS = 0.55,         // 波峰透光强度(0=关, spec 6.3/§18.2)
} = {}) {
  const depthRef = Math.max(maxDepth, 0.5);
  // 三分量波: 长波进高度场(轮廓), 中波法线+小位移, 微波只法线(spec 2.1)
  const waves = [
    waveComponent(6.5, 0.030 * waveScale, windDirDeg, depthRef, 0.55),
    waveComponent(2.6, 0.016 * waveScale, windDirDeg + 38, depthRef, 0.45),
    waveComponent(1.15, 0.007 * waveScale, windDirDeg - 52, depthRef, 0.35),
  ];
  const uniforms = {
    uT: { value: 0 }, uRadius: { value: radius },
    uWaves: { value: waves.map(w => new THREE.Vector4(w.dir[0], w.dir[1], w.k, w.omega)) },
    uWaveAmp: { value: waves.map(w => new THREE.Vector2(w.amplitude, w.Q)) },
    uSigma: { value: new THREE.Vector3(...sigma) },
    uVolume: { value: V3(THREE, volumeColor) },
    uSand: { value: V3(THREE, sandColor) }, uPebble: { value: V3(THREE, pebbleColor) },
    uSkyH: { value: V3(THREE, skyHorizon) }, uSkyZ: { value: V3(THREE, skyZenith) },
    uSunDir: { value: new THREE.Vector3(...sunDir).normalize() },
    uSunCol: { value: V3(THREE, sunColor) },
    uMaxDepth: { value: maxDepth }, uDepthPow: { value: depthPow },
    uFoam: { value: new THREE.Vector3(foamShore, foamCrest, foamImpact) },
    uImpacts: { value: Array.from({ length: 6 }, (_, i) => {
      const im = impacts[i] || [0, 0, 0];
      return new THREE.Vector3(im[0], im[1], im[2] ?? 1); }) },
    uGlitter: { value: glitter },
    uAlpha: { value: new THREE.Vector2(alphaShore, alphaDeep) },
    uDisc: { value: shape === 'disc' ? 1 : 0 },
    uDispersion: { value: dispersion },
    uScatter: { value: new THREE.Vector3(sigmaS, scatterG, crestSSS) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      uniform float uT; uniform vec4 uWaves[3]; uniform vec2 uWaveAmp[3];
      varying vec3 vW; varying float vSteep; varying float vH;
      void main(){
        vec3 pos = position;
        vec4 w0 = modelMatrix * vec4(pos, 1.0);
        vec2 p = w0.xz; float h = 0.0; vec2 disp = vec2(0.0); float steep = 0.0;
        for (int i = 0; i < 3; i++) {
          vec2 d = uWaves[i].xy; float k = uWaves[i].z, om = uWaves[i].w;
          float A = uWaveAmp[i].x, Q = uWaveAmp[i].y;
          float ph = k * dot(d, p) - om * uT;
          h += A * sin(ph);
          disp += Q * A * d * cos(ph);              // Gerstner 水平位移尖峰
          steep += k * A * max(cos(ph), 0.0);
        }
        pos.y += h; pos.xz += disp;
        vSteep = steep; vH = h;
        vec4 w = modelMatrix * vec4(pos, 1.0); vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform float uT,uRadius,uMaxDepth,uDepthPow,uGlitter,uDisc,uDispersion;
      uniform vec3 uSigma,uVolume,uSand,uPebble,uSkyH,uSkyZ,uSunDir,uSunCol,uFoam,uScatter;
      uniform vec3 uImpacts[6]; uniform vec2 uAlpha;
      varying vec3 vW; varying float vSteep; varying float vH;
      ${WATER_GLSL}
      // 三尺度法线: 宏(波向解析导数近似)+中/微(噪声梯度, 沿风向平流)
      vec3 waterNormal(vec2 p, float t){
        vec2 grad = vec2(0.0);
        float e = 0.09;
        vec2 flow = vec2(0.82, 0.57);
        vec2 q1 = p * 1.15 - flow * t * 0.32;                    // 中尺度 λ~1m
        grad += vec2(wFbm(q1 + vec2(e,0.)) - wFbm(q1 - vec2(e,0.)),
                     wFbm(q1 + vec2(0.,e)) - wFbm(q1 - vec2(0.,e))) * 1.15;
        vec2 q2 = p * 4.6 - flow * t * 0.85;                     // 微尺度 λ~0.2m
        grad += vec2(wNoise(q2 + vec2(e,0.)) - wNoise(q2 - vec2(e,0.)),
                     wNoise(q2 + vec2(0.,e)) - wNoise(q2 - vec2(0.,e))) * 0.55;
        return normalize(vec3(-grad.x, 1.0, -grad.y));
      }
      void main(){
        vec2 p = vW.xz;
        float r01 = length(p) / uRadius;
        float depth = uDisc > 0.5 ? uMaxDepth * (1.0 - pow(clamp(r01,0.,1.), uDepthPow))
                                  : uMaxDepth;
        depth = max(depth, 0.0);
        vec3 V = normalize(cameraPosition - vW);
        vec3 N = waterNormal(p, uT);
        float cosV = max(dot(V, N), 0.0);
        float F = wFresnel(cosV);
        // 折射: 床色按法线偏移采样, 偏移∝深度且岸边趋零(spec 5.3 有界);
        // 色散逐通道偏移(spec §18.4): 蓝弯折强于红, 卵石/岸线边缘出
        // 光谱镶边; 因子 (n_c-n_g)/(n_g-1) 物理值 R≈-0.0096/B≈+0.0084,
        // uDispersion 为夸张倍率(1=物理几乎不可见, 默认 6)。
        vec2 refrOff = N.xz * clamp(depth * 0.55, 0.0, 0.85);
        vec2 refrP = p + refrOff;
        vec3 bed = vec3(
          wBedColor(refrP + refrOff * (-0.0096 * uDispersion), uSand, uPebble).r,
          wBedColor(refrP, uSand, uPebble).g,
          wBedColor(refrP + refrOff * ( 0.0084 * uDispersion), uSand, uPebble).b);
        // 体积: Beer 路径 L=d/cosθt, 消光 σt=σa+σs 逐通道(spec §18.2);
        // 内散射 σs/σt·(1-exp(-σt L)) 逐通道趋 volumeColor, 远景先丢红。
        float sinI = sqrt(max(0.0, 1.0 - cosV * cosV));
        float cosT = sqrt(max(0.05, 1.0 - pow(sinI / ${WATER_IOR}, 2.0)));
        float L = depth / cosT;
        vec3 sigmaT = uSigma + uScatter.x;
        vec3 T = wBeer(sigmaT, L);
        // uVolume 标定为渐近源函数(已含 σs/σt 因子, 保 §17 亮度标定);
        // (1-T) 逐通道饱和速度不同: 红先饱和、蓝后, 色相随路径移动。
        vec3 inScat = 1.0 - T;
        // HG 前向散射: 逆光(视线朝太阳)水体增亮, 顺光趋暗;
        // cosθ=dot(-sunDir,V), 逆光时 V≈-sunDir 故 cosθ→1(spec §18.2)
        float hg = wHG(dot(-uSunDir, V), uScatter.y);
        vec3 transmit = bed * T
          + uVolume * inScat * (0.55 + 0.45 * clamp(hg * 0.22, 0.0, 1.6))
          + uSunCol * inScat * clamp(hg - 1.0, 0.0, 6.0) * 0.035;
        // 反射 R1: 天空梯度(反射方向高度) + 太阳闪光(spec 5.2)
        vec3 R = reflect(-V, N);
        vec3 reflectCol = mix(uSkyH, uSkyZ, clamp(R.y * 1.6, 0.0, 1.0));
        vec3 H = normalize(uSunDir + V);
        float glitter = pow(max(dot(N, H), 0.0), 240.0) * uGlitter
                      + pow(max(dot(N, H), 0.0), 36.0) * 0.22;
        vec3 col = F * reflectCol + (1.0 - F) * transmit
                 + uSunCol * glitter * (0.35 + F);
        // 波峰透光 crest SSS(spec 6.3): 薄波峰逆光呈亮青绿——路径短
        // 吸收少+HG 前向散射; 顺光趋零。波高与陡度共同门控, 只在
        // 透射侧(1-F)出现, 掠射反射面不叠加。
        float backlit = pow(clamp(dot(V, -uSunDir), 0.0, 1.0), 2.0);
        float crest = smoothstep(0.012, 0.045, vH) * smoothstep(0.04, 0.14, vSteep);
        col += mix(uVolume, vec3(0.25, 0.85, 0.70), 0.55)
             * crest * backlit * uScatter.z * (1.0 - F);
        // 泡沫三源(spec 7): 岸线 swash 同相位 / 波峰陡度 / 冲击涟漪环
        float swash = 0.5 + 0.5 * sin(uT * 0.85 + r01 * 9.0);
        float shoreFoam = smoothstep(0.34, 0.05, depth) * (0.35 + 0.65 * swash);
        float crestFoam = smoothstep(0.10, 0.20, vSteep);
        float impactFoam = 0.0;
        for (int i = 0; i < 6; i++) {
          float s = uImpacts[i].z; if (s <= 0.001) continue;
          float d = length(p - uImpacts[i].xy);
          float ring = exp(-pow(d - (0.55 + 0.30 * sin(uT * 1.15 + float(i))), 2.0) * 7.0);
          impactFoam += s * (ring * 0.8 + exp(-d * d * 2.6) * 0.55);
        }
        float foamSrc = shoreFoam * uFoam.x + crestFoam * uFoam.y
                      + clamp(impactFoam, 0.0, 1.0) * uFoam.z;
        float breakup = wFbm(p * 6.5 + vec2(uT * 0.22, -uT * 0.16));
        float foam = smoothstep(0.42, 0.78, foamSrc * (0.45 + 0.85 * breakup));
        vec3 foamCol = vec3(0.90, 0.96, 0.95) * (0.55 + 0.45 * max(uSunDir.y, 0.0));
        col = mix(col, foamCol, foam * 0.82);
        // 岸线软边: alpha 随水深淡出(spec 8.1), 泡沫带补不透明
        float alpha = mix(uAlpha.x, uAlpha.y, clamp(depth / max(uMaxDepth, 0.01), 0.0, 1.0));
        alpha = clamp(alpha + foam * 0.35, 0.0, 0.97);
        if (uDisc > 0.5) alpha *= smoothstep(1.0, 0.985, r01);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const geo = shape === 'disc'
    ? new THREE.CircleGeometry(radius, segments)
    : new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 4; mesh.name = 'water-surface';
  return { mesh, uniforms, waves,
           update(t) { uniforms.uT.value = t; },
           setImpacts(list) { list.slice(0, 6).forEach((im, i) =>
             uniforms.uImpacts.value[i].set(im[0], im[1], im[2] ?? 1)); } };
}

// 池床: 卵石床色(与折射同源) + 焦散 C1 物理化(spec §18.1: 太阳投影
// 位移 depth·tanθt/沿方位拉长/RGB 色散分裂/Beer 逐通道衰减/能量守恒
// 暗区, clamp, 只在水底) + 岸线湿润带压暗(spec 8.2)。
// depthAt 与水面同一径向剖面; sigma/sunDir 须与水面同口径传入。
export function makePondBed(THREE, {
  radius = 9.6, maxDepth = 2.6, depthPow = 1.7,
  sandColor = 0x7d9463, pebbleColor = 0x39634c, causticStrength = 0.85,
  causticColor = 0xd8ffe8, wetBand = 0.55,
  sunDir = [-0.62, 0.55, 0.28], sigma = SIGMA_PRESETS.pond, dispersion = 6,
} = {}) {
  const uniforms = {
    uT: { value: 0 }, uRadius: { value: radius },
    uSand: { value: V3(THREE, sandColor) }, uPebble: { value: V3(THREE, pebbleColor) },
    uCausticCol: { value: V3(THREE, causticColor) },
    uCaustic: { value: causticStrength }, uMaxDepth: { value: maxDepth },
    uDepthPow: { value: depthPow }, uWet: { value: wetBand },
    uSunDir: { value: new THREE.Vector3(...sunDir).normalize() },
    uSigma: { value: new THREE.Vector3(...sigma) },
    uDispersion: { value: dispersion },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);
      vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: /* glsl */`
      uniform float uT,uRadius,uCaustic,uMaxDepth,uDepthPow,uWet,uDispersion;
      uniform vec3 uSand,uPebble,uCausticCol,uSunDir,uSigma; varying vec3 vW;
      ${WATER_GLSL}
      void main(){
        vec2 p = vW.xz; float r01 = length(p) / uRadius;
        float depth = max(uMaxDepth * (1.0 - pow(clamp(r01,0.,1.), uDepthPow)), 0.0);
        vec3 c = wBedColor(p, uSand, uPebble);
        // 焦散太阳投影(spec §18.1): 阳光入水折射角 θt, 图案沿背日方位
        // 位移 depth·tanθt 并沿方位拉长 1/cosθt; 低太阳位移大、纹拉长变弱。
        float cosI = clamp(uSunDir.y, 0.05, 1.0);
        float sinT = sqrt(max(0.0, 1.0 - cosI * cosI)) / ${WATER_IOR};
        float cosT = sqrt(max(0.05, 1.0 - sinT * sinT));
        vec2 az = normalize(uSunDir.xz + vec2(1e-5));
        vec2 cp = p + az * depth * (sinT / cosT);        // 背日位移
        vec2 perp = vec2(-az.y, az.x);
        vec2 stretched = az * dot(cp, az) * cosT + perp * dot(cp, perp);
        // RGB 色散分裂: 错开量 ∝ depth×色散因子, 浅水镶边弱、深水强
        vec3 ca = wCausticsRGB(stretched * 0.62, uT * 0.55, az,
                               0.012 * uDispersion * clamp(depth, 0.0, 2.0));
        // Beer 逐通道衰减(路径 depth/cosθt): 深水焦散先丢红偏青
        vec3 caAtt = wBeer(uSigma, depth / cosT);
        float sunGate = smoothstep(0.02, 0.25, uSunDir.y); // 夜/低太阳无焦散
        // 能量守恒: 亮纹之间床面压暗(光被聚焦抽走), 非只加不减
        float caLum = dot(ca, vec3(0.333));
        c *= mix(0.84, 1.0, clamp(caLum * 1.4, 0.0, 1.0));
        c += uCausticCol * ca * caAtt * uCaustic * sunGate;
        float wet = smoothstep(0.55, 0.0, depth);                 // 湿润带
        c *= mix(1.0, 1.0 - uWet * 0.45, wet);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const geo = new THREE.CircleGeometry(radius, 72); geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat); mesh.name = 'pond-bed';
  return { mesh, uniforms, update(t) { uniforms.uT.value = t; } };
}

// 水下体积雾: 逐通道消光替均匀蓝雾(spec 6.4)。共享 uniforms 对象,
// 逐材质 onBeforeCompile 替换 fog_fragment; 材质须 fog:true 且场景有 fog。
export function makeVolumeFogUniforms(THREE, {
  sigma = SIGMA_PRESETS.reef, scatter = 0.045, volumeColor = 0x0a4a72,
} = {}) {
  return {
    uFogSigma: { value: new THREE.Vector3(sigma[0] + scatter, sigma[1] + scatter, sigma[2] + scatter) },
    uFogVolume: { value: V3(THREE, volumeColor) },
  };
}
export function applyVolumeFog(material, shared) {
  if (!material || material.userData.__volumeFog) return material;
  material.userData.__volumeFog = true;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (sh, renderer) => {
    if (prev) prev(sh, renderer);
    Object.assign(sh.uniforms, shared);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>',
        '#include <common>\nuniform vec3 uFogSigma;uniform vec3 uFogVolume;')
      .replace('#include <fog_fragment>', /* glsl */`
        #ifdef USE_FOG
          vec3 vTrans = exp(-uFogSigma * vFogDepth);
          gl_FragColor.rgb = gl_FragColor.rgb * vTrans + uFogVolume * (1.0 - vTrans);
        #endif`);
  };
  material.customProgramCacheKey = () => 'volume-fog-' + material.uuid;
  return material;
}

// 水下背景: 逐通道吸收垂直梯度 + Snell 窗(顶部亮锥, 临界角 48.6°)
// + god ray 光束(散射空间调制, 噪声遮挡非均匀贴图, spec 6.4)
export function makeUnderwaterBackdrop(THREE, {
  width = 170, height = 85, sigma = SIGMA_PRESETS.reef,
  surfaceColor = 0x7fd4e8, deepColor = 0x03263f, sunAzimuth = 0.32,
  rayStrength = 0.5, snellStrength = 0.85,
} = {}) {
  const uniforms = {
    uT: { value: 0 },
    uSigma: { value: new THREE.Vector3(...sigma) },
    uSurf: { value: V3(THREE, surfaceColor) }, uDeep: { value: V3(THREE, deepColor) },
    uSunAz: { value: sunAzimuth }, uRay: { value: rayStrength },
    uSnell: { value: snellStrength },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, depthWrite: false, fog: false,
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: /* glsl */`
      uniform float uT,uSunAz,uRay,uSnell;
      uniform vec3 uSigma,uSurf,uDeep; varying vec2 vUv;
      ${WATER_GLSL}
      void main(){
        float h = vUv.y;                                   // 0 深 1 近水面
        float path = (1.0 - h) * 26.0 + 4.0;               // 等效水柱路径 m
        vec3 T = wBeer(uSigma * 2.6, path);                // 红先消失
        vec3 c = uDeep + (uSurf - uDeep) * T;
        // Snell 窗真临界角映射(spec §18.3): UV→伪视线天顶角 θw,
        // 窗内(θw<48.61°)天空压缩亮、窗外全内反射暗镜面, 精确 Fresnel
        // 过渡; 临界边缘色散镶边(蓝临界角小先全反射, 外缘偏红)。
        // 真几何版见 makeUnderwaterSurface, 本背景为远景近似。
        vec2 sp = vec2((vUv.x - 0.5 - uSunAz * 0.35) * 2.0, (1.0 - h) * 1.55);
        float thetaW = length(sp) * 0.85;                  // 弧度量级
        float crit = ${Math.asin(1 / WATER_IOR).toFixed(4)};
        float Fbelow = wFresnelExact(cos(min(thetaW, 1.55)), ${WATER_IOR}, 1.0);
        float thetaA = asin(min(${WATER_IOR} * sin(min(thetaW, crit)), 1.0));
        vec3 skyIn = mix(uSurf * 1.35, uSurf * 0.55, thetaA / 1.5708);
        float shimmer = 0.75 + 0.45 * wCaustics(vUv * vec2(9.0, 5.0), uT * 0.4);
        vec3 tirMirror = uDeep * 1.9 + uSurf * 0.10 * shimmer;
        vec3 snellCol = mix(skyIn * shimmer, tirMirror, Fbelow);
        float snellMask = smoothstep(1.25, 0.55, thetaW);
        c = mix(c, snellCol, snellMask * uSnell);
        float fringe = exp(-pow((thetaW - crit) / 0.035, 2.0));
        c += vec3(0.50, 0.22, 0.03) * fringe * snellMask * uSnell * 0.28;
        // god rays: 扇形光束 × 噪声遮挡调制, 向下衰减
        float ang = atan(vUv.x - 0.5 - uSunAz * 0.3, max(1.05 - h, 0.05));
        float rays = pow(max(sin(ang * 16.0 + wFbm(vec2(ang * 3.0, uT * 0.05)) * 2.4), 0.0), 3.0);
        rays *= smoothstep(0.15, 0.95, h) * (0.45 + 0.55 * wNoise(vec2(ang * 7.0, uT * 0.07)));
        c += vec3(0.62, 0.88, 0.95) * rays * uRay * (0.35 + 0.65 * h);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  mesh.name = 'underwater-backdrop'; mesh.renderOrder = -10;
  return { mesh, uniforms, update(t) { uniforms.uT.value = t; } };
}

// 水下看水面(真几何 Snell 窗, spec §18.3): 天花板平面置于水面高程,
// 逐片元视线 D 对扰动法线 N 做精确 Fresnel(n→1): 窗内 refract 逐通道
// (eta=n_c, 色散镶边在临界边缘自然涌现)采样天空+压缩太阳盘, 窗外
// 全内反射 reflect 采样深水体积色(镜面)。波浪法线扰动使窗缘破碎闪烁,
// 与真实水下仰望一致。dispersion=夸张倍率(1=物理)。
export function makeUnderwaterSurface(THREE, {
  size = 90, segments = 48,
  skyHorizon = 0xbfe8e2, skyZenith = 0x5fb6d8, sunDir = [-0.45, 0.72, 0.30],
  sunColor = 0xfff2cf, deepColor = 0x06344e, volumeColor = 0x0a5a7a,
  dispersion = 6, waveAmp = 1, brightness = 1.15,
} = {}) {
  const uniforms = {
    uT: { value: 0 },
    uSkyH: { value: V3(THREE, skyHorizon) }, uSkyZ: { value: V3(THREE, skyZenith) },
    uSunDir: { value: new THREE.Vector3(...sunDir).normalize() },
    uSunCol: { value: V3(THREE, sunColor) },
    uDeep: { value: V3(THREE, deepColor) }, uVolume: { value: V3(THREE, volumeColor) },
    uDispersion: { value: dispersion }, uWaveAmp: { value: waveAmp },
    uBright: { value: brightness },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide, fog: false,
    vertexShader: `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);
      vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: /* glsl */`
      uniform float uT,uDispersion,uWaveAmp,uBright;
      uniform vec3 uSkyH,uSkyZ,uSunDir,uSunCol,uDeep,uVolume;
      varying vec3 vW;
      ${WATER_GLSL}
      vec3 skySample(vec3 dir){
        vec3 c = mix(uSkyH, uSkyZ, clamp(dir.y * 1.5, 0.0, 1.0));
        float s = max(dot(dir, uSunDir), 0.0);
        c += uSunCol * (pow(s, 900.0) * 3.2 + pow(s, 90.0) * 0.55
                        + pow(s, 8.0) * 0.14);   // 太阳盘+光晕(窗内被压缩)
        return c;
      }
      void main(){
        vec2 p = vW.xz;
        // 波浪法线扰动(双尺度, 沿风向平流): 窗缘随波破碎
        float e = 0.14; vec2 flow = vec2(0.82, 0.57);
        vec2 q1 = p * 0.55 - flow * uT * 0.30;
        vec2 grad = vec2(wFbm(q1 + vec2(e,0.)) - wFbm(q1 - vec2(e,0.)),
                         wFbm(q1 + vec2(0.,e)) - wFbm(q1 - vec2(0.,e))) * 1.5;
        vec2 q2 = p * 2.3 - flow * uT * 0.75;
        grad += vec2(wNoise(q2 + vec2(e,0.)) - wNoise(q2 - vec2(e,0.)),
                     wNoise(q2 + vec2(0.,e)) - wNoise(q2 - vec2(0.,e))) * 0.7;
        vec3 N = normalize(vec3(-grad.x * uWaveAmp, 1.0, -grad.y * uWaveAmp));
        vec3 D = normalize(vW - cameraPosition);        // 相机→水面
        float cosI = clamp(dot(D, N), 0.0, 1.0);        // 与竖直法线夹角
        float F = wFresnelExact(cosI, ${WATER_IOR}, 1.0);
        // 窗内: 逐通道 refract(eta=n_c 含色散夸张), 天空被压缩进窗
        float dR = ${WATER_IOR} + (1.3312 - ${WATER_IOR}) * uDispersion;
        float dB = ${WATER_IOR} + (1.3372 - ${WATER_IOR}) * uDispersion;
        vec3 rR = refract(D, N, dR), rG = refract(D, N, ${WATER_IOR}),
             rB = refract(D, N, dB);
        vec3 skyCol = vec3(skySample(normalize(rR + vec3(0.,1e-4,0.))).r,
                           skySample(normalize(rG + vec3(0.,1e-4,0.))).g,
                           skySample(normalize(rB + vec3(0.,1e-4,0.))).b);
        // 窗外全内反射: 镜面反射深水体积(下行光弱, 呈深青镜面+闪烁)
        vec3 R = reflect(D, N);
        float shimmer = 0.8 + 0.4 * wCaustics(p * 0.30, uT * 0.45);
        vec3 tirCol = mix(uDeep, uVolume, clamp(-R.y, 0.0, 1.0) * 0.75) * shimmer;
        vec3 col = mix(skyCol, tirCol, F) * uBright;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(Math.PI / 2);   // 法线朝下, 相机在水下仰望
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'underwater-surface';
  return { mesh, uniforms, update(t) { uniforms.uT.value = t; } };
}
