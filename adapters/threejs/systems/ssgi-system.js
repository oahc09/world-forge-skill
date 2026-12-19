// ssgi-system.js @approx — 半分辨率 SSGI/SSDO 近场反弹 + 探针分账
// 来源: GAMES202 屏幕空间家族(spec/graphics-foundations.md §8,
//   spec/lighting-theory.md GI 分账: 重复计光是第一病灶)。
// 原理: 采样接收点半球内未遮挡方向的屏幕像素颜色作近场(<2m)反弹,
//   遮蔽量 occ 与反弹色 bounce 同源估计; 合成 out = c(1-occ·s) + bounce·occ·s
//   是能量重分配不是加光: 均匀场 bounce=c 时任意 occ/strength 严格不变(单测锁死)。
// 分账: 探针 GI 管远场低频, SSGI 管近场染色; 同开必须降探针 strength
//   (probeStrengthScale 接口 + post 链 onProbeScale 回调), 防双份染色洗白。
// 时域: 自带指数累积(半分辨率历史, alpha 默认 0.25)——不复用 TAA 历史的理由:
//   SSGI 在 TAA 之后链上时输入已是累积色, 再叠 TAA 历史会双重拖尾;
//   自带累积可独立 reset(切镜/相机跳变)。代价: 动态物反弹拖尾有界靠 alpha。
// 诚实边界: 屏外反弹源缺席(回退探针); 无 albedo 缓冲, bounce 按白接收面近似
//   (彩色接收面染色偏强, uReceiverTint 可声明校正); 样本色是已光照色非辐亮度真值。
// 纯函数核可 node 单测, THREE 由调用方注入。

// ---- 纯函数核 ----
// 反弹采样权重: 余弦(接收半球) × 距离衰减(半径内二次衰减, 半径外严格 0)
// × 样本朝向因子 facing=clamp(dot(N_sample, -delta/dist)): 样本面不朝接收点
// 不发光过来(地面样本对地面接收 facing≈0, 防自身亮色主导 bounce 洗白染色)。
export function bounceSampleWeight(dist, cosTheta, radius = 2, facing = 1) {
  if (dist >= radius || cosTheta <= 0 || facing <= 0) return 0;
  const f = 1 - dist / radius;
  return cosTheta * f * f * Math.min(1, facing);
}
// 地平线反弹权重: 单侧地平线仰角 h 的遮蔽占比 0.5·sin²h(与 GTAO 同解析式),
// 该侧反弹色取地平线样本色, 权重即遮蔽占比——遮蔽方向就是反弹方向(SSDO)。
export function horizonBounceWeight(h) {
  const c = Math.min(Math.PI / 2, Math.max(0, h));
  return 0.5 * Math.sin(c) ** 2;
}
// 归一化反弹: 权重加权平均色。不变量: 均匀场任意权重 => 原色(不增能);
// 无有效样本 => fallback 色(回退探针/原色, 不造光)。
export function normalizeBounce(samples, fallback = [0, 0, 0]) {
  let w = 0; const c = [0, 0, 0];
  for (const s of samples) {
    if (s.weight <= 0) continue;
    w += s.weight;
    c[0] += s.color[0] * s.weight; c[1] += s.color[1] * s.weight; c[2] += s.color[2] * s.weight;
  }
  if (w <= 0) return { color: fallback.slice(), totalWeight: 0 };
  return { color: c.map(x => x / w), totalWeight: w };
}
// 合成(能量重分配): out = c(1-occ·s) + bounce·occ·s。
// 不变量: bounce=c => out=c; occ=0 或 s=0 => out=c(bypass 等价)。
export function ssgiComposite(c, bounce, occ, strength = 0.6) {
  const k = Math.min(1, Math.max(0, occ)) * Math.min(1, Math.max(0, strength));
  return c.map((x, i) => x * (1 - k) + bounce[i] * k);
}
// 探针分账: SSGI 同开时探针 strength 缩放(起始带: ssgi 满强度时探针减半, 待标定)。
export function probeStrengthScale(ssgiStrength, base = 1) {
  const s = Math.min(1, Math.max(0, ssgiStrength));
  return base * (1 - 0.5 * s);
}
// 双边上采样权重: 空间距离 + 深度差(深度边缘保反弹边界, 反照率边缘不引导声明)。
export function upsampleWeight(spatialDist, depthDiff, depthSigma = 0.15) {
  return Math.exp(-spatialDist * spatialDist * 2) / (1 + Math.abs(depthDiff) / depthSigma);
}

// ---- SSGI gather shader(半分辨率) ----
// 输出 RGBA: rgb=bounce 色, a=occ。样本: 黄金角螺旋 24 tap, 半径世界单位。
// 样本须在接收切平面上方(cos>0)且距离<radius 才计入(SSDO 遮蔽方向即反弹方向)。
export const SSGIGatherShader = {
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null },
    uNear: { value: 0.1 }, uFar: { value: 600 },
    uProjInv: { value: null }, uProj: { value: null },
    uTexel: { value: [1 / 800, 1 / 450] },
    uRadius: { value: 2.0 }, uOccScale: { value: 1.0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform sampler2D tDepth;
    uniform float uNear, uFar, uRadius, uOccScale;
    uniform mat4 uProjInv; uniform mat4 uProj; uniform vec2 uTexel;
    varying vec2 vUv;
    float readDepth(vec2 uv){
      return dot(texture2D(tDepth, uv), vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0));
    }
    vec3 viewPos(vec2 uv){
      float d = readDepth(uv);
      vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vec4 v = uProjInv * clip;
      return v.xyz / v.w;
    }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float d0 = readDepth(vUv);
      if (d0 > 0.9999) { gl_FragColor = vec4(c, 0.0); return; }
      vec3 P = viewPos(vUv);
      vec3 dx = viewPos(vUv + vec2(uTexel.x, 0.0)) - P;
      vec3 dy = viewPos(vUv + vec2(0.0, uTexel.y)) - P;
      vec3 N = normalize(cross(dx, dy));
      if (dot(N, -P) < 0.0) N = -N;
      float rot = hash(vUv * vec2(1920.0, 1080.0)) * 3.14159265;
      // 地平线切片(与 GTAO 同骨架): 每方向两侧追地平线样本, 遮蔽占比即反弹权重,
      // 地平线样本色即反弹色——遮蔽方向就是反弹方向, 不靠全屏螺旋稀释。
      vec3 bounceSum = vec3(0.0); float occSum = 0.0;
      const int DIRS = 6; const int STEPS = 8;
      for (int di = 0; di < DIRS; di++) {
        float ang = rot + float(di) * 3.14159265 / float(DIRS);
        vec2 dir2 = vec2(cos(ang), sin(ang));
        float hBest[2]; vec3 colBest[2];
        hBest[0] = 0.0; hBest[1] = 0.0; colBest[0] = c; colBest[1] = c;
        for (int si = 1; si <= STEPS; si++) {
          float f = float(si) / float(STEPS);
          float stepWorld = uRadius * pow(f, 1.5);
          float uvStep = stepWorld * uProj[1][1] / (2.0 * max(-P.z, 0.01));
          for (int side = 0; side < 2; side++) {
            float sgn = side == 0 ? 1.0 : -1.0;
            vec2 suv = vUv + dir2 * sgn * uvStep * vec2(uProj[1][1] / uProj[0][0], 1.0);
            if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
            if (readDepth(suv) > 0.9999) continue;
            vec3 S = viewPos(suv);
            vec3 delta = S - P;
            float dist = length(delta);
            if (dist < 1e-4 || dist > uRadius * 1.5) continue;
            float elev = asin(clamp(dot(delta / dist, N), -1.0, 1.0));
            float falloff = 1.0 - smoothstep(uRadius, uRadius * 1.5, dist);
            float h = max(elev - 0.03, 0.0) * falloff;
            if (h > hBest[side]) { hBest[side] = h; colBest[side] = texture2D(tDiffuse, suv).rgb; }
          }
        }
        for (int side = 0; side < 2; side++) {
          float w = 0.5 * pow(sin(min(hBest[side], 1.5708)), 2.0);
          occSum += w; bounceSum += colBest[side] * w;
        }
      }
      float occ = clamp(occSum / float(DIRS) * uOccScale, 0.0, 1.0);
      vec3 bounce = occSum > 1e-5 ? bounceSum / occSum : c;
      gl_FragColor = vec4(bounce, occ);
    }`,
};
// 时域累积 shader: alpha 当前帧 + (1-alpha) 历史(首帧/reset 时 alpha=1)。
export const SSGITemporalShader = {
  uniforms: { tCurrent: { value: null }, tHistory: { value: null }, uAlpha: { value: 0.25 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
  fragmentShader: `uniform sampler2D tCurrent; uniform sampler2D tHistory; uniform float uAlpha;
    varying vec2 vUv;
    void main(){
      vec4 cur = texture2D(tCurrent, vUv);
      vec4 his = texture2D(tHistory, vUv);
      gl_FragColor = mix(his, cur, uAlpha);
    }`,
};
// 合成 shader: 双边上采样 + 能量重分配合成(与纯核 ssgiComposite 同式)。
export const SSGICompositeShader = {
  uniforms: {
    tDiffuse: { value: null }, tSSGI: { value: null }, tDepth: { value: null },
    uNear: { value: 0.1 }, uFar: { value: 600 },
    uTexel: { value: [1 / 800, 1 / 450] }, uSSGITexel: { value: [1 / 400, 1 / 225] },
    uStrength: { value: 0.6 }, uReceiverTint: { value: [1, 1, 1] },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform sampler2D tSSGI; uniform sampler2D tDepth;
    uniform float uNear, uFar, uStrength; uniform vec2 uTexel; uniform vec2 uSSGITexel;
    uniform vec3 uReceiverTint; varying vec2 vUv;
    float linDepth(vec2 uv){
      float d = dot(texture2D(tDepth, uv), vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0));
      return (2.0*uNear*uFar) / (uFar + uNear - (d*2.0-1.0)*(uFar-uNear));
    }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float d0 = dot(texture2D(tDepth, vUv), vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0));
      if (d0 > 0.9999) { gl_FragColor = vec4(c, 1.0); return; }
      float z0 = linDepth(vUv);
      vec4 sum = vec4(0.0); float wSum = 0.0;
      for (int i = 0; i < 4; i++) {
        vec2 off = vec2(float(i==1||i==3 ? 1 : -1), float(i>=2 ? 1 : -1)) * uSSGITexel * 0.5;
        vec2 suv = vUv + off;
        float w = 1.0 / (1.0 + abs(linDepth(suv) - z0) * 6.0);
        sum += texture2D(tSSGI, suv) * w; wSum += w;
      }
      vec4 g = sum / wSum;
      float k = clamp(g.a, 0.0, 1.0) * clamp(uStrength, 0.0, 1.0);
      vec3 bounce = g.rgb * uReceiverTint;
      gl_FragColor = vec4(c * (1.0 - k) + bounce * k, 1.0);
    }`,
};

// SSGI pass(pass-like): 半分辨率 gather + 时域累积 ping-pong + 双边上采样合成。
// opts: {width,height,radius,strength,occScale,temporalAlpha,receiverTint,camera}
// 深度绑定接口与 GTAO 同。reset() 切镜/传送后调用; camera 提供时跳变自动 reset。
export function makeSSGIPass(THREE, { width = 800, height = 450, radius = 2.0,
  strength = 0.6, occScale = 1.0, temporalAlpha = 0.25,
  receiverTint = [1, 1, 1], camera = null } = {}) {
  const hw = Math.max(1, width >> 1), hh = Math.max(1, height >> 1);
  const mkRT = () => new THREE.WebGLRenderTarget(hw, hh,
    { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace });
  let gatherRT = mkRT(), histA = mkRT(), histB = mkRT();
  const gatherMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(SSGIGatherShader.uniforms),
    vertexShader: SSGIGatherShader.vertexShader, fragmentShader: SSGIGatherShader.fragmentShader,
    depthTest: false, depthWrite: false,
  });
  gatherMat.uniforms.uRadius.value = radius;
  gatherMat.uniforms.uOccScale.value = occScale;
  const tempMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(SSGITemporalShader.uniforms),
    vertexShader: SSGITemporalShader.vertexShader, fragmentShader: SSGITemporalShader.fragmentShader,
    depthTest: false, depthWrite: false,
  });
  const compMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(SSGICompositeShader.uniforms),
    vertexShader: SSGICompositeShader.vertexShader, fragmentShader: SSGICompositeShader.fragmentShader,
    depthTest: false, depthWrite: false,
  });
  compMat.uniforms.uStrength.value = strength;
  compMat.uniforms.uReceiverTint.value = receiverTint;
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  const quadScene = new THREE.Scene();
  const quad = new THREE.Mesh(tri, gatherMat);
  quad.frustumCulled = false;
  quadScene.add(quad);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let frames = 0, prevCamPos = null;
  const setTexels = (w, h) => {
    gatherMat.uniforms.uTexel.value = [1 / w, 1 / h];
    compMat.uniforms.uTexel.value = [1 / w, 1 / h];
    compMat.uniforms.uSSGITexel.value = [1 / Math.max(1, w >> 1), 1 / Math.max(1, h >> 1)];
  };
  setTexels(width, height);
  const pass = {
    enabled: true, needsSwap: true, clear: false, renderToScreen: false,
    uniforms: gatherMat.uniforms, gatherMat, compMat, strength, gatherRT,
    debugRT: () => histA, // 诊断读回 bounce/occ(validation 用)
    reset() { frames = 0; },
    setSize(w, h) {
      const a = Math.max(1, w >> 1), b = Math.max(1, h >> 1);
      gatherRT.setSize(a, b); histA.setSize(a, b); histB.setSize(a, b);
      setTexels(w, h); frames = 0;
    },
    render(renderer, writeBuffer, readBuffer) {
      if (camera) {
        const p = camera.position;
        if (prevCamPos && p.distanceTo(prevCamPos) > 5) frames = 0; // 切镜跳变重置
        prevCamPos = p.clone();
        gatherMat.uniforms.uProj.value = camera.projectionMatrix;
        gatherMat.uniforms.uProjInv.value = camera.projectionMatrixInverse;
        gatherMat.uniforms.uNear.value = camera.near;
        gatherMat.uniforms.uFar.value = camera.far;
      }
      for (const k of ['tDepth', 'uNear', 'uFar'])
        compMat.uniforms[k].value = gatherMat.uniforms[k].value;
      const prevRT = renderer.getRenderTarget();
      gatherMat.uniforms.tDiffuse.value = readBuffer.texture;
      quad.material = gatherMat;
      renderer.setRenderTarget(gatherRT);
      renderer.render(quadScene, quadCam);
      // 时域累积: histA=上一帧累积, 写 histB 后交换
      tempMat.uniforms.tCurrent.value = gatherRT.texture;
      tempMat.uniforms.tHistory.value = histA.texture;
      tempMat.uniforms.uAlpha.value = frames === 0 ? 1 : temporalAlpha;
      quad.material = tempMat;
      renderer.setRenderTarget(histB);
      renderer.render(quadScene, quadCam);
      [histA, histB] = [histB, histA];
      frames++;
      compMat.uniforms.tDiffuse.value = readBuffer.texture;
      compMat.uniforms.tSSGI.value = histA.texture;
      quad.material = compMat;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      renderer.render(quadScene, quadCam);
      renderer.setRenderTarget(prevRT);
    },
    dispose() {
      gatherRT.dispose(); histA.dispose(); histB.dispose();
      gatherMat.dispose(); tempMat.dispose(); compMat.dispose(); tri.dispose();
    },
  };
  return pass;
}
