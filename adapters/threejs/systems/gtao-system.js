// gtao-system.js @approx — GTAO 地平线遮蔽 + bent normal + 多反弹染色
// 来源: GAMES202 讲10-11 原理推导(spec/graphics-foundations.md §7,
//   spec/lighting-theory.md §7 AO/GI 分账)。
// 与旧 SSAO(post-system, 各向同性标量压暗)的区别: 沿多方向切片步进求地平线角,
//   遮蔽带方向性, 并输出 bent normal(未遮挡锥平均方向)调制间接光方向——
//   朝墙侧暗、朝空侧亮, 不是均匀灰。旧 SSAO 保留作 bypass 对照不删。
// 分账纪律: AO 只压间接光可见性; 多反弹项把压暗量按近场颜色染色回补(SSDO 廉价版),
//   与探针 GI 同开时总压暗封顶(meanLum 变化 ≤10% 起始带), 防双计脏黑/洗白。
// 诚实边界: 屏幕空间信息上限=当前帧可见表面, 屏外遮挡缺席; 法线由深度导数重建
//   (薄片/双面会翻); bent normal 在 pass 域以环境主方向近似调制(非材质域重光照,
//   代价: 只调间接光强弱不改其颜色分布); 半分辨率+双边上采样引导图为深度,
//   反照率边缘不引导(深度边缘 ⊇ 遮蔽边缘时成立)。
// 纯函数核可 node 单测, THREE 由调用方注入。

// ---- 纯函数核 ----
// 单侧地平线遮蔽解析式: 地平线仰角 h(弧度, 0=切平面无遮挡, π/2=全遮挡)时,
// 该侧半方位被挡的余弦加权立体角占比 = 0.5·sin²h(推导: ∫cosθdω/π,
// 方位半程 Δφ=π, 极角 θ∈[π/2−h, π/2] => 0.5·sin²h)。h=π/2 => 0.5(半球挡一半)。
export function horizonOcclusion(h) {
  const c = Math.min(Math.PI / 2, Math.max(0, h));
  return 0.5 * Math.sin(c) ** 2;
}

// 切片 visibility: 两侧地平线 hPos/hNeg 各占半方位, vis = 1 − occ(hPos) − occ(hNeg)。
// 不变量: 无遮挡=1; 两侧全遮挡=0; 单侧全遮挡(贴墙)=0.5。
export function sliceVisibility(hPos, hNeg) {
  return Math.min(1, Math.max(0, 1 - horizonOcclusion(hPos) - horizonOcclusion(hNeg)));
}

// bent normal: 未遮挡锥平均方向。两侧地平线不对称时平均方向朝未遮挡侧偏转,
// 偏转角 tilt=(hNeg−hPos)/2(正侧遮挡大 => 朝负侧偏, 符号单测锁死)。
// normal/tangent 须正交归一; 返回归一向量。
export function bentNormalFromHorizons(normal, tangent, hPos, hNeg) {
  const tilt = (hNeg - hPos) / 2;
  const c = Math.cos(tilt), s = Math.sin(tilt);
  const v = [normal[0] * c + tangent[0] * s,
             normal[1] * c + tangent[1] * s,
             normal[2] * c + tangent[2] * s];
  const l = Math.hypot(...v) || 1;
  return v.map(x => x / l);
}

// 多反弹 AO(Jimenez GTAO multi-bounce 多项式拟合): 把 visibility 按 albedo 染色回补。
// 不变量: vis=1 => ≈1(任意 albedo); albedo=0 => ≈vis(无反弹); vis 小+albedo 高 => >vis。
export function multiBounceAO(visibility, albedo) {
  const x = Math.min(1, Math.max(0, visibility));
  const a = 2.0404 * albedo - 0.3324;
  const b = -4.7951 * albedo + 0.6417;
  const c = 2.7552 * albedo + 0.6903;
  return Math.min(1, Math.max(x, ((x * a + b) * x + c) * x));
}

// 染色比: 多反弹开/关的通道比。strength=0 => 恒 1(bypass 等价, 单测锁死)。
export function multiBounceTint(visibility, albedoRGB, strength = 1) {
  if (strength <= 0 || visibility <= 0) return [1, 1, 1];
  return albedoRGB.map(a => {
    const mb = multiBounceAO(visibility, a);
    return 1 + strength * (mb / visibility - 1);
  });
}

// ---- GTAO shader(深度输入, 法线深度导数重建) ----
// 输出 RGBA: rgb=bent normal(view 空间, 编码 *0.5+0.5), a=visibility。
// 切片方向数/步进由 uniform 控制上限(循环常量), 逐像素旋转去条带(确定性 hash)。
export const GTAOShader = {
  uniforms: {
    tDepth: { value: null }, uNear: { value: 0.1 }, uFar: { value: 600 },
    uProjInv: { value: null }, uProj: { value: null },
    uRadius: { value: 1.6 }, uIntensity: { value: 1.0 },
    uTexel: { value: [1 / 800, 1 / 450] }, uDirections: { value: 4 }, uSteps: { value: 6 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
  fragmentShader: `
    uniform sampler2D tDepth; uniform float uNear, uFar, uRadius, uIntensity;
    uniform mat4 uProjInv; uniform mat4 uProj; uniform vec2 uTexel;
    uniform int uDirections; uniform int uSteps;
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
      float d0 = readDepth(vUv);
      if (d0 > 0.9999) { gl_FragColor = vec4(0.5,0.5,1.0,1.0); return; }
      vec3 P = viewPos(vUv);
      vec3 dx = viewPos(vUv + vec2(uTexel.x,0.0)) - P;
      vec3 dy = viewPos(vUv + vec2(0.0,uTexel.y)) - P;
      vec3 N = normalize(cross(dx,dy));
      if (dot(N, -P) < 0.0) N = -N; // 朝相机判据: N.z 符号对地板/天花板必错(2026-12-17 实渲查获)
      float rot = hash(vUv * vec2(1920.0,1080.0)) * 3.14159265;
      float visSum = 0.0; vec3 bentSum = vec3(0.0);
      for (int di = 0; di < 8; di++) {
        if (di >= uDirections) break;
        float ang = rot + float(di) * 3.14159265 / float(uDirections);
        vec2 dir2 = vec2(cos(ang), sin(ang));
        // 切片平面基: 屏幕方向 dir2 对应的 view 切向(近似: 用 dx/dy 组合归一)
        vec3 T = normalize(dx * dir2.x * 40.0 + dy * dir2.y * 40.0 + vec3(dir2,0.0) * 0.001);
        T = normalize(T - N * dot(T,N));
        float hPos = 0.0; float hNeg = 0.0;
        for (int si = 1; si <= 12; si++) {
          if (si > uSteps) break;
          float f = float(si) / float(uSteps);
          float stepWorld = uRadius * pow(f, 1.5); // 近密远疏, 防步进跳过墙根
          // 世界步长 -> 屏幕 uv 步长(透视近似: uvStep ≈ stepWorld/(2*|z|*tan(fov/2)), uProj[1][1]=1/tan)
          float uvStep = stepWorld * uProj[1][1] / (2.0 * max(-P.z, 0.01));
          for (int side = 0; side < 2; side++) {
            float sgn = side == 0 ? 1.0 : -1.0;
            vec2 suv = vUv + dir2 * sgn * uvStep * vec2(uProj[1][1]/uProj[0][0], 1.0);
            if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
            vec3 S = viewPos(suv);
            vec3 delta = S - P;
            float dist = length(delta);
            if (dist < 1e-4 || dist > uRadius * 3.0) continue;
            // 地平线仰角: 样本相对切平面的抬升角, 距离衰减防远墙全遮挡
            float elev = asin(clamp(dot(delta/dist, N), -1.0, 1.0));
            float falloff = 1.0 - smoothstep(uRadius*1.5, uRadius*3.0, dist);
            float h = max(elev - 0.03, 0.0) * falloff; // 地平线偏置防自遮蔽条带
            if (side == 0) hPos = max(hPos, h); else hNeg = max(hNeg, h);
          }
        }
        float occ = 0.5*pow(sin(min(hPos,1.5708)),2.0) + 0.5*pow(sin(min(hNeg,1.5708)),2.0);
        visSum += clamp(1.0 - occ, 0.0, 1.0);
        float tilt = (hNeg - hPos) * 0.5;
        bentSum += normalize(N * cos(tilt) + T * sin(tilt));
      }
      float vis = visSum / float(uDirections);
      vis = pow(vis, uIntensity);
      vec3 bent = normalize(bentSum);
      gl_FragColor = vec4(bent * 0.5 + 0.5, vis);
    }`,
};

// 合成 shader: 双边上采样 AO(深度引导) + bent normal 环境方向调制 + 多反弹染色。
// tDiffuse=HDR 颜色, tAO=GTAO 输出(可半分辨率), tDepth=深度预通道。
// 多反弹: albedo 代理 = 本地颜色归一方向(近场染色近似, 声明)或 uniform tint;
//   strength=0 时严格等价 visibility 压暗(bypass)。
export const GTAOCompositeShader = {
  uniforms: {
    tDiffuse: { value: null }, tAO: { value: null }, tDepth: { value: null },
    uNear: { value: 0.1 }, uFar: { value: 600 }, uProjInv: { value: null },
    uTexel: { value: [1 / 800, 1 / 450] }, uAOTexel: { value: [1 / 400, 1 / 225] },
    uEnvDirView: { value: [0, 1, 0] }, uBentStrength: { value: 0.5 },
    uMultiBounce: { value: 0 }, uBounceTint: { value: [1, 1, 1] },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform sampler2D tAO; uniform sampler2D tDepth;
    uniform float uNear, uFar, uBentStrength, uMultiBounce;
    uniform mat4 uProjInv; uniform vec2 uTexel; uniform vec2 uAOTexel;
    uniform vec3 uEnvDirView; uniform vec3 uBounceTint;
    varying vec2 vUv;
    float linDepth(vec2 uv){
      float d = dot(texture2D(tDepth, uv), vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0));
      return (2.0*uNear*uFar) / (uFar + uNear - (d*2.0-1.0)*(uFar-uNear));
    }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float d0 = dot(texture2D(tDepth, vUv), vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0));
      if (d0 > 0.9999) { gl_FragColor = vec4(c,1.0); return; }
      float z0 = linDepth(vUv);
      // joint bilateral 上采样: 半分辨率 AO 四邻 tap, 深度差权重(边缘保遮蔽边界)
      vec4 aoSum = vec4(0.0); float wSum = 0.0;
      for (int i = 0; i < 4; i++) {
        vec2 off = vec2(float(i==1||i==3 ? 1 : -1), float(i>=2 ? 1 : -1)) * uAOTexel * 0.5;
        vec2 suv = vUv + off;
        float w = 1.0 / (1.0 + abs(linDepth(suv) - z0) * 8.0);
        aoSum += texture2D(tAO, suv) * w; wSum += w;
      }
      vec4 ao = aoSum / wSum;
      float vis = ao.a;
      vec3 bent = normalize(ao.rgb * 2.0 - 1.0);
      // bent normal pass 域调制: 间接光主方向与 bent 对齐度, 有界 [0.7,1.3] 防造光
      float bentFactor = clamp(0.5 + 0.5 * dot(bent, normalize(uEnvDirView)), 0.0, 1.0);
      float indirect = vis * mix(1.0, 0.8 + 0.35 * bentFactor, uBentStrength * (1.0 - vis)); // 有界防 bent 调制吃掉 AO
      vec3 outC = c * indirect;
      if (uMultiBounce > 0.001) {
        // 多反弹: 压暗量按 tint 染色回补(近场反弹近似), strength=0 严格 bypass
        vec3 bounce = c * uBounceTint * (1.0 - vis) * uMultiBounce * 0.35;
        outC += bounce;
      }
      gl_FragColor = vec4(outC, 1.0);
    }`,
};

// GTAO pass(pass-like 对象, EffectComposer 兼容): 半分辨率 AO RT + 合成。
// opts: {radius,intensity,directions,steps,halfRes=true,bentStrength,multiBounce,bounceTint}
// bindDepth 由 post-system 调用(与 SSAO 同接口: uniforms tDepth/uNear/uFar/uProjInv/uProj/uTexel)。
export function makeGTAOPass(THREE, { width = 800, height = 450, radius = 1.6, intensity = 1.0,
  directions = 4, steps = 6, halfRes = true, bentStrength = 0.35,
  multiBounce = 0, bounceTint = [1, 1, 1] } = {}) {
  const scale = halfRes ? 0.5 : 1;
  const aoRT = new THREE.WebGLRenderTarget(Math.max(1, width * scale | 0), Math.max(1, height * scale | 0),
    { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace });
  const aoMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(GTAOShader.uniforms),
    vertexShader: GTAOShader.vertexShader, fragmentShader: GTAOShader.fragmentShader, depthTest: false, depthWrite: false,
  });
  aoMat.uniforms.uRadius.value = radius;
  aoMat.uniforms.uIntensity.value = intensity;
  aoMat.uniforms.uDirections.value = directions;
  aoMat.uniforms.uSteps.value = steps;
  const compMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(GTAOCompositeShader.uniforms),
    vertexShader: GTAOCompositeShader.vertexShader, fragmentShader: GTAOCompositeShader.fragmentShader,
    depthTest: false, depthWrite: false,
  });
  compMat.uniforms.uBentStrength.value = bentStrength;
  compMat.uniforms.uMultiBounce.value = multiBounce;
  compMat.uniforms.uBounceTint.value = bounceTint;
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  const quadScene = new THREE.Scene();
  const quad = new THREE.Mesh(tri, aoMat);
  quad.frustumCulled = false;
  quadScene.add(quad);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const setTexels = (w, h) => {
    aoMat.uniforms.uTexel.value = [1 / w, 1 / h];
    compMat.uniforms.uTexel.value = [1 / w, 1 / h];
    compMat.uniforms.uAOTexel.value = [1 / Math.max(1, w * scale), 1 / Math.max(1, h * scale)];
  };
  setTexels(width, height);
  const pass = {
    enabled: true, needsSwap: true, clear: false, renderToScreen: false,
    uniforms: aoMat.uniforms, // post-system bindDepth 写这里; 同步到 compMat 见 render
    aoRT, aoMat, compMat,
    setSize(w, h) {
      aoRT.setSize(Math.max(1, w * scale | 0), Math.max(1, h * scale | 0));
      setTexels(w, h);
    },
    render(renderer, writeBuffer, readBuffer) {
      // 同步深度绑定到合成材质
      for (const k of ['tDepth', 'uNear', 'uFar', 'uProjInv'])
        compMat.uniforms[k].value = aoMat.uniforms[k].value;
      const prevRT = renderer.getRenderTarget();
      quad.material = aoMat;
      renderer.setRenderTarget(aoRT);
      renderer.render(quadScene, quadCam);
      compMat.uniforms.tDiffuse.value = readBuffer.texture;
      compMat.uniforms.tAO.value = aoRT.texture;
      quad.material = compMat;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      renderer.render(quadScene, quadCam);
      renderer.setRenderTarget(prevRT);
    },
    dispose() { aoRT.dispose(); aoMat.dispose(); compMat.dispose(); tri.dispose(); },
  };
  return pass;
}
