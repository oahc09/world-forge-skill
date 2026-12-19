// grass-system.js @approx — 程序化草地生成件(替已退役 grass-tuft(archive/)平条簇)。
// 病灶: 旧 grass-tuft/cone 簇 = 深色尖刺重复感: 叶是直条/锥、法线朝上借地表光、
// 无基尖渐变与根部遮蔽、散布固定世界坐标(相机移动露馅/远处浪费)。
// 本资产四件(业界标准草渲染: GoT/UE 式):
//  1) Bezier 弯曲三角带草叶: 二次 Bezier 中心线(基竖直->尖弯垂), 宽度
//     (1-t)^0.8 收分, aSide 插值做叶缘压暗/中脉高光, 每实例一簇多叶扇开。
//  2) 实例化 + 相机锚定网格: 实例只存格坐标, 世界位置 = 相机吸附原点 +
//     mod 回绕; 随机量由世界格索引 hash 派生, 相机移动草不游泳不重排;
//     远距按 hash 抽稀 + 边缘高度淡出防弹出。地形高度/密度遮罩走纹理
//     (heightTextureFromFunction/maskTextureFromFunction), 顶点着色器采样。
//  3) 风多层噪声: 大尺度阵风波(fbm 沿风向行进, 压弯成波浪带)+ 中尺度
//     扑动 + 逐叶相位抖动, 弯曲量 ∝ t^2(根不动尖动)。
//  4) 透光与渐变: wrap diffuse(半兰伯特) + SSS 近似(视线对太阳时叶尖
//     透亮) + 根部 AO(基部压暗接地) + 基深尖亮黄绿渐变 + 逐簇色差。
// 诚实边界:
//  - 自定义 ShaderMaterial 不接收阴影(房屋影不落草上), 与 v4 tuft
//    receiveShadow=false 同档; 接地靠根部 AO + 接触影贴片补。
//  - SSS 是经验透光项非真次表面散射; 风是顶点弯曲非物理模拟。
//  - 高度纹理 HalfFloat 线性过滤; 遮罩外(纹理 bounds 外)密度为 0。
// THREE 由调用方注入, 纯函数核可 node 单测(tests/grass.test.mjs)。
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// ---- 纯函数核 ----
// 二次 Bezier: p0 基, p1 控制(竖直), p2 尖(弯垂), t∈[0,1]
export const bezier2 = (p0, p1, p2, t) => {
  const u = 1 - t;
  return u * u * p0 + 2 * u * t * p1 + t * t * p2;
};
// 叶宽收分: 基宽 1 -> 尖 0, 指数<1 使中段饱满
export const bladeWidthProfile = t => Math.pow(clamp(1 - t, 0, 1), 0.8);
// 相机锚定吸附: 原点吸附到格, 草世界位置不随相机微移游泳
export const snapToCell = (v, cell) => Math.floor(v / cell) * cell;
// 回绕偏移: 格局部坐标相对吸附原点折回 [-extent/2, extent/2)
export const wrapOffset = (local, snap, extent) => {
  const m = ((local - snap) % extent + extent) % extent;
  return m - extent / 2;
};
// 世界格索引 hash -> [0,1), 确定性, 与 GLSL hash21 同族不同常数(JS 侧审计用)
export const hashCell = (ix, iz, salt = 0) => {
  let h = Math.sin(ix * 127.1 + iz * 311.7 + salt * 74.7) * 43758.5453;
  return h - Math.floor(h);
};
// 远距抽稀保留概率: 近全密, 边缘留 25%(配合高度淡出)
export const densityKeep = (dist, extent) => {
  const t = clamp((dist - extent * 0.25) / (extent * 0.25), 0, 1);
  return 1 - 0.75 * t * t * (3 - 2 * t);
};
// 风弯曲量(JS 镜像, 审计量级): 阵风 g∈[0,1] 平方压弯 + 扑动
export const windBendAmount = (t, gust, flutter, strength) =>
  (gust * gust * 0.55 + flutter * 0.12) * strength * t * t;

// ---- 草簇几何: blades 片 Bezier 三角带, 单位高, 宽以 aSide 编码 ----
// position: x=aSide(-.5/.5), y=t, z=0; aT=t; aLean=(leanDirX,leanDirZ,leanAmt,seed)
export function tuftGeometry(THREE, { blades = 5, segments = 3 } = {}) {
  const pos = [], aT = [], aLean = [], idx = [];
  let base = 0;
  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2 + (b * 0.618) % 1.3;
    const leanAmt = 0.18 + ((b * 37) % 10) / 10 * 0.42;
    const seed = ((b * 53) % 97) / 97;
    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      for (const side of [-0.5, 0.5]) {
        pos.push(side, t, 0); aT.push(t);
        aLean.push(Math.cos(ang), Math.sin(ang), leanAmt, seed);
      }
    }
    for (let s = 0; s < segments; s++) {
      const a = base + s * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    base += (segments + 1) * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1));
  g.setAttribute('aLean', new THREE.Float32BufferAttribute(aLean, 4));
  g.setIndex(idx);
  return g;
}

// ---- 高度/遮罩纹理: fn(x,z)->height / density[0,1], bounds 世界范围 ----
export function heightTextureFromFunction(THREE, fn, bounds, res = 256) {
  const data = new Uint16Array(res * res);
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const x = bounds.minX + (i / (res - 1)) * (bounds.maxX - bounds.minX);
    const z = bounds.minZ + (j / (res - 1)) * (bounds.maxZ - bounds.minZ);
    data[j * res + i] = THREE.DataUtils.toHalfFloat(fn(x, z));
  }
  const tex = new THREE.DataTexture(data, res, res, THREE.RedFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
export function maskTextureFromFunction(THREE, fn, bounds, res = 256) {
  const data = new Uint8Array(res * res);
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const x = bounds.minX + (i / (res - 1)) * (bounds.maxX - bounds.minX);
    const z = bounds.minZ + (j / (res - 1)) * (bounds.maxZ - bounds.minZ);
    data[j * res + i] = Math.round(clamp(fn(x, z), 0, 1) * 255);
  }
  const tex = new THREE.DataTexture(data, res, res, THREE.RedFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const VERT = /* glsl */`
attribute float aT;
attribute vec4 aLean;
attribute vec2 aCell;
uniform float uTime, uExtent, uCell, uHeight, uWidth, uWindStrength;
uniform vec2 uCamSnap, uWindDir;
uniform vec4 uBounds; // minX,minZ,sizeX,sizeZ
uniform sampler2D uHeightMap, uMaskMap;
varying float vT, vSide, vVar, vDist;
varying vec3 vWorld, vNormal;
float hash21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vnoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),
             mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y);
}
void main(){
  vT = aT; vSide = position.x * 2.0;
  vec2 cellLocal = (aCell + 0.5) * uCell;
  vec2 rel = mod(cellLocal - uCamSnap, uExtent) - uExtent * 0.5;
  vec2 baseXZ = uCamSnap + rel;
  vec2 cellIndex = floor(baseXZ / uCell);
  float h1 = hash21(cellIndex);
  float h2 = hash21(cellIndex + 19.19);
  float h3 = hash21(cellIndex + 47.47);
  float h4 = hash21(cellIndex + 83.83);
  vVar = h2;
  vec2 worldXZ = baseXZ + (vec2(h1, h3) - 0.5) * uCell * 0.92;
  float dist = length(rel);
  vDist = dist;
  vec2 uv = (worldXZ - uBounds.xy) / uBounds.zw;
  float inBounds = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  float mask = texture2D(uMaskMap, clamp(uv, 0.0, 1.0)).r * inBounds;
  float groundY = texture2D(uHeightMap, clamp(uv, 0.0, 1.0)).r;
  float keepT = clamp((dist - uExtent*0.25) / (uExtent*0.25), 0.0, 1.0);
  float keep = 1.0 - 0.75 * keepT*keepT*(3.0-2.0*keepT);
  float alive = step(h4, keep * mask);
  float edgeFade = 1.0 - smoothstep(uExtent*0.42, uExtent*0.5, dist);
  float height = uHeight * (0.72 + h1 * 0.62) * alive * edgeFade;
  float rot = h3 * 6.28318;
  float cr = cos(rot), sr = sin(rot);
  vec2 leanDir = mat2(cr, -sr, sr, cr) * aLean.xy;
  float lean = aLean.z * (0.7 + h2 * 0.7);
  // 风: 阵风波沿风向行进(fbm 两倍频) + 扑动 + 逐叶相位
  float gust = vnoise(worldXZ * 0.045 - uWindDir * uTime * 0.55) * 0.65
             + vnoise(worldXZ * 0.13 - uWindDir * uTime * 1.15) * 0.35;
  float flutter = sin(uTime * 2.6 + h1 * 40.0 + aLean.w * 17.0 + worldXZ.x * 0.8 + worldXZ.y * 0.6) * 0.5 + 0.5;
  float bend = (gust * gust * 0.55 + flutter * 0.12) * uWindStrength;
  vec2 bendDir = normalize(uWindDir + leanDir * 0.35);
  float t = aT;
  // Bezier 中心线: P0(0,0) P1(0,.55) P2(lean+bend, 1-(lean+bend)*.32)
  float tipOut = lean + bend;
  float along = 2.0*(1.0-t)*t*0.0 + t*t*tipOut;
  float up = 2.0*(1.0-t)*t*0.55 + t*t*(1.0 - tipOut*0.32);
  vec2 centerXZ = worldXZ + leanDir * (along * height * 0.55)
                + bendDir * (bend * t * t * height * 0.8);
  vec2 sideDir = vec2(-leanDir.y, leanDir.x);
  float w = uWidth * pow(1.0 - t, 0.8) * (0.8 + aLean.w * 0.5);
  vec3 world = vec3(centerXZ.x, groundY - 0.03 + up * height, centerXZ.y)
             + vec3(sideDir.x, 0.0, sideDir.y) * (position.x * w);
  vWorld = world;
  vNormal = normalize(vec3(leanDir.x * 0.45, 1.0, leanDir.y * 0.45));
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const FRAG = /* glsl */`
uniform vec3 uRootColor, uTipColor, uSssColor, uSunDir, uSunColor;
uniform vec3 uSkyAmb, uGroundAmb, uFogColor;
uniform float uSunIntensity, uFogNear, uFogFar;
varying float vT, vSide, vVar, vDist;
varying vec3 vWorld, vNormal;
void main(){
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 base = mix(uRootColor, uTipColor, pow(vT, 0.8));
  base = mix(base, base * vec3(1.12, 1.05, 0.72), vVar * 0.55); // 逐簇偏黄变体
  float ao = mix(0.42, 1.0, smoothstep(0.0, 0.55, vT));          // 根部 AO
  float sideShade = 1.0 - 0.30 * abs(vSide) + 0.10 * (1.0 - abs(vSide));
  float wrap = clamp((dot(N, L) + 0.6) / 1.6, 0.0, 1.0);         // wrap diffuse
  vec3 amb = mix(uGroundAmb, uSkyAmb, vT * 0.6 + 0.25);
  float sss = pow(clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0), 4.0)
            * (0.2 + 0.8 * vT);                                   // 透光近似
  vec3 col = base * ao * sideShade * (amb + uSunColor * (wrap * uSunIntensity))
           + uSssColor * sss * uSunIntensity * 0.55 * ao;
  float fogF = smoothstep(uFogNear, uFogFar, vDist);
  col = mix(col, uFogColor, fogF);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// 主入口: 相机锚定草地。update(camera, time) 每帧调用(吸附+风时钟)。
export function makeGrassSystem(THREE, opts = {}) {
  const {
    extent = 80, grid = 150, blades = 5, segments = 3,
    bladeHeight = 0.44, bladeWidth = 0.11,
    rootColor = 0x2e5c1e, tipColor = 0x86c248, sssColor = 0xa8d94e,
    sunDir = new THREE.Vector3(0.4, 0.8, 0.3), sunColor = 0xfff2d8, sunIntensity = 1.1,
    skyAmb = 0x5d7ea6, groundAmb = 0x33491f,
    windDir = [0.8, 0.35], windStrength = 0.55,
    heightTexture, maskTexture, bounds,
    fogColor = 0xa8cdea, fogNear = 55, fogFar = 195,
  } = opts;
  if (!heightTexture || !maskTexture || !bounds)
    throw new Error('grass-system: heightTexture/maskTexture/bounds 必填(高度与遮罩走纹理)');
  const cell = extent / grid;
  const geo = new THREE.InstancedBufferGeometry();
  const tuft = tuftGeometry(THREE, { blades, segments });
  geo.index = tuft.index;
  geo.setAttribute('position', tuft.attributes.position);
  geo.setAttribute('aT', tuft.attributes.aT);
  geo.setAttribute('aLean', tuft.attributes.aLean);
  const cells = new Float32Array(grid * grid * 2);
  let k = 0;
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) {
    cells[k++] = i; cells[k++] = j;
  }
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 2));
  geo.instanceCount = grid * grid;
  const col = hex => new THREE.Color(hex).toArray();
  const wd = Math.hypot(windDir[0], windDir[1]) || 1;
  const uniforms = {
    uTime: { value: 0 }, uExtent: { value: extent }, uCell: { value: cell },
    uHeight: { value: bladeHeight }, uWidth: { value: bladeWidth },
    uWindStrength: { value: windStrength },
    uCamSnap: { value: new THREE.Vector2(0, 0) },
    uWindDir: { value: new THREE.Vector2(windDir[0] / wd, windDir[1] / wd) },
    uBounds: { value: new THREE.Vector4(bounds.minX, bounds.minZ,
      bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) },
    uHeightMap: { value: heightTexture }, uMaskMap: { value: maskTexture },
    uRootColor: { value: col(rootColor) }, uTipColor: { value: col(tipColor) },
    uSssColor: { value: col(sssColor) },
    uSunDir: { value: (Array.isArray(sunDir)
      ? new THREE.Vector3(...sunDir) : sunDir.clone()).normalize().toArray() },
    uSunColor: { value: col(sunColor) }, uSunIntensity: { value: sunIntensity },
    uSkyAmb: { value: col(skyAmb) }, uGroundAmb: { value: col(groundAmb) },
    uFogColor: { value: col(fogColor) },
    uFogNear: { value: fogNear }, uFogFar: { value: fogFar },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; // 相机锚定, 包围球无意义
  mesh.name = 'grass-system';
  const stats = {
    instances: grid * grid, bladesPerTuft: blades,
    triangles: grid * grid * blades * segments * 2, cellSize: cell,
  };
  return {
    mesh, uniforms, stats,
    update(camera, time = 0) {
      uniforms.uTime.value = time;
      uniforms.uCamSnap.value.set(
        snapToCell(camera.position.x, cell), snapToCell(camera.position.z, cell));
    },
  };
}
