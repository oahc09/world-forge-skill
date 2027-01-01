// ssr-system.js @approx — 屏幕空间反射 + IBL 回退链(回退是本体, 不是附属)
import { fresnelSchlick as schlick } from '../detail/render-kernels.js';
// 来源: GAMES202 屏幕空间家族(spec/graphics-foundations.md §8)。
// 原理: 沿反射方向在深度缓冲步进求交, 命中采样当前帧颜色(粗糙度调 mip 模糊);
//   miss/屏边缘/背面信息不存在, 必须由原色(含 IBL 反射)平滑接管——
//   回退关掉时边缘拉伸条纹可见(bypass 证明回退链必要)。
// 粗糙度来源二选一(代价写清):
//   A) GBuffer-lite 粗糙度预通道(默认, 传 scene): prepareSSRRoughness 把
//      material.roughness 烘进 aRoughness 属性, pass 内多一次几何提交渲单通道;
//      共享 geometry 不同粗糙度时后写覆盖(声明), 蒙皮/实例化/顶点位移不进预通道。
//   B) uniform 掩码(不传 scene): 全场同一粗糙度, 只适合单一反射面场景, 声明边界。
// 诚实边界: 屏外/背面几何无倒影(回退 IBL); 透明物不写深度不参与;
//   步进厚度内薄物会漏/误命中; 法线深度导数重建, 薄片双面会翻。
// 纯函数核可 node 单测, THREE 由调用方注入。

// ---- 纯函数核 ----
// Schlick Fresnel: cosTheta=入射余弦(0 掠射..1 正入射), F0 正入射反射率。
export function fresnelSchlick(cosTheta, f0 = 0.04) {
  return schlick(cosTheta, f0);
}
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// 边缘淡出权重: hit uv 距屏边缘 fadeWidth 内由 0 升到 1(回退链的平滑接管带)。
// 不变量: 中心=1, 边缘=0, 单调; fadeWidth<=0 时恒 1(无淡出=bypass 拉伸)。
export function edgeFadeWeight(uv, fadeWidth = 0.08) {
  if (fadeWidth <= 0) return 1;
  const d = Math.min(uv[0], uv[1], 1 - uv[0], 1 - uv[1]);
  return smoothstep(0, fadeWidth, d);
}
// 粗糙度掩码: roughness>=threshold 时权重严格 0(高粗糙面无 SSR 贡献, 省填充);
// threshold 以下平滑升到 1。起始带 threshold=0.4(spec §8, 待场景标定)。
export function roughnessMask(roughness, threshold = 0.4) {
  if (roughness >= threshold) return 0;
  return 1 - smoothstep(threshold * 0.6, threshold, roughness);
}
// SSR 合成权重: Fresnel × 粗糙度掩码 × 边缘淡出。miss 时调用方传 hit=false => 0,
// 原色(含 IBL)全权接管, 这就是回退链; fallback=false 时边缘淡出强制 1(bypass)。
export function ssrWeight({ hit = true, roughness = 0.15, cosTheta = 0.5, f0 = 0.04,
  uv = [0.5, 0.5], fadeWidth = 0.08, threshold = 0.4, fallback = true } = {}) {
  if (!hit && fallback) return 0;
  const edge = fallback ? edgeFadeWeight(uv, fadeWidth) : 1;
  return fresnelSchlick(cosTheta, f0) * roughnessMask(roughness, threshold) * edge;
}
// 射线步进求交参考实现(与 shader 同算法): view 空间 origin/dir(归一),
// project(p)->uv, depthAt(uv)->表面 view z(负值, 天空返回 null)。
// 线性步进(步长几何增长)+命中后二分细化; thickness=表面后容忍厚度。
// 返回 {hit, uv, point, distance} ; miss 时 uv 为最后采样点(回退关时拉伸采样点)。
export function marchRayDepth({ origin, dir, project, depthAt, steps = 48,
  stepSize = 0.08, growth = 1.08, thickness = 0.35, maxDistance = 60 } = {}) {
  let dist = stepSize, step = stepSize;
  let prev = origin.slice(), prevDist = 0;
  let lastUv = project(origin);
  for (let i = 0; i < steps && dist <= maxDistance; i++) {
    const p = [origin[0] + dir[0] * dist, origin[1] + dir[1] * dist, origin[2] + dir[2] * dist];
    const uv = project(p);
    lastUv = uv;
    if (uv[0] < 0 || uv[0] > 1 || uv[1] < 0 || uv[1] > 1)
      return { hit: false, uv: lastUv, point: p, distance: dist, reason: 'offscreen' };
    const surfZ = depthAt(uv);
    if (surfZ !== null && surfZ !== undefined) {
      const behind = surfZ - p[2]; // >0: 射线已穿到表面之后(view z 越负越远)
      if (behind > 0 && behind < thickness) {
        // 二分细化 prev(表面前)..p(表面后)
        let lo = prevDist, hi = dist, midUv = uv, midP = p;
        for (let k = 0; k < 5; k++) {
          const mid = (lo + hi) / 2;
          midP = [origin[0] + dir[0] * mid, origin[1] + dir[1] * mid, origin[2] + dir[2] * mid];
          midUv = project(midP);
          const sz = depthAt(midUv);
          if (sz !== null && sz !== undefined && sz - midP[2] > 0) hi = mid; else lo = mid;
        }
        return { hit: true, uv: midUv, point: midP, distance: (lo + hi) / 2 };
      }
    }
    prev = p; prevDist = dist;
    step *= growth; dist += step;
  }
  return { hit: false, uv: lastUv, point: prev, distance: dist, reason: 'miss' };
}

// ---- 粗糙度预通道(GBuffer-lite) ----
// 把 material.roughness 烘进 aRoughness 属性(逐 geometry 常量)。
// 共享 geometry 被不同粗糙度材质共用时后写覆盖——调用方须克隆 geometry(声明)。
export function prepareSSRRoughness(scene) {
  let baked = 0;
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    const r = m && typeof m.roughness === 'number' ? m.roughness : 1;
    const count = o.geometry.attributes.position.count;
    const arr = new Float32Array(count).fill(r);
    o.geometry.setAttribute('aRoughness', new o.geometry.attributes.position.constructor(arr, 1));
    baked++;
  });
  return baked;
}

// ---- SSR shader ----
const DEPTH_GLSL = `
  uniform sampler2D tDepth; uniform float uNear, uFar; uniform mat4 uProjInv;
  float readDepth(vec2 uv){
    return dot(texture2D(tDepth, uv), vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0));
  }
  vec3 viewPos(vec2 uv){
    float d = readDepth(uv);
    vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec4 v = uProjInv * clip;
    return v.xyz / v.w;
  }`;
export const SSRShader = {
  uniforms: {
    tDiffuse: { value: null }, tColor: { value: null }, tRoughness: { value: null },
    tDepth: { value: null }, uNear: { value: 0.1 }, uFar: { value: 600 },
    uProjInv: { value: null }, uProj: { value: null }, uTexel: { value: [1 / 800, 1 / 450] },
    uSteps: { value: 48 }, uThickness: { value: 0.35 }, uMaxDistance: { value: 60 },
    uRoughThreshold: { value: 0.4 }, uUniformRoughness: { value: 0.15 },
    uUseRoughnessTex: { value: 0 }, uStrength: { value: 1 }, uFallback: { value: 1 },
    uEdgeFade: { value: 0.08 }, uF0: { value: 0.04 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform sampler2D tColor; uniform sampler2D tRoughness;
    uniform mat4 uProj; uniform vec2 uTexel;
    uniform int uSteps; uniform float uThickness, uMaxDistance, uRoughThreshold;
    uniform float uUniformRoughness, uUseRoughnessTex, uStrength, uFallback, uEdgeFade, uF0;
    varying vec2 vUv;
    ${DEPTH_GLSL}
    vec2 projectUv(vec3 p){
      vec4 clip = uProj * vec4(p, 1.0);
      return clip.xy / clip.w * 0.5 + 0.5;
    }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float d0 = readDepth(vUv);
      if (d0 > 0.9999) { gl_FragColor = vec4(c, 1.0); return; }
      float rough = uUseRoughnessTex > 0.5 ? texture2D(tRoughness, vUv).r : uUniformRoughness;
      // 粗糙度掩码: >=阈值严格零贡献(与纯核 roughnessMask 同式)
      float rMask = rough >= uRoughThreshold ? 0.0
        : 1.0 - smoothstep(uRoughThreshold * 0.6, uRoughThreshold, rough);
      if (rMask <= 0.0) { gl_FragColor = vec4(c, 1.0); return; }
      vec3 P = viewPos(vUv);
      vec3 dx = viewPos(vUv + vec2(uTexel.x, 0.0)) - P;
      vec3 dy = viewPos(vUv + vec2(0.0, uTexel.y)) - P;
      vec3 N = normalize(cross(dx, dy));
      if (dot(N, -P) < 0.0) N = -N;
      vec3 V = normalize(-P);
      vec3 R = reflect(-V, N);
      float cosT = clamp(dot(V, N), 0.0, 1.0);
      float fres = uF0 + (1.0 - uF0) * pow(1.0 - cosT, 5.0);
      // 步进: 起点沿法线偏置防自命中; 步长几何增长 + 逐像素 jitter 打散步进条带
      float stepLen = max(0.015, -P.z * 0.006);
      float jitter = fract(sin(dot(vUv * vec2(1920.0, 1080.0), vec2(12.9898, 78.233))) * 43758.5453);
      float dist = stepLen * (0.5 + jitter); float step = stepLen;
      vec3 prevP = P + N * 0.02; float prevDist = 0.0;
      bool hit = false; vec2 hitUv = vUv; float hitDist = 0.0; vec2 lastUv = vUv;
      for (int i = 0; i < 96; i++) {
        if (i >= uSteps || dist > uMaxDistance) break;
        vec3 p = P + N * 0.02 + R * dist;
        vec2 uv = projectUv(p);
        lastUv = uv;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
        float sd = readDepth(uv);
        if (sd <= 0.9999) {
          vec3 S = viewPos(uv);
          float behind = S.z - p.z;
          // 厚度窗随步长自适应: 步长几何增长后固定厚度会被一步跳过(倒影截断条带)
          if (behind > 0.0 && behind < max(uThickness, step * 2.0)) {
            float lo = prevDist, hi = dist; vec2 midUv = uv;
            for (int k = 0; k < 5; k++) {
              float mid = (lo + hi) * 0.5;
              vec3 mp = P + N * 0.02 + R * mid;
              midUv = projectUv(mp);
              vec3 MS = viewPos(midUv);
              if (MS.z - mp.z > 0.0) hi = mid; else lo = mid;
            }
            hit = true; hitUv = midUv; hitDist = (lo + hi) * 0.5;
            break;
          }
        }
        prevP = p; prevDist = dist;
        step *= 1.05; dist += step;
      }
      // 回退链: miss/边缘由原色(含 IBL)接管; 关回退则钳制采样拉伸(bypass 证明)
      float edgeD = min(min(hitUv.x, hitUv.y), min(1.0 - hitUv.x, 1.0 - hitUv.y));
      float edgeFade = uEdgeFade > 0.0 ? smoothstep(0.0, uEdgeFade, edgeD) : 1.0;
      float facingFade = 1.0 - smoothstep(0.0, 0.5, R.z); // 反射朝相机信息不可靠
      float distFade = 1.0 - smoothstep(uMaxDistance * 0.7, uMaxDistance, hitDist);
      float w;
      vec2 sampleUv;
      if (hit) {
        w = fres * rMask * distFade * facingFade * (uFallback > 0.5 ? edgeFade : 1.0);
        sampleUv = uFallback > 0.5 ? hitUv : clamp(hitUv, 0.001, 0.999);
      } else if (uFallback > 0.5) {
        gl_FragColor = vec4(c, 1.0); return; // IBL 回退: 原色全权
      } else {
        w = fres * rMask; // 无回退: 边缘钳制色拉伸进反射区
        sampleUv = clamp(lastUv, 0.001, 0.999);
      }
      float bias = rough * 4.0; // 粗糙度调 mip 模糊
      vec3 hitColor = texture2D(tColor, sampleUv, bias).rgb;
      gl_FragColor = vec4(mix(c, hitColor, clamp(w * uStrength, 0.0, 1.0)), 1.0);
    }`,
};
const COPY_SHADER = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ gl_FragColor=texture2D(tDiffuse,vUv); }',
};

// SSR pass(pass-like, EffectComposer 兼容)。opts:
// {width,height,scene,camera,steps,thickness,maxDistance,roughThreshold,
//  uniformRoughness,strength,fallback,edgeFade,f0}
// 传 scene 时启用粗糙度预通道(自动 prepareSSRRoughness); 不传用 uniform 掩码。
// 深度绑定接口与 GTAO 同(bindDepth 写 uniforms tDepth/uNear/uFar/uProjInv/uProj/uTexel)。
export function makeSSRPass(THREE, { width = 800, height = 450, scene = null, camera = null,
  steps = 48, thickness = 0.35, maxDistance = 60, roughThreshold = 0.4,
  uniformRoughness = 0.15, strength = 1, fallback = true, edgeFade = 0.08, f0 = 0.04 } = {}) {
  const colorRT = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    generateMipmaps: true,
  });
  const roughRT = scene ? new THREE.WebGLRenderTarget(width, height,
    { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace }) : null;
  if (scene) prepareSSRRoughness(scene);
  const roughMat = new THREE.ShaderMaterial({
    vertexShader: 'attribute float aRoughness; varying float vR; void main(){ vR=aRoughness; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying float vR; void main(){ gl_FragColor=vec4(vR,0.0,0.0,1.0); }',
  });
  const copyMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(COPY_SHADER.uniforms),
    vertexShader: COPY_SHADER.vertexShader, fragmentShader: COPY_SHADER.fragmentShader,
    depthTest: false, depthWrite: false,
  });
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(SSRShader.uniforms),
    vertexShader: SSRShader.vertexShader, fragmentShader: SSRShader.fragmentShader,
    depthTest: false, depthWrite: false,
  });
  Object.assign(mat.uniforms, {});
  mat.uniforms.uSteps.value = steps;
  mat.uniforms.uThickness.value = thickness;
  mat.uniforms.uMaxDistance.value = maxDistance;
  mat.uniforms.uRoughThreshold.value = roughThreshold;
  mat.uniforms.uUniformRoughness.value = uniformRoughness;
  mat.uniforms.uStrength.value = strength;
  mat.uniforms.uFallback.value = fallback ? 1 : 0;
  mat.uniforms.uEdgeFade.value = edgeFade;
  mat.uniforms.uF0.value = f0;
  mat.uniforms.uUseRoughnessTex.value = scene ? 1 : 0;
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  const quadScene = new THREE.Scene();
  const quad = new THREE.Mesh(tri, copyMat);
  quad.frustumCulled = false;
  quadScene.add(quad);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pass = {
    enabled: true, needsSwap: true, clear: false, renderToScreen: false,
    uniforms: mat.uniforms, colorRT, roughRT, mat,
    setFallback(v) { mat.uniforms.uFallback.value = v ? 1 : 0; },
    setSize(w, h) {
      colorRT.setSize(w, h);
      if (roughRT) roughRT.setSize(w, h);
      mat.uniforms.uTexel.value = [1 / w, 1 / h];
    },
    render(renderer, writeBuffer, readBuffer) {
      const prevRT = renderer.getRenderTarget();
      // 1) 颜色拷入 mip RT(粗糙度模糊采样源)
      copyMat.uniforms.tDiffuse.value = readBuffer.texture;
      quad.material = copyMat;
      renderer.setRenderTarget(colorRT);
      renderer.render(quadScene, quadCam);
      // 2) 粗糙度预通道(隐藏 noDepth 件, 与深度预通道同纪律)
      if (scene && camera) {
        const hidden = [];
        scene.traverse(o => { if (o.userData?.noDepth && o.visible) { o.visible = false; hidden.push(o); } });
        const prevOverride = scene.overrideMaterial;
        const prevClear = new THREE.Color(); renderer.getClearColor(prevClear);
        const prevAlpha = renderer.getClearAlpha();
        scene.overrideMaterial = roughMat;
        renderer.setClearColor(0xffffff, 1); // 背景粗糙度=1 不反射
        renderer.setRenderTarget(roughRT);
        renderer.render(scene, camera);
        scene.overrideMaterial = prevOverride;
        renderer.setClearColor(prevClear, prevAlpha);
        hidden.forEach(o => o.visible = true);
        mat.uniforms.tRoughness.value = roughRT.texture;
        mat.uniforms.uProj.value = camera.projectionMatrix;
        mat.uniforms.uProjInv.value = camera.projectionMatrixInverse;
        mat.uniforms.uNear.value = camera.near;
        mat.uniforms.uFar.value = camera.far;
      }
      // 3) SSR 合成
      mat.uniforms.tDiffuse.value = readBuffer.texture;
      mat.uniforms.tColor.value = colorRT.texture;
      quad.material = mat;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      renderer.render(quadScene, quadCam);
      renderer.setRenderTarget(prevRT);
    },
    dispose() {
      colorRT.dispose(); if (roughRT) roughRT.dispose();
      mat.dispose(); copyMat.dispose(); roughMat.dispose(); tri.dispose();
    },
  };
  mat.uniforms.uTexel.value = [1 / width, 1 / height];
  return pass;
}
