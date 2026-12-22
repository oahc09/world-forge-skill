// post-system.js @bound — 可补项系统层: 场景 cubemap IBL + 接触 AO + FXAA + bloom 标定
// 来源: Filament gap-analysis 可补项(接触AO/AA/bloom) + 环境内容(cubemap PMREM 近真实 HDRI)
// 诚实边界: 顶点 AO 是逐物件 bbox 底部接触压暗, 不是 SSAO/烘焙 AO, 不解决物件间遮蔽;
//   FXAA 是简化版 luma FXAA(非 SMAA), 治锯齿不治闪烁; cubemap 是单点环境, 无视差修正。
// 纯函数核可 node 单测, THREE 与 postprocessing 类由调用方注入。
import { makeGTAOPass } from './gtao-system.js';
import { makeSSRPass } from './ssr-system.js';
import { makeSSGIPass, probeStrengthScale } from './ssgi-system.js';
// 单一来源: 透镜偏折公式只在 vfx-gameplay 定义一份 (纯核 lensDeflection
// + GLSL BLACK_HOLE_LENS_GLSL 同构), post 链 import 复用不复制, 防漂移。
// vfx-gameplay 不 import 本文件, 无环。
import { BLACK_HOLE_LENS_GLSL, lensDeflection } from './vfx-gameplay.js';

// ---- bloom 阈值标定(作用于 tonemap 前 HDR 线性值) ----
// 阈值必须 >1 才只让 emissive/太阳盘溢光; 夜景光源 emissive 2-3, 阈值 .8-1;
// 雪景/昼景漫反射可达 1+, 阈值抬到 1.1+ 防整片雪面发光。strength 克制, radius 大而柔。
export const BLOOM_PRESETS = {
  night: { threshold: 0.85, strength: 0.55, radius: 0.65 },
  dusk:  { threshold: 1.0,  strength: 0.4,  radius: 0.6 },
  day:   { threshold: 1.15, strength: 0.28, radius: 0.55 },
  snow:  { threshold: 1.25, strength: 0.22, radius: 0.5 },
};
export const bloomPreset = name => {
  const p = BLOOM_PRESETS[name];
  if (!p) throw new Error('unknown bloom preset: ' + name);
  return { ...p };
};

// ---- 接触 AO 因子(纯函数) ----
// t: 顶点在物件 bbox 内的归一高度(0=底 1=顶); 底部 band 内压暗, smoothstep 过渡。
export const contactAOFactor = (t, strength = 0.45, band = 0.28) => {
  const s = Math.max(0, Math.min(1, t / band));
  const smooth = s * s * (3 - 2 * s);
  return 1 - strength * (1 - smooth);
};

// 逐物件烘焙顶点 AO 到 color 属性(已有 vertexColors 则乘入, 无则新建并开启)。
// 跳过: 透明材质/天空大盒(bbox 对角 > maxDiag)/扁平地面(高度≈0)/非 standard 材质。
// 注意: 共享 geometry 的物件只烘一次(以 geometry 为键), 实例化物件按本地 bbox 算。
export function bakeContactAO(THREE, scene, { strength = 0.45, band = 0.28, maxDiag = 120 } = {}) {
  const done = new Set(); let baked = 0, skipped = 0;
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (!mats.every(m => m && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) && !m.transparent)) { skipped++; return; }
    const geo = o.geometry;
    if (done.has(geo)) return;
    geo.computeBoundingBox();
    const bb = geo.boundingBox, size = new THREE.Vector3(); bb.getSize(size);
    if (size.length() > maxDiag || size.y < 0.05) { skipped++; return; }
    done.add(geo);
    const pos = geo.attributes.position;
    let col = geo.attributes.color;
    if (!col) {
      col = new THREE.BufferAttribute(new Float32Array(pos.count * 3).fill(1), 3);
      geo.setAttribute('color', col);
    }
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getY(i) - bb.min.y) / size.y;
      const f = contactAOFactor(t, strength, band);
      col.setXYZ(i, col.getX(i) * f, col.getY(i) * f, col.getZ(i) * f);
    }
    col.needsUpdate = true;
    for (const m of mats) { m.vertexColors = true; m.needsUpdate = true; }
    baked++;
  });
  return { baked, skipped };
}

// ---- 场景 cubemap IBL ----
// CubeCamera 在指定点渲染场景(HDR 线性, 临时关 tonemap/输出色彩空间/旧 environment 防反馈),
// PMREM 预过滤后设为 scene.environment。反射里有真实场景内容(火光/雪山/建筑), 非空渐变。
// 调用时机: 场景建完、首帧前; 静态场景一次即可。hide: 捕获时隐藏的对象数组(如前景遮挡物)。
export function sceneCubemapIBL(THREE, renderer, scene, {
  position = [0, 3, 0], size = 256, near = 0.5, far = 400, hide = [], intensity = null,
} = {}) {
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(near, far, rt);
  cubeCam.position.set(...position);
  const prevEnv = scene.environment, prevTone = renderer.toneMapping, prevCS = renderer.outputColorSpace;
  scene.environment = null;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const vis = hide.map(o => o.visible); hide.forEach(o => o.visible = false);
  cubeCam.update(renderer, scene);
  hide.forEach((o, i) => o.visible = vis[i]);
  renderer.toneMapping = prevTone; renderer.outputColorSpace = prevCS;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromCubemap(rt.texture).texture;
  scene.environment = env;
  if (intensity !== null) scene.environmentIntensity = intensity;
  pmrem.dispose(); rt.dispose();
  return env;
}

// ---- FXAA(简化 luma 版) + ACES 输出 pass ----
// composer 链: RenderPass(HDR) -> UnrealBloom -> Output(ACES+sRGB) -> FXAA(LDR 上做 AA)。
// 用 composer 时 renderer.toneMapping 须设 NoToneMapping, 由 Output pass 统一做。
export const ACESOutputShader = {
  uniforms: { tDiffuse: { value: null }, uExposure: { value: 1 },
    uVignette: { value: 0 }, uGrain: { value: 0 }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uExposure, uVignette, uGrain, uTime; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb * uExposure;
      c = aces(c); c = mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(0.0031308, c));
      // 暗角(display 空间, 椭圆 falloff; strength .25-.45 克制, 过重压主体)
      float d = distance(vUv, vec2(0.5, 0.46));
      c *= 1.0 - uVignette * smoothstep(0.42, 0.86, d);
      // 胶片颗粒(亮部少暗部多, 防 banding + 梦核/胶片感; .01-.03)
      c += (hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 17.0) - 0.5) * uGrain * (1.0 - dot(c, vec3(0.333)));
      gl_FragColor = vec4(c, 1.0); }`,
};
export const FXAAShader = {
  uniforms: { tDiffuse: { value: null }, uTexel: { value: [1 / 800, 1 / 450] } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uTexel; varying vec2 vUv;
    float luma(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }
    void main(){
      vec3 cC = texture2D(tDiffuse, vUv).rgb;
      float lC = luma(cC);
      float lN = luma(texture2D(tDiffuse, vUv+vec2(0.0,uTexel.y)).rgb);
      float lS = luma(texture2D(tDiffuse, vUv-vec2(0.0,uTexel.y)).rgb);
      float lE = luma(texture2D(tDiffuse, vUv+vec2(uTexel.x,0.0)).rgb);
      float lW = luma(texture2D(tDiffuse, vUv-vec2(uTexel.x,0.0)).rgb);
      float lMin = min(lC, min(min(lN,lS), min(lE,lW)));
      float lMax = max(lC, max(max(lN,lS), max(lE,lW)));
      if (lMax - lMin < max(0.0312, lMax*0.125)) { gl_FragColor = vec4(cC,1.0); return; }
      vec2 dir = vec2(-((lN+lS)*0.5 - lC), ((lE+lW)*0.5 - lC));
      float dirReduce = max((lN+lS+lE+lW)*0.03125, 1.0/128.0);
      float rcp = 1.0/(min(abs(dir.x),abs(dir.y)) + dirReduce);
      dir = clamp(dir*rcp, -8.0, 8.0) * uTexel;
      vec3 cA = 0.5*(texture2D(tDiffuse, vUv+dir*(1.0/3.0-0.5)).rgb
                   + texture2D(tDiffuse, vUv+dir*(2.0/3.0-0.5)).rgb);
      vec3 cB = cA*0.5 + 0.25*(texture2D(tDiffuse, vUv-dir*0.5).rgb
                              + texture2D(tDiffuse, vUv+dir*0.5).rgb);
      float lB = luma(cB);
      gl_FragColor = vec4((lB<lMin||lB>lMax) ? cA : cB, 1.0);
    }`,
};

// ---- bloom 阈值自动标定(纯函数) ----
// 输入场景 HDR 亮度统计(mean/p99, tonemap 前线性值), 输出阈值: 只让 top ~1% 溢光。
// 无统计时用预设; 有统计时 threshold=p99*1.05 夹 [.7,1.6], 防雪景整片发光/夜景无溢光。
export const bloomThresholdFor = ({ mean = 0.4, p99 = 1 } = {}) =>
  Math.max(0.7, Math.min(1.6, Math.max(p99 * 1.05, mean * 2.2)));

// ---- SSAO(深度-only, 法线由深度导数重建) + DOF(深度 CoC gather) ----
// 共同依赖深度预通道: override MeshDepthMaterial(RGBADepthPacking 全通道打包 fragCoordZ)
// 渲染一遍(隐藏 userData.noDepth 物体:
// 粒子/透明件)。代价每帧多一次场景几何提交; 自定义顶点位移(草风动)不进深度, 近似可接受。
// SSAO 边界: 无法线缓冲, 薄片/双面几何法线翻转会漏光; 半径是 view 空间世界单位, 须按场景尺度标定。
// DOF 边界: gather 无前景扩散, 焦点前大物边缘会渗背景色; blur 上限克制(≤10px)时不明显。
export const ssaoKernel = (n = 16, seed = 7) => {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out = [];
  for (let i = 0; i < n; i++) {
    const v = [rnd() * 2 - 1, rnd() * 2 - 1, rnd()];
    const l = Math.hypot(...v) || 1;
    const scale = 0.1 + 0.9 * (i / n) ** 2; // 近样本密、远样本疏
    out.push(v.map(x => x / l * scale));
  }
  return out;
};
const DEPTH_GLSL = `
  uniform sampler2D tDepth; uniform float uNear, uFar;
  uniform mat4 uProjInv;
  // RGBADepthPacking 全通道解包: BasicDepthPacking 只有 8bit, 深度导数法线/GTAO
  // 地平线角会被量化条带污染(2026-12-17 GTAO 诊断实渲地面横纹根因)。
  float readDepth(vec2 uv){
    return dot(texture2D(tDepth, uv), vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0));
  }
  float linZ(float d){ return (2.0*uNear*uFar) / (uFar + uNear - (d*2.0-1.0)*(uFar-uNear)); }
  vec3 viewPos(vec2 uv){
    float d = readDepth(uv);
    vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec4 v = uProjInv * clip;
    return v.xyz / v.w;
  }`;
export const SSAOShader = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uNear: { value: 0.1 },
    uFar: { value: 600 }, uProjInv: { value: null }, uRadius: { value: 1.6 },
    uIntensity: { value: 0.85 }, uBias: { value: 0.025 }, uTexel: { value: [1 / 800, 1 / 450] },
    uProj: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uRadius, uIntensity, uBias;
    uniform vec2 uTexel; uniform mat4 uProj; varying vec2 vUv;
    ${DEPTH_GLSL}
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float d0 = readDepth(vUv);
      if (d0 > 0.9999) { gl_FragColor = vec4(c, 1.0); return; } // 天空不遮蔽
      vec3 P = viewPos(vUv);
      vec3 dx = viewPos(vUv + vec2(uTexel.x, 0.0)) - P;
      vec3 dy = viewPos(vUv + vec2(0.0, uTexel.y)) - P;
      vec3 N = normalize(cross(dx, dy));
      if (dot(N, -P) < 0.0) N = -N; // 朝相机判据: N.z 符号对地板/天花板必错(2026-12-17 实渲查获)
      float ang = hash(vUv * vec2(1920.0, 1080.0)) * 6.2831853;
      vec3 tang = normalize(vec3(cos(ang), sin(ang), 0.0) - N * dot(N, vec3(cos(ang), sin(ang), 0.0)));
      vec3 bitan = cross(N, tang);
      float occ = 0.0; const int K = 16;
      for (int i = 0; i < K; i++) {
        float fi = float(i);
        // 确定性半球方向(与 ssaoKernel 同分布: 近密远疏), 逐像素旋转去条带
        float h1 = hash(vec2(fi, 1.7)), h2 = hash(vec2(fi, 9.2));
        vec3 dir = normalize(vec3(h1*2.0-1.0, h2*2.0-1.0, hash(vec2(fi, 4.3))));
        dir *= 0.1 + 0.9 * (fi / float(K)) * (fi / float(K));
        vec3 sp = P + (tang * dir.x + bitan * dir.y + N * dir.z) * uRadius;
        vec4 clip = uProj * vec4(sp, 1.0);
        vec2 suv = clip.xy / clip.w * 0.5 + 0.5;
        if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
        float sampleZ = -viewPos(suv).z;
        float rangeCheck = smoothstep(0.0, 1.0, uRadius / max(abs(-P.z - sampleZ), 1e-4));
        occ += (sampleZ < -sp.z - uBias ? 1.0 : 0.0) * rangeCheck;
      }
      float ao = 1.0 - uIntensity * occ / float(K);
      gl_FragColor = vec4(c * ao, 1.0);
    }`,
};
export const DOFShader = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uNear: { value: 0.1 },
    uFar: { value: 600 }, uProjInv: { value: null }, uFocus: { value: 18 },
    uRange: { value: 26 }, uMaxBlur: { value: 7 }, uTexel: { value: [1 / 800, 1 / 450] } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uFocus, uRange, uMaxBlur;
    uniform vec2 uTexel; varying vec2 vUv;
    ${DEPTH_GLSL}
    void main(){
      float z = linZ(readDepth(vUv));
      float coc = clamp(abs(z - uFocus) / uRange, 0.0, 1.0);
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      if (coc < 0.02) { gl_FragColor = vec4(c, 1.0); return; }
      vec2 r = uTexel * uMaxBlur * coc;
      vec3 sum = c; float wsum = 1.0;
      const int T = 16;
      for (int i = 0; i < T; i++) {
        float fi = float(i);
        float a = fi * 2.399963; // 黄金角螺旋采样
        float rad = sqrt((fi + 0.5) / float(T));
        vec2 off = vec2(cos(a), sin(a)) * rad * r;
        sum += texture2D(tDiffuse, vUv + off).rgb; wsum += 1.0;
      }
      gl_FragColor = vec4(sum / wsum, 1.0);
    }`,
};


// ---- 黑洞透镜扭曲 + 冲击帧反相/色差 (2026-12-22 post 闭合) ----
// 透镜在 tonemap 前 HDR 域 (DOF 后、Bloom 前): 弯折全部光含辉光源,
// bloom 再对弯折后的亮部溢光; 冲击帧反相/色差在 ACES 后显示域
// (反相 1-c 只在显示值有意义, HDR 域 1-c 会出负色), FXAA 前。
// 两 pass 均 opt-in: makePostChain 不传 lens/impact 时不建 pass,
// 现有链 pass 列表逐位不变; 建了但量为 0 时 shader 恒等采样。
const finiteOr = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
// ±Infinity 钳到 1/0 (包络量语义: Inf=满量; 旧式 finiteOr 回 0
// 使 invert=Infinity 反而关掉反相), NaN 回 0
const clamp01Post = v => v === Infinity ? 1 : v === -Infinity ? 0
  : Math.min(1, Math.max(0, finiteOr(v, 0)));
// center 接受 [x,y] 或 {x,y} (Vector2 直传); 分量非有限回 0.5
const centerOr = c => [finiteOr(c?.[0] ?? c?.x, 0.5),
  finiteOr(c?.[1] ?? c?.y, 0.5)];

// 包络/调用参数 -> lens uniform 纯映射。center: 屏幕 uv; horizon:
// 视界屏幕半径 (以屏幕高为单位, 与 BLACK_HOLE_LENS_GLSL 口径一致,
// radius 为别名); strength 默认沿用 lensDeflection 起始带 0.32;
// aspect = 宽/高。非有限值回退、负半径/强度钳 0, 永不产 NaN。
export function lensUniformsFor({ center, horizon, radius, strength, aspect } = {}) {
  const h = Math.max(0, finiteOr(horizon ?? radius, 0.12));
  return {
    uCenter: centerOr(center),
    uHorizon: h,
    uStrength: Math.max(0, finiteOr(strength, 0.32)),
    // aspect<=0 回 1: 旧式钳 1e-4 使 r 恒小于视界、透镜静默失效
    uAspect: aspect > 0 && Number.isFinite(aspect) ? aspect : 1,
  };
}
// CPU 镜像 (与 shader 同语义, 单测/调用方预演用): 强度或半径为 0、
// 视界内均恒等 (视界内不移采样点, 前景吸积盘不被吃、黑影由几何
// 本体给出); 视界外沿径向外推 lensDeflection 量。
export function lensUvFor(uv, opts = {}) {
  const { uCenter, uHorizon, uStrength, uAspect } = lensUniformsFor(opts);
  const out = [finiteOr(uv?.[0], 0), finiteOr(uv?.[1], 0)];
  if (uStrength <= 0 || uHorizon <= 0) return out;
  const dx = (out[0] - uCenter[0]) * uAspect, dy = out[1] - uCenter[1];
  const r = Math.hypot(dx, dy);
  if (r <= uHorizon) return out;
  const defl = lensDeflection(r, { horizon: uHorizon }, { strength: uStrength });
  // 与 shader 同语义: 采样点钳 [0,1] (旧式大强度 CPU 镜像越界
  // 到 1.16, 与 shader clamp 结果不一致)
  const cl = v => Math.min(1, Math.max(0, v));
  return [cl(out[0] + (dx / r) * defl / uAspect),
    cl(out[1] + (dy / r) * defl)];
}
export const BlackHoleLensShader = {
  uniforms: { tDiffuse: { value: null }, uCenter: { value: [0.5, 0.5] },
    uHorizon: { value: 0.12 }, uStrength: { value: 0.32 },
    uAspect: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uCenter;
    uniform float uHorizon, uStrength, uAspect; varying vec2 vUv;
    ${BLACK_HOLE_LENS_GLSL}
    void main(){
      if (uStrength <= 0.0 || uHorizon <= 0.0) {
        gl_FragColor = texture2D(tDiffuse, vUv); return;
      }
      vec2 suv = clamp(blackHoleLensUv(vUv, uCenter, uHorizon,
        uStrength, uAspect), 0.0, 1.0);
      gl_FragColor = texture2D(tDiffuse, suv);
    }`,
};

// 冲击帧 state 包络 (impactFrameState 的 invert/chroma, 0..1) ->
// shader 参数: uInvert 直通 (显示域 mix 到 1-c); uChroma 换算为
// 径向采样偏移上限 (uv, 画面角部达到上限、边缘中点为上限/√2,
// 中心为 0; shader 因子 √2 使 MAX 名实相符)。量全 0 恒等。
export const IMPACT_CHROMA_MAX_UV = 0.014;
export function impactUniformsFor({ invert = 0, chroma = 0, center } = {}) {
  return {
    uInvert: clamp01Post(invert),
    uChroma: clamp01Post(chroma) * IMPACT_CHROMA_MAX_UV,
    uCenter: centerOr(center),
  };
}
export const impactInvertColor = (c, invert) => {
  const k = clamp01Post(invert);
  return c.map(v => finiteOr(v, 0) * (1 - k) + (1 - finiteOr(v, 0)) * k);
};
export const ImpactFrameShader = {
  uniforms: { tDiffuse: { value: null }, uInvert: { value: 0 },
    uChroma: { value: 0 }, uCenter: { value: [0.5, 0.5] } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uInvert, uChroma;
    uniform vec2 uCenter; varying vec2 vUv;
    void main(){
      if (uInvert <= 0.0 && uChroma <= 0.0) {
        gl_FragColor = texture2D(tDiffuse, vUv); return;
      }
      vec2 off = (vUv - uCenter) * (uChroma * 1.41421356);
      vec3 c = vec3(
        texture2D(tDiffuse, clamp(vUv + off, 0.0, 1.0)).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, clamp(vUv - off, 0.0, 1.0)).b);
      gl_FragColor = vec4(mix(c, 1.0 - c, uInvert), 1.0);
    }`,
};

// 组装 post 链。classes: {EffectComposer, RenderPass, ShaderPass, UnrealBloomPass}(addons 注入)
// exposure: 沿用 EV 标定值(renderer.toneMappingExposure 原值传进来)。
// 链序: Render -> SSAO -> DOF -> Bloom -> ACES(+暗角/颗粒) -> FXAA。
// ssao/dof 任一开启时建深度预通道, depthTexture 暴露给软粒子(particle-system setDepthTexture)。
// msaa: HDR RT 的多重采样数(默认 4, 传 0 关闭)。WebGL2 下默认帧缓冲的 MSAA
// 不作用于渲染目标, RT 未设 samples 时 composer 链使 MSAA 静默失效、只剩 FXAA。
// 分工: MSAA 治几何边缘锯齿(覆盖多采样), FXAA 治静帧残余锯齿,
// 着色/时域闪烁靠 specular AA/TAA(spec/graphics-foundations.md §3), 三者不可互冒。
// ao: 'gtao'(方向性升级, 默认推荐) | 'ssao'(旧各向同性, bypass 对照保留) | false。
//   旧 ssao:true 等价 ao:'ssao'(向后兼容); ao 为对象时 {type:'gtao', radius, ...}。
// lens/impact: 默认关(opt-in 不回归, 不传不建 pass)。lens:true|{center,
//   horizon|radius,strength} 插 DOF 后 Bloom 前 (HDR 域); impact:true|
//   {invert,chroma,center} 插 ACES 后 FXAA 前 (显示域)。运行时用返回的
//   setLens({center,horizon,strength}) / setImpact(state) 喂量 (state 即
//   impactFrameState 返回值); pass 未建时 setter 返回 false 不静默建链。
// ssr/ssgi: 默认关(opt-in 不回归)。链序 Render->AO->SSGI->SSR->DOF->Lens->Bloom->ACES->Impact->FXAA,
//   均在 tonemap 前线性域, 复用深度预通道。SSGI 先于 SSR: 反射采样含近场反弹的
//   颜色; 与 TAA 同开时 TAA 替代 RenderPass, 本链 AO/SSGI/SSR 在累积色后、深度为
//   当前帧(jitter 亚像素差声明)。ssgi 对象可带 {strength, probeStrength, onProbeScale}:
//   同开探针 GI 时回调缩放后 strength(probeStrengthScale 分账, 防双份染色)。
export function makePostChain(THREE, renderer, scene, camera, classes, {
  bloom = 'night', exposure = 1, fxaa = true, msaa = 4,
  ssao = false, ao = null, dof = false, vignette = 0, grain = 0,
  ssr = false, ssgi = false, lens = false, impact = false,
} = {}) {
  const aoOpt = ao ?? (ssao ? (typeof ssao === 'object' ? { type: 'ssao', ...ssao } : { type: 'ssao' }) : false);
  const aoType = aoOpt ? (typeof aoOpt === 'string' ? aoOpt : (aoOpt.type ?? 'gtao')) : false;
  const { EffectComposer, RenderPass, ShaderPass, UnrealBloomPass } = classes;
  const size = renderer.getSize(new THREE.Vector2());
  const pr = renderer.getPixelRatio();
  // HDR 缓冲显式声明 HalfFloat: three r152+ 默认即 HalfFloat, 但旧版/移植引擎
  // 默认 UnsignedByte 会把 >1 的 emissive/太阳盘钳死、bloom 阈值与 ACES 滚降
  // 全部失效且无报错——HDR 管线的前提不许靠默认值猜(spec/render-systems.md §9)。
  const hdrRT = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr,
    { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace, samples: msaa });
  const composer = new EffectComposer(renderer, hdrRT);
  composer.addPass(new RenderPass(scene, camera));

  let depthRT = null, ssaoPass = null, dofPass = null, ssrPass = null, ssgiPass = null;
  if (aoType || dof || ssr || ssgi) {
    depthRT = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr);
    const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depthRT.userData = { depthMat };
  }
  const bindDepth = pass => {
    pass.uniforms.tDepth.value = depthRT.texture;
    pass.uniforms.uNear.value = camera.near;
    pass.uniforms.uFar.value = camera.far;
    pass.uniforms.uProjInv.value = camera.projectionMatrixInverse;
    if (pass.uniforms.uProj) pass.uniforms.uProj.value = camera.projectionMatrix;
    pass.uniforms.uTexel.value = [1 / (size.x * pr), 1 / (size.y * pr)];
  };
  if (aoType === 'gtao') {
    const o = typeof aoOpt === 'object' ? aoOpt : {};
    ssaoPass = makeGTAOPass(THREE, { width: size.x * pr, height: size.y * pr, ...o });
    bindDepth(ssaoPass);
    composer.addPass(ssaoPass);
  } else if (aoType === 'ssao') {
    ssaoPass = new ShaderPass(SSAOShader);
    const o = typeof aoOpt === 'object' ? aoOpt : {};
    if (o.radius) ssaoPass.uniforms.uRadius.value = o.radius;
    if (o.intensity) ssaoPass.uniforms.uIntensity.value = o.intensity;
    bindDepth(ssaoPass);
    composer.addPass(ssaoPass);
  }
  if (ssgi) {
    const o = typeof ssgi === 'object' ? ssgi : {};
    const { onProbeScale, probeStrength = 1, ...rest } = o;
    ssgiPass = makeSSGIPass(THREE, { width: size.x * pr, height: size.y * pr, camera, ...rest });
    bindDepth(ssgiPass);
    composer.addPass(ssgiPass);
    if (typeof onProbeScale === 'function')
      onProbeScale(probeStrengthScale(ssgiPass.strength, probeStrength));
  }
  if (ssr) {
    const o = typeof ssr === 'object' ? ssr : {};
    ssrPass = makeSSRPass(THREE, { width: size.x * pr, height: size.y * pr, scene, camera, ...o });
    bindDepth(ssrPass);
    composer.addPass(ssrPass);
  }
  if (dof) {
    dofPass = new ShaderPass(DOFShader);
    const o = typeof dof === 'object' ? dof : {};
    if (o.focus) dofPass.uniforms.uFocus.value = o.focus;
    if (o.range) dofPass.uniforms.uRange.value = o.range;
    if (o.blur) dofPass.uniforms.uMaxBlur.value = o.blur;
    bindDepth(dofPass);
    composer.addPass(dofPass);
  }
  let lensPass = null;
  if (lens) {
    lensPass = new ShaderPass(BlackHoleLensShader);
    const u = lensUniformsFor({ aspect: size.x / size.y,
      ...(typeof lens === 'object' ? lens : {}) });
    for (const k of Object.keys(u)) lensPass.uniforms[k].value = u[k];
    composer.addPass(lensPass);
  }
  const bp = typeof bloom === 'string' ? bloomPreset(bloom) : bloom;
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), bp.strength, bp.radius, bp.threshold);
  composer.addPass(bloomPass);
  const outPass = new ShaderPass(ACESOutputShader);
  outPass.uniforms.uExposure.value = exposure;
  outPass.uniforms.uVignette.value = vignette;
  outPass.uniforms.uGrain.value = grain;
  composer.addPass(outPass);
  let impactPass = null;
  if (impact) {
    impactPass = new ShaderPass(ImpactFrameShader);
    const u = impactUniformsFor(typeof impact === 'object' ? impact : {});
    for (const k of Object.keys(u)) impactPass.uniforms[k].value = u[k];
    composer.addPass(impactPass);
  }
  let fxaaPass = null;
  if (fxaa) {
    fxaaPass = new ShaderPass(FXAAShader);
    fxaaPass.uniforms.uTexel.value = [1 / (size.x * pr), 1 / (size.y * pr)];
    composer.addPass(fxaaPass);
  }
  renderer.toneMapping = THREE.NoToneMapping; // tonemap 移交 Output pass
  const renderDepth = () => {
    if (!depthRT) return;
    const hidden = [];
    scene.traverse(o => { if (o.userData?.noDepth && o.visible) { o.visible = false; hidden.push(o); } });
    const prevOverride = scene.overrideMaterial, prevTarget = renderer.getRenderTarget();
    scene.overrideMaterial = depthRT.userData.depthMat;
    renderer.setRenderTarget(depthRT);
    renderer.render(scene, camera);
    renderer.setRenderTarget(prevTarget);
    scene.overrideMaterial = prevOverride;
    hidden.forEach(o => o.visible = true);
  };
  // 部分更新: undefined 字段视为未传, 不重置现值 (旧式
  // setLens({strength:0}) 会把 center 重置回 [0.5,0.5])
  const defined = o => Object.fromEntries(
    Object.entries(o ?? {}).filter(([, v]) => v !== undefined));
  const setLens = opts => {
    if (!lensPass) return false;
    const cur = { center: lensPass.uniforms.uCenter.value,
      horizon: lensPass.uniforms.uHorizon.value,
      strength: lensPass.uniforms.uStrength.value,
      aspect: lensPass.uniforms.uAspect.value };
    const u = lensUniformsFor({ ...cur, ...defined(opts) });
    for (const k of Object.keys(u)) lensPass.uniforms[k].value = u[k];
    return true;
  };
  const setImpact = state => {
    if (!impactPass) return false;
    const u = impactUniformsFor({ center: impactPass.uniforms.uCenter.value,
      ...defined(state) });
    for (const k of Object.keys(u)) impactPass.uniforms[k].value = u[k];
    return true;
  };
  return {
    composer, bloomPass, outPass, fxaaPass, ssaoPass, aoPass: ssaoPass, aoType, dofPass, hdrRT,
    ssrPass, ssgiPass, lensPass, impactPass, setLens, setImpact,
    depthTexture: depthRT ? depthRT.texture : null,
    render: (time = 0) => { renderDepth(); outPass.uniforms.uTime.value = time; composer.render(); },
    setSize: (w, h) => {
      composer.setSize(w, h);
      const p = renderer.getPixelRatio();
      if (depthRT) depthRT.setSize(w * p, h * p);
      if (ssaoPass?.setSize && aoType === 'gtao') ssaoPass.setSize(w * p, h * p);
      if (ssrPass) ssrPass.setSize(w * p, h * p);
      if (ssgiPass) ssgiPass.setSize(w * p, h * p);
      if (lensPass && h > 0) lensPass.uniforms.uAspect.value = w / h;
      for (const pass of [ssaoPass, dofPass, fxaaPass, ssrPass, ssgiPass])
        if (pass?.uniforms?.uTexel) pass.uniforms.uTexel.value = [1 / (w * p), 1 / (h * p)];
    },
  };
}
