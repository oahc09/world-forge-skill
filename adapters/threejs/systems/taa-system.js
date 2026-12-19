// taa-system.js @approx — TAA 三件套: Halton jitter + 历史重投影 + 钳制 resolve
// 来源: GAMES202 抗锯齿/时域累积 + detail/render-kernels taaResolve 深学验证
//   (静止误差 (1-α)^t、交替噪声方差 0.25->0.00069、无钳制突变 1 帧只跟上 10%)。
// 三件套缺一不可(spec/graphics-foundations.md §3):
//   (a) jitter: Halton(2,3) 亚像素偏移投影矩阵, 帧序号驱动、确定性可复现;
//       无 jitter 纯累积只是模糊, 不是抗锯齿(bypass 实渲对照)。
//   (b) 重投影: 深度反投影到世界 + 上一帧 VP 投回历史 UV。动态物无 motion
//       vector 时历史位置错误(失效区), 靠邻域钳制+深度拒绝把鬼影幅度有界化;
//       motionTexture 接口预留(velocity 以 UV/帧为单位, prevUV = uv - velocity)。
//   (c) resolve: α·current + (1-α)·clamp(history, 当前帧 3x3 邻域 mean±γσ),
//       累积数学与 render-kernels taaResolve 同(kernel 为 AABB 钳制版,
//       实渲 AABB 界太松方差只降 21%, 改方差钳制)。α 小闪烁低但鬼影慢衰,
//       方差-鬼影同一旋钮两端。历史 alpha 通道存上一帧深度做深度拒绝。
// 集成: 作为 EffectComposer 的首个 Pass 替代 RenderPass, 在 tonemap 前的
//   HDR 线性域累积(tonemap 非线性, 在 LDR 域累积会系统性偏色/偏亮; 代价是
//   HalfFloat 历史 x2 + 当前帧 RT 的显存与带宽)。链序:
//   TAAPass -> (SSAO/DOF 需深度另议) -> Bloom -> ACES Output -> [FXAA 关]。
//   TAA 开时 FXAA 必须关(双重模糊, 且 FXAA 治的静帧锯齿 TAA 已治);
//   MSAA 与 TAA 二选一: 本件当前帧 RT samples=0(jitter 多帧采样替代覆盖
//   多采样), 同开收益重叠且深度纹理与多重采样 RT 组合在 WebGL2 受限。
// 诚实边界: alpha 镂空(叶卡)边缘历史拒绝靠深度差, 细叶仍可能爬行;
//   透明物不写深度, 重投影按其后表面算, 快速透明运动会拖尾;
//   真机帧时间 UNVERIFIED(SwiftShader 只证正确性不证性能)。
// 纯函数核(Halton/矩阵/重投影/resolve 像素)可 node 单测, THREE 与 Pass 注入。

// ---- 纯函数核 ----

// Halton 序列第 index 项(index>=1), base 2/3 为经典 jitter 对。
export function halton(index, base) {
  let f = 1, r = 0, i = index;
  while (i > 0) { f /= base; r += f * (i % base); i = Math.floor(i / base); }
  return r;
}

// 第 frame 帧的亚像素偏移(像素单位, 每轴 ∈ (-0.5, 0.5))。frame 从 0 起,
// 内部 index=frame+1 避开 Halton(0)=0 的零偏移帧。确定性: 同 frame 同偏移。
export function jitterPixelOffset(frame) {
  return [halton(frame + 1, 2) - 0.5, halton(frame + 1, 3) - 0.5];
}

// 期望的图像 NDC 位移: x 向右为正, y 像素向下为正故 NDC 取负。
export function jitterNDC(frame, width, height) {
  const [px, py] = jitterPixelOffset(frame);
  return [2 * px / width, -2 * py / height];
}

// 把 jitter 写进投影矩阵 elements(列主序, three Matrix4.elements 布局)。
// clip.x 含 e[8]*z_view, w=-z_view, 故 NDC 位移 = -Δe[8]; 要位移 d 须 Δe[8]=-d。
// 返回恢复函数。调用方须在渲染后立即恢复, 防污染后续 pass/拾取。
export function applyJitterToProjection(elements, frame, width, height) {
  const [dx, dy] = jitterNDC(frame, width, height);
  const e8 = elements[8], e9 = elements[9];
  elements[8] = e8 - dx;
  elements[9] = e9 - dy;
  return () => { elements[8] = e8; elements[9] = e9; };
}

// 列主序 4x4 乘法 c = a·b。
export function mat4Multiply(a, b) {
  const c = new Array(16).fill(0);
  for (let col = 0; col < 4; col++)
    for (let row = 0; row < 4; row++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + row] * b[col * 4 + k];
      c[col * 4 + row] = s;
    }
  return c;
}

// 通用 4x4 求逆(Gauss-Jordan 带主元, 列主序进出)。奇异返回 null。
// 每帧一次的 CPU 成本可忽略, 正确性优先于伴随矩阵手写公式。
export function mat4Invert(m) {
  // 转行主序增广矩阵 [A|I]
  const a = [];
  for (let r = 0; r < 4; r++) {
    a.push([]);
    for (let c = 0; c < 4; c++) a[r].push(m[c * 4 + r]);
    for (let c = 0; c < 4; c++) a[r].push(r === c ? 1 : 0);
  }
  for (let col = 0; col < 4; col++) {
    let pivot = col;
    for (let r = col + 1; r < 4; r++)
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    if (Math.abs(a[pivot][col]) < 1e-12) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const d = a[col][col];
    for (let c = 0; c < 8; c++) a[col][c] /= d;
    for (let r = 0; r < 4; r++) {
      if (r === col) continue;
      const f = a[r][col];
      if (f === 0) continue;
      for (let c = 0; c < 8; c++) a[r][c] -= f * a[col][c];
    }
  }
  const out = new Array(16);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++) out[c * 4 + r] = a[r][4 + c];
  return out;
}

export function transformPoint(m, [x, y, z]) {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [
    (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
    (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
    (m[2] * x + m[6] * y + m[10] * z + m[14]) / w,
  ];
}

// 当前帧像素 (uv, depth01) -> 上一帧 UV。invVPCurrent 须含本帧 jitter
// (像素实际采样位置), prevVP 为上一帧无 jitter 的 VP(历史图无偏移)。
// 不变量: 相机恒等且无 jitter 时 prevUV === uv。
export function reprojectUV(uv, depth01, invVPCurrent, prevVP) {
  const clip = [uv[0] * 2 - 1, uv[1] * 2 - 1, depth01 * 2 - 1];
  const world = transformPoint(invVPCurrent, clip);
  const prevClip = transformPoint(prevVP, world);
  return [prevClip[0] * 0.5 + 0.5, prevClip[1] * 0.5 + 0.5];
}

// 单像素 resolve, 与 render-kernels taaResolve 同数学。
export function resolvePixel(current, history, lo, hi, alpha, clampHistory = true) {
  return current.map((v, k) => {
    let h = history[k];
    if (clampHistory) h = Math.min(Math.max(h, lo[k]), hi[k]);
    return alpha * v + (1 - alpha) * h;
  });
}

// 方差钳制界: 当前帧 3x3 邻域 mean ± gamma·sigma(逐通道)。
// 比 AABB 钳制紧得多: AABB 界由最极端邻居定, 历史几乎不被钳、当前帧
// 噪声经 alpha 注入后又被历史带回(实渲: AABB 版平移方差只降 21%,
// 关钳制降 55% 但拖尾; 方差钳制在两者间取平衡, gamma 待标定默认 1)。
export function varianceClipBounds(samples, gamma = 1.0) {
  const n = samples.length;
  const mean = [0, 0, 0], mean2 = [0, 0, 0];
  for (const s of samples) for (let k = 0; k < 3; k++) { mean[k] += s[k] / n; mean2[k] += s[k] * s[k] / n; }
  const lo = [], hi = [];
  for (let k = 0; k < 3; k++) {
    const sigma = Math.sqrt(Math.max(mean2[k] - mean[k] * mean[k], 0));
    lo.push(mean[k] - gamma * sigma);
    hi.push(mean[k] + gamma * sigma);
  }
  return { lo, hi, mean };
}

// 相机跳变判定(纯函数): 位移超阈值或朝向夹角过大 -> 历史全失效须重置。
// 阈值世界单位/余弦, 须按场景尺度标定(默认位移 5m、夹角约 25°)。
export function cameraJumped(prevPos, prevFwd, pos, fwd, { maxDist = 5, minDot = 0.9 } = {}) {
  if (!prevPos) return true;
  const d = Math.hypot(pos[0] - prevPos[0], pos[1] - prevPos[1], pos[2] - prevPos[2]);
  const dot = prevFwd[0] * fwd[0] + prevFwd[1] * fwd[1] + prevFwd[2] * fwd[2];
  return d > maxDist || dot < minDot;
}

// ---- GPU pass ----

export const TAA_RESOLVE_SHADER = {
  uniforms: {
    tCurrent: { value: null }, tHistory: { value: null }, tDepth: { value: null },
    tMotion: { value: null }, uUseMotion: { value: 0 },
    uInvVP: { value: null }, uPrevVP: { value: null },
    uTexel: { value: [1 / 800, 1 / 450] }, uAlpha: { value: 0.1 },
    uClamp: { value: 1 }, uReset: { value: 1 }, uDepthReject: { value: 0.05 },
    uClipGamma: { value: 1.0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
  fragmentShader: `
    uniform sampler2D tCurrent, tHistory, tDepth, tMotion;
    uniform float uUseMotion, uAlpha, uClamp, uReset, uDepthReject, uClipGamma;
    uniform mat4 uInvVP, uPrevVP;
    uniform vec2 uTexel;
    varying vec2 vUv;
    void main(){
      vec3 cur = texture2D(tCurrent, vUv).rgb;
      float depth = texture2D(tDepth, vUv).x;
      vec2 prevUv;
      if (uUseMotion > 0.5) {
        prevUv = vUv - texture2D(tMotion, vUv).xy;
      } else {
        vec4 clip = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
        vec4 world = uInvVP * clip; world /= world.w;
        vec4 prevClip = uPrevVP * world; prevClip /= prevClip.w;
        prevUv = prevClip.xy * 0.5 + 0.5;
      }
      float alpha = uAlpha;
      if (uReset > 0.5 || prevUv.x < 0.0 || prevUv.x > 1.0 || prevUv.y < 0.0 || prevUv.y > 1.0)
        alpha = 1.0;
      vec4 hist = texture2D(tHistory, prevUv);
      // 深度拒绝: 历史 alpha 存上一帧深度(非线性), 差过大说明遮挡关系变了
      if (abs(hist.a - depth) > uDepthReject) alpha = 1.0;
      vec3 h = hist.rgb;
      if (uClamp > 0.5) {
        // 方差钳制: 历史钳进当前邻域 mean ± gamma*sigma(比 AABB 紧, 见纯函数注释)
        vec3 m1 = vec3(0.0), m2 = vec3(0.0);
        for (int dy = -1; dy <= 1; dy++)
          for (int dx = -1; dx <= 1; dx++) {
            vec3 c = texture2D(tCurrent, vUv + vec2(float(dx), float(dy)) * uTexel).rgb;
            m1 += c; m2 += c * c;
          }
        m1 /= 9.0; m2 /= 9.0;
        vec3 sigma = sqrt(max(m2 - m1 * m1, vec3(0.0)));
        h = clamp(h, m1 - uClipGamma * sigma, m1 + uClipGamma * sigma);
      }
      gl_FragColor = vec4(mix(h, cur, alpha), depth);
    }`,
};

const COPY_SHADER = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv;' +
    'void main(){ gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb, 1.0); }',
};

// 创建 TAA Pass。classes: {Pass}(three/addons/postprocessing/Pass.js 注入);
// 无 Pass 时退化为同签名独立对象(可手动 pass.render(renderer, null, null)
// 并设 pass.renderToScreen=true 直出屏幕, 此时输出为 HDR 线性未 tonemap,
// 仅供诊断; 正式链请走 composer + ACES Output)。
// opts: width/height(绘制缓冲像素), alpha(0.1 起步待标定), jitter/clamp
//   开关(bypass 对照), depthReject, jumpDist/jumpDot, motionTexture。
export function createTAAPass(THREE, scene, camera, classes = {}, opts = {}) {
  const Base = classes.Pass || class {};
  const {
    width = 800, height = 450, alpha = 0.1,
    jitter = true, clamp = true, depthReject = 0.05, clipGamma = 1.0,
    jumpDist = 5, jumpDot = 0.9, motionTexture = null,
  } = opts;

  const makeRT = (w, h, withDepth = false) => {
    const rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: withDepth, samples: 0,
    });
    if (withDepth) {
      rt.depthTexture = new THREE.DepthTexture(w, h);
      rt.depthTexture.type = THREE.UnsignedIntType;
    }
    return rt;
  };

  class TAAPass extends Base {
    constructor() {
      super();
      this.needsSwap = true;
      this.renderToScreen = false;
      this.alpha = alpha;
      this.jitterEnabled = jitter;
      this.clampEnabled = clamp;
      this.frame = 0;
      this._w = width; this._h = height;
      this._currentRT = makeRT(width, height, true);
      this._historyRT = [makeRT(width, height), makeRT(width, height)];
      this._histIdx = 0;
      this._prevVP = null;
      this._prevPos = null; this._prevFwd = null;
      this._forceReset = true;
      const quadGeo = new THREE.PlaneGeometry(2, 2);
      this._quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this._resolveMat = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.clone(TAA_RESOLVE_SHADER.uniforms),
        vertexShader: TAA_RESOLVE_SHADER.vertexShader,
        fragmentShader: TAA_RESOLVE_SHADER.fragmentShader,
        depthTest: false, depthWrite: false,
      });
      this._copyMat = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.clone(COPY_SHADER.uniforms),
        vertexShader: COPY_SHADER.vertexShader,
        fragmentShader: COPY_SHADER.fragmentShader,
        depthTest: false, depthWrite: false,
      });
      this._quad = new THREE.Mesh(quadGeo, this._resolveMat);
      this._quad.frustumCulled = false;
      this._quadScene = new THREE.Scene();
      this._quadScene.add(this._quad);
      if (motionTexture) this.setMotionTexture(motionTexture);
      this._depthReject = depthReject;
      this.clipGamma = clipGamma;
      this._jump = { maxDist: jumpDist, minDot: jumpDot };
    }
    setMotionTexture(tex) {
      this._resolveMat.uniforms.tMotion.value = tex;
      this._resolveMat.uniforms.uUseMotion.value = tex ? 1 : 0;
    }
    reset() { this._forceReset = true; }
    setSize(w, h) {
      if (w === this._w && h === this._h) return;
      this._w = w; this._h = h;
      this._currentRT.setSize(w, h);
      for (const rt of this._historyRT) rt.setSize(w, h);
      this._forceReset = true;
    }
    dispose() {
      this._currentRT.dispose();
      for (const rt of this._historyRT) rt.dispose();
      this._resolveMat.dispose(); this._copyMat.dispose();
      this._quad.geometry.dispose();
    }
    render(renderer, writeBuffer, readBuffer) {
      camera.updateMatrixWorld();
      const view = [...camera.matrixWorldInverse.elements];
      const projClean = [...camera.projectionMatrix.elements];
      const pos = [camera.matrixWorld.elements[12], camera.matrixWorld.elements[13], camera.matrixWorld.elements[14]];
      const fwd = [-camera.matrixWorld.elements[8], -camera.matrixWorld.elements[9], -camera.matrixWorld.elements[10]];
      const jumped = cameraJumped(this._prevPos, this._prevFwd, pos, fwd, this._jump);
      const reset = this._forceReset || jumped || !this._prevVP;

      // (a) jitter 后渲染当前帧到 HDR RT(带深度纹理)
      let restore = null;
      if (this.jitterEnabled)
        restore = applyJitterToProjection(camera.projectionMatrix.elements, this.frame, this._w, this._h);
      const projJittered = [...camera.projectionMatrix.elements];
      const prevTarget = renderer.getRenderTarget();
      renderer.setRenderTarget(this._currentRT);
      renderer.render(scene, camera);
      if (restore) restore();

      // (b)+(c) 重投影 + 钳制 resolve 到历史 ping-pong 的下一张
      const vpJittered = mat4Multiply(projJittered, view);
      const invVP = mat4Invert(vpJittered);
      const vpClean = mat4Multiply(projClean, view);
      const u = this._resolveMat.uniforms;
      u.tCurrent.value = this._currentRT.texture;
      u.tDepth.value = this._currentRT.depthTexture;
      u.tHistory.value = this._historyRT[this._histIdx].texture;
      u.uInvVP.value = new THREE.Matrix4().fromArray(invVP);
      u.uPrevVP.value = new THREE.Matrix4().fromArray(this._prevVP || vpClean);
      u.uTexel.value = [1 / this._w, 1 / this._h];
      u.uAlpha.value = this.alpha;
      u.uClamp.value = this.clampEnabled ? 1 : 0;
      u.uReset.value = reset ? 1 : 0;
      u.uDepthReject.value = this._depthReject;
      u.uClipGamma.value = this.clipGamma;
      const nextIdx = 1 - this._histIdx;
      this._quad.material = this._resolveMat;
      renderer.setRenderTarget(this._historyRT[nextIdx]);
      renderer.render(this._quadScene, this._quadCam);

      // 输出 resolved HDR 到 composer 的 writeBuffer(或屏幕, 诊断用)
      this._copyMat.uniforms.tDiffuse.value = this._historyRT[nextIdx].texture;
      this._quad.material = this._copyMat;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      renderer.render(this._quadScene, this._quadCam);
      renderer.setRenderTarget(prevTarget);

      this._histIdx = nextIdx;
      this._prevVP = vpClean;
      this._prevPos = pos; this._prevFwd = fwd;
      this._forceReset = false;
      this.frame++;
      this.lastReset = reset;
    }
  }
  return new TAAPass();
}
