// vfx-stage @approx PARTIAL
// Unity VFX 练习舞台生成件 (2026-12-20 round4): 三概念案参数化
// (temple 黄昏神殿 / obsidian 黑曜竞技场 / moss 苔石祭坛), 程序化
// PBR 三图 (color/rough/normal 同源高度场), 凹槽柱/断柱/横梁/石板
// 地面/前景框景/多层远景空气透视/天空云层。舞台服务特效: 平均
// 亮度压暗, 主体预算优先。原理见 spec/particles-and-post.md §1.10。
// 纯核: stagePalette/stageLayout 可单测; THREE 由调用方注入。
// round5 形态修: 柱补光+材质分区消死黑 / 远景 distant-ridge 三层
// 删城堡剪影 / 火盆侵蚀火焰壳 / 石板草精致度 / 前景岩 stone-piece。
import { makeDistantRidge } from '../forms/distant-ridge.js';
import { makeStonePiece } from '../forms/stone-piece.js';
import { assetPlan, hiPbrMaps, flutedShaftGeometry, displacedSlabGeometry,
  grassClumpGeometry } from './asset-detail.js';

export const VFX_STAGE_CONCEPTS = ['temple', 'obsidian', 'moss'];

const PALETTES = {
  temple: { stone: [0.2, 0.185, 0.17], stoneDark: [0.07, 0.065, 0.06],
    ground: [0.1, 0.09, 0.085], accent: [1, 0.55, 0.2], moss: 0.25,
    skyTop: [0.015, 0.03, 0.1], skyMid: [0.09, 0.06, 0.16], skyLow: [0.48, 0.16, 0.05],
    fog: 0x191624, fogD: 0.011, hemiSky: 0x5a6ea8, hemiGround: 0x241a12,
    hemiI: 0.66, sun: 0xffa060, sunI: 1.9, sunPos: [-10, 6, -8],
    // ridge = 顶点色乘子 (顶点色线性 ~0.1): 远淡紫雾/近暗蓝三层色阶
    ridge: [[0.88, 0.7, 1.08], [0.56, 0.48, 0.86], [0.34, 0.35, 0.62]] },
  obsidian: { stone: [0.13, 0.12, 0.15], stoneDark: [0.06, 0.055, 0.075],
    ground: [0.1, 0.09, 0.11], accent: [1, 0.32, 0.08], moss: 0,
    skyTop: [0.02, 0.02, 0.06], skyMid: [0.14, 0.05, 0.1], skyLow: [0.55, 0.16, 0.07],
    fog: 0x140d12, fogD: 0.02, hemiSky: 0x5a6a9a, hemiGround: 0x1c0f0a,
    hemiI: 0.5, sun: 0xff8a5a, sunI: 1.5, sunPos: [-8, 7, -6],
    ridge: [[0.124, 0.093, 0.217], [0.161, 0.115, 0.23], [0.204, 0.136, 0.238]] },
  moss: { stone: [0.36, 0.38, 0.34], stoneDark: [0.2, 0.24, 0.2],
    ground: [0.26, 0.3, 0.24], accent: [0.55, 1, 0.45], moss: 0.85,
    skyTop: [0.1, 0.22, 0.3], skyMid: [0.2, 0.36, 0.34], skyLow: [0.72, 0.58, 0.34],
    fog: 0x24382e, fogD: 0.022, hemiSky: 0xa8c8b0, hemiGround: 0x24301c,
    hemiI: 0.5, sun: 0xffe0a8, sunI: 1.6, sunPos: [-9, 8, -7],
    ridge: [[0.186, 0.434, 0.372], [0.23, 0.46, 0.368], [0.306, 0.476, 0.34]] },
};
export const stagePalette = c => PALETTES[c] || PALETTES.temple;

// 布局纯核: 柱列/立石位置与高度 (确定性, 可单测占幅与遮挡)
export function stageLayout(concept = 'temple') {
  const pillars = concept === 'moss'
    ? [[-4.6, -3.6, 3.4], [-2.5, -4.8, 4.4], [0.2, -5.4, 3.8], [2.9, -4.9, 4.6],
       [5.0, -3.6, 3.2], [-5.8, -0.8, 2.2], [6.2, -1.0, 2.6]]
    : [[-5.2, -4.2, 4.8], [-2.7, -5.4, 5.6], [0.1, -6.0, 5.2], [3.0, -5.5, 5.8],
       [5.6, -4.2, 4.6], [-6.2, -1.0, 2.0], [6.6, -1.2, 2.8]];
  return { pillars, plinthTopY: 0.58,
    braziers: [[-3.3, -0.4], [3.5, -0.6]],
    foreground: [[-3.4, 3.6], [3.9, 3.3]] };
}

function rng(seed) { let s = seed >>> 0 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647; }

// 程序化石材三图: fbm 高度场同源派生 color/rough/normal + 裂纹 + 苔
function stoneMaps(THREE, pal, { seed = 7, slabs = 0, flutes = 0 } = {}) {
  const S = 512, rnd = rng(seed);
  const hgt = new Float32Array(S * S);
  const grid = [];
  for (const n of [8, 16, 32, 64, 128]) {
    const g = new Float32Array((n + 1) * (n + 1));
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    grid.push([n, g]);
  }
  const sample = (g, n, x, y) => {
    const fx = x / S * n, fy = y / S * n;
    const ix = Math.floor(fx) % n, iy = Math.floor(fy) % n;
    const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const at = (a, b) => g[((b % n) * (n + 1)) + (a % n)];
    return at(ix, iy) * (1 - sx) * (1 - sy) + at(ix + 1, iy) * sx * (1 - sy)
      + at(ix, iy + 1) * (1 - sx) * sy + at(ix + 1, iy + 1) * sx * sy;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let h = 0, amp = 0.55;
    for (const [n, g] of grid) { h += amp * sample(g, n, x, y); amp *= 0.55; }
    if (flutes) h -= 0.16 * Math.pow(0.5 + 0.5 * Math.cos(x / S * Math.PI * 2 * flutes), 1.6);
    if (slabs) {
      const step = S / slabs;
      const dx = Math.min(x % step, step - x % step), dy = Math.min(y % step, step - y % step);
      h -= 0.3 * Math.exp(-Math.min(dx, dy) / 3);
    }
    hgt[y * S + x] = h;
  }
  // 裂纹: 随机游走刻进高度场
  for (let i = 0; i < 26; i++) {
    let x = rnd() * S, y = rnd() * S, a = rnd() * 6.28;
    const len = 40 + rnd() * 160;
    for (let j = 0; j < len; j++) {
      a += (rnd() - 0.5) * 0.7; x += Math.cos(a) * 2; y += Math.sin(a) * 2;
      const ix = ((Math.round(x) % S) + S) % S, iy = ((Math.round(y) % S) + S) % S;
      hgt[iy * S + ix] -= 0.22;
    }
  }
  const mk = () => { const c = document.createElement('canvas');
    c.width = c.height = S; return [c, c.getContext('2d')]; };
  const [cc, cg] = mk(), [rc, rg] = mk(), [nc, ng] = mk();
  const cImg = cg.createImageData(S, S), rImg = rg.createImageData(S, S),
    nImg = ng.createImageData(S, S);
  const mossRnd = rng(seed + 99);
  const mossGrid = new Float32Array(33 * 33);
  for (let i = 0; i < mossGrid.length; i++) mossGrid[i] = mossRnd();
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, h = hgt[i];
    const shade = 0.55 + 0.75 * Math.max(0, Math.min(1, h));
    const mossN = sample(mossGrid, 32, x, y);
    const mossK = pal.moss * Math.max(0, mossN - 0.52) * 2.2
      * Math.max(0, Math.min(1, (0.75 - h) * 2));
    const base = pal.stone;
    let r = base[0] * shade, g = base[1] * shade, b = base[2] * shade;
    r = r * (1 - mossK) + 0.14 * mossK;
    g = g * (1 - mossK) + 0.3 * mossK;
    b = b * (1 - mossK) + 0.12 * mossK;
    cImg.data.set([r * 255, g * 255, b * 255, 255], i * 4);
    const rough = 235 - Math.max(0, h - 0.55) * 90 + mossK * 20;
    rImg.data.set([rough, rough, rough, 255], i * 4);
    const hx = hgt[y * S + ((x + 1) % S)] - hgt[y * S + ((x - 1 + S) % S)];
    const hy = hgt[((y + 1) % S) * S + x] - hgt[((y - 1 + S) % S) * S + x];
    const inv = 1 / Math.hypot(hx * 2.4, hy * 2.4, 1);
    nImg.data.set([(-hx * 2.4 * inv * 0.5 + 0.5) * 255,
      (-hy * 2.4 * inv * 0.5 + 0.5) * 255, (inv * 0.5 + 0.5) * 255, 255], i * 4);
  }
  cg.putImageData(cImg, 0, 0); rg.putImageData(rImg, 0, 0); ng.putImageData(nImg, 0, 0);
  const tex = c => { const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  const map = tex(cc); map.colorSpace = THREE.SRGBColorSpace;
  return { map, roughnessMap: tex(rc), normalMap: tex(nc) };
}

function displacedRock(THREE, r, seed, detail = 1) {
  const geo = new THREE.IcosahedronGeometry(r, detail);
  const pos = geo.attributes.position, rnd = rng(seed);
  const dirs = [];
  for (let i = 0; i < 7; i++) dirs.push([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1, 0.25 + rnd() * 0.4]);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let k = 1;
    for (const [x, y, z, a] of dirs) k += a * 0.34 * Math.max(0, v.x * x + v.y * y + v.z * z);
    pos.setXYZ(i, v.x * r * k, v.y * r * k * 0.78, v.z * r * k);
  }
  geo.computeVertexNormals();
  return geo;
}

export function makeVfxStage(THREE, { concept = 'temple', seed = 42, asset = 'base' } = {}) {
  const plan = assetPlan(asset), hiTex = plan.tier !== 'base', hiGeo = plan.geometry;
  const pal = stagePalette(concept), layout = stageLayout(concept);
  const rnd = rng(seed);
  const group = new THREE.Group();
  const animated = [];
  const add = (m, cast = true, recv = true) => {
    m.castShadow = cast; m.receiveShadow = recv; group.add(m); return m; };

  // ---- 天空: 渐变+日晕+fbm 云带+星点+月 ----
  const sky = new THREE.Mesh(new THREE.SphereGeometry(70, 40, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 },
        uTop: { value: new THREE.Vector3(...pal.skyTop) },
        uMid: { value: new THREE.Vector3(...pal.skyMid) },
        uLow: { value: new THREE.Vector3(...pal.skyLow) } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `precision highp float; varying vec3 vDir;
        uniform float uTime; uniform vec3 uTop,uMid,uLow;
        float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                     mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
        float fbm(vec2 p){ float v=0.,a=.55;
          for(int i=0;i<${hiGeo ? 7 : 5};i++){ v+=a*noise(p); p*=2.13; a*=.55; } return v; }
        void main(){
          float h = clamp(vDir.y, -0.1, 1.0);
          vec3 col = mix(uLow, uMid, smoothstep(0.0,0.2,h));
          col = mix(col, uTop, smoothstep(0.16,0.75,h));
          vec3 sunDir = normalize(vec3(-0.62,0.09,-0.78));
          float sd = max(dot(vDir,sunDir),0.0);
          col += uLow * (pow(sd,30.0)*0.55 + pow(sd,5.0)*0.13);
          vec2 cuv = vDir.xz/(0.24+abs(vDir.y))*1.4 + vec2(uTime*0.006,0.0);
          float cloud = fbm(cuv*2.2);
          float cmask = smoothstep(0.52,0.78,cloud)*smoothstep(0.02,0.16,h)
            *smoothstep(0.85,0.4,h);
          vec3 cloudCol = mix(uMid*0.55, uLow*0.62, pow(sd,3.0));
          col = mix(col, cloudCol, cmask*0.72);
          float star = step(0.9986, hash(floor(vDir.xz/max(0.12,abs(vDir.y))*160.0)))
            * smoothstep(0.3,0.75,h)*(1.0-cmask);
          col += vec3(0.8,0.86,1.0)*star*0.55;
          vec3 moonDir = normalize(vec3(0.48,0.52,-0.72));
          float md = dot(vDir,moonDir);
          col += vec3(0.92,0.95,1.0)*smoothstep(0.9993,0.9997,md)*1.4;
          col += vec3(0.6,0.7,1.0)*pow(max(md,0.0),180.0)*0.28;
          gl_FragColor = vec4(col,1.0);
        }`,
    }));
  group.add(sky);
  animated.push(t => { sky.material.uniforms.uTime.value = t; });

  // ---- 材质 ----
  // round6 资产档: tex/hi 用 1024 同源四图 (color/normal/rough/AO),
  // base 保持 512 三图现版不变。
  const pillarMaps = hiTex
    ? hiPbrMaps(THREE, { kind: 'stone', size: plan.textureSize, seed: 23,
        base: pal.stone.map(v => v * 1.3), mossK: pal.moss * 1.6, roughBase: 0.92 })
    : stoneMaps(THREE, pal, { seed: 23, flutes: 10 });
  const groundMaps = hiTex
    ? hiPbrMaps(THREE, { kind: 'slab', size: plan.textureSize, seed: 11,
        base: pal.ground.map(v => v * 1.55), mossK: pal.moss * 1.4, roughBase: 0.95, repeat: [7, 7] })
    : stoneMaps(THREE, { ...pal, stone: pal.ground }, { seed: 11, slabs: 4 });
  if (!hiTex) {
    groundMaps.map.repeat.set(7, 7); groundMaps.roughnessMap.repeat.set(7, 7);
    groundMaps.normalMap.repeat.set(7, 7);
  }
  const darkMaps = hiTex
    ? hiPbrMaps(THREE, { kind: 'stone', size: plan.textureSize, seed: 37,
        base: pal.stoneDark.map(v => v * 1.7), mossK: pal.moss, roughBase: 0.94 })
    : null;
  const rockMaps = hiTex
    ? hiPbrMaps(THREE, { kind: 'rock', size: plan.textureSize, seed: 41,
        base: pal.stoneDark.map(v => v * 1.9), mossK: pal.moss * 1.2, roughBase: 0.96 })
    : null;
  const metalMaps = hiTex
    ? hiPbrMaps(THREE, { kind: 'metal', size: plan.textureSize, seed: 43,
        base: [0.16, 0.11, 0.07], mossK: 0.55, roughBase: 0.46, normalStrength: 1.6 })
    : null;
  const { field: _pf, ...pillarTex } = pillarMaps;
  const { field: _gf, ...groundTex } = groundMaps;
  const stoneMat = new THREE.MeshStandardMaterial({ ...pillarTex,
    roughness: hiTex ? 1 : 0.94, metalness: 0.02, envMapIntensity: 0.45,
    normalScale: new THREE.Vector2(1.5, 1.5) });
  // 柱身专用: 略亮 + 暖色偏, 与柱础/柱头暗材分区 (消整柱死黑)
  const shaftMat = new THREE.MeshStandardMaterial({ ...pillarTex,
    color: new THREE.Color(1.06, 1.04, 1.03),
    roughness: hiTex ? 1 : 0.92, metalness: 0.02, envMapIntensity: 0.5,
    normalScale: new THREE.Vector2(1.7, 1.7) });
  const darkMat = hiTex
    ? new THREE.MeshStandardMaterial({ map: darkMaps.map,
        normalMap: darkMaps.normalMap, roughnessMap: darkMaps.roughnessMap,
        aoMap: darkMaps.aoMap, roughness: 1, envMapIntensity: 0.4,
        normalScale: new THREE.Vector2(1.3, 1.3) })
    : new THREE.MeshStandardMaterial({
        color: new THREE.Color(...pal.stoneDark), roughness: 0.96,
        normalMap: pillarMaps.normalMap, envMapIntensity: 0.35 });
  const groundMat = new THREE.MeshStandardMaterial({ ...groundTex,
    roughness: 1, metalness: 0.03, envMapIntensity: 0.3,
    normalScale: new THREE.Vector2(hiTex ? 1.25 : 1, hiTex ? 1.25 : 1) });
  const metalMat = hiTex
    ? new THREE.MeshStandardMaterial({ map: metalMaps.map,
        normalMap: metalMaps.normalMap, roughnessMap: metalMaps.roughnessMap,
        aoMap: metalMaps.aoMap, roughness: 1, metalness: 0.85,
        envMapIntensity: 1.0 })
    : darkMat;

  // ---- 地面: 大地 + 石板阵列(高低错落/缝隙) + 水洼反光 ----
  const earth = new THREE.Mesh(new THREE.CircleGeometry(46, 56), groundMat);
  earth.rotation.x = -Math.PI / 2; earth.position.y = -0.06;
  add(earth, false, true);
  {
    const slabGeo = hiGeo ? displacedSlabGeometry(THREE, { seed: 8 })
      : new THREE.BoxGeometry(0.98, 0.1, 0.98);
    const slabMat = hiTex ? groundMat.clone() : groundMat;
    if (hiTex) { // 实例石板 UV 0..1: 纹理 repeat 须 1, 大地 repeat 7 不共用
      for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap']) {
        slabMat[k] = groundMat[k].clone(); slabMat[k].repeat.set(0.25, 0.25); slabMat[k].offset.set(0.375, 0.375); // 取纹理中央一格=一整块石板
        slabMat[k].needsUpdate = true;
      }
    }
    const slabs = new THREE.InstancedMesh(slabGeo, slabMat, 220);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(),
      e = new THREE.Euler(), sc = new THREE.Vector3();
    let idx = 0;
    for (let gx = -8; gx <= 8 && idx < 220; gx++)
      for (let gz = -6; gz <= 6 && idx < 220; gz++) {
        const x = gx * 1.06 + (rnd() - 0.5) * 0.05, z = gz * 1.06 - 0.6 + (rnd() - 0.5) * 0.05;
        if (Math.hypot(x, z) < 2.1) continue;
        e.set((rnd() - 0.5) * 0.045, (rnd() - 0.5) * 0.11, (rnd() - 0.5) * 0.045);
        q.setFromEuler(e);
        const s = 0.92 + rnd() * 0.16;
        sc.set(s, 0.8 + rnd() * 0.55, s);
        m4.compose(new THREE.Vector3(x, 0.015 + rnd() * 0.035, z), q, sc);
        slabs.setMatrixAt(idx++, m4);
      }
    slabs.count = idx;
    { const c = new THREE.Color();
      for (let i = 0; i < idx; i++) { const k = 0.58 + rnd() * 0.85;
        c.setRGB(k, k * (0.94 + rnd() * 0.1), k * (0.9 + rnd() * 0.12));
        slabs.setColorAt(i, c); }
      if (slabs.instanceColor) slabs.instanceColor.needsUpdate = true; }
    add(slabs, false, true);
  }
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x0d1420,
    roughness: 0.08, metalness: 0.4, envMapIntensity: 1.1,
    transparent: true, opacity: 0.62 });
  for (const [x, z, r] of [[-2.2, 2.3, 0.85], [2.7, 1.9, 0.65], [-3.8, -0.6, 0.55]]) {
    const p = new THREE.Mesh(new THREE.CircleGeometry(r, 28), puddleMat);
    p.rotation.x = -Math.PI / 2; p.position.set(x, 0.085, z);
    p.scale.set(1, 0.62, 1); add(p, false, true);
  }
  // 中央三级祭坛台
  for (const [r, h, y] of [[2.05, 0.16, 0.08], [1.55, 0.18, 0.24], [1.08, 0.2, 0.42]]) {
    const tier = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.09, h, hiGeo ? 96 : 40, hiGeo ? 3 : 1), darkMat);
    tier.position.y = y; add(tier);
  }
  const slabTop = new THREE.Mesh(hiGeo ? displacedSlabGeometry(THREE, { size: 1.5, thick: 0.13, seed: 19 }) : new THREE.BoxGeometry(1.5, 0.13, 1.5), stoneMat);
  slabTop.position.y = 0.52; slabTop.rotation.y = 0.4; add(slabTop);
  // 台面刻环 (发光微弱, 尺度锚)
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...pal.accent)
    .multiplyScalar(0.4), transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false });
  for (const r of [1.82, 1.34]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.016, 6, 72), ringMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.175; ring.userData.noDepth = true;
    group.add(ring);
  }

  // ---- 柱/立石: 车削剖面柱础-凹槽柱身-柱头, 断柱锯齿顶 ----
  function pillar(x, z, h, broken, lean = 0) {
    const g = new THREE.Group();
    const pts = [];
    const prof = [[0.62, 0], [0.62, 0.14], [0.5, 0.2], [0.44, 0.3], [0.47, 0.38],
      [0.4, 0.46]];
    for (const [r, y] of prof) pts.push(new THREE.Vector2(r, y));
    const base = new THREE.Mesh(new THREE.LatheGeometry(pts, hiGeo ? 64 : 26), darkMat);
    g.add(base);
    const shaftH = h;
    const shaftGeo = hiGeo
      ? flutedShaftGeometry(THREE, { height: shaftH, seed: Math.round(x * 10 + z), broken })
      : new THREE.CylinderGeometry(0.34, 0.4, shaftH, 36, 6);
    if (broken && !hiGeo) {
      const pos = shaftGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y > shaftH / 2 - 0.01) {
          const a = Math.atan2(pos.getZ(i), pos.getX(i));
          pos.setY(i, y - 0.34 * (0.5 + 0.5 * Math.sin(a * 3 + x))
            - 0.18 * Math.abs(Math.sin(a * 7 + z)));
        }
      }
      shaftGeo.computeVertexNormals();
    }
    const shaft = new THREE.Mesh(shaftGeo, concept === 'moss' ? darkMat : shaftMat);
    shaft.position.y = 0.46 + shaftH / 2;
    g.add(shaft);
    if (concept !== 'moss') {
      for (const fy of [0.32, 0.68]) {
        const collar = new THREE.Mesh(
          new THREE.TorusGeometry(0.385 - fy * 0.05, 0.035, hiGeo ? 14 : 8, hiGeo ? 72 : 30), darkMat);
        collar.rotation.x = Math.PI / 2;
        collar.position.y = 0.46 + shaftH * fy;
        g.add(collar);
      }
    }
    if (!broken && concept !== 'moss') {
      const capPts = [[0.4, 0], [0.48, 0.1], [0.56, 0.2], [0.6, 0.3]]
        .map(([r, y]) => new THREE.Vector2(r, y));
      const cap = new THREE.Mesh(new THREE.LatheGeometry(capPts, hiGeo ? 64 : 26), darkMat);
      cap.position.y = 0.46 + shaftH; g.add(cap);
      const abacus = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.18, 1.06), stoneMat);
      abacus.position.y = 0.46 + shaftH + 0.39; g.add(abacus);
    }
    g.position.set(x, 0, z);
    g.rotation.z = lean; g.rotation.y = rnd() * 0.6;
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    group.add(g);
    return g;
  }
  layout.pillars.forEach(([x, z, h], i) =>
    pillar(x, z, h, i >= 5 || h < 3.4, i === 4 ? 0.02 : 0));
  // 横梁残段 (两段, 缺口)
  if (concept !== 'moss') {
    for (const [x, len, ry] of [[-1.55, 3.4, 0.03], [2.15, 2.5, -0.05]]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(len, 0.44, 0.82), stoneMat);
      beam.position.set(x, 6.55, -5.75); beam.rotation.y = ry; add(beam);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.94), darkMat);
      trim.position.set(x, 6.32, -5.75); trim.rotation.y = ry; add(trim);
    }
  }
  // 倒塌柱筒段
  for (const [x, z, ry] of [[-3.9, -2.2, 0.7], [4.3, -2.6, -0.4], [-2.4, 2.9, 1.2]]) {
    const drum = new THREE.Mesh(hiGeo ? flutedShaftGeometry(THREE, { rTop: 0.38, rBot: 0.38, height: 1.15, seed: Math.round(x * 7) }) : new THREE.CylinderGeometry(0.38, 0.38, 1.15, 24), stoneMat);
    drum.position.set(x, 0.38, z); drum.rotation.set(Math.PI / 2, 0, ry); add(drum);
  }
  // 黑曜尖刺/红晶 (obsidian) 或 树木剪影 (moss) 或 火盆 (temple/moss)
  if (concept === 'obsidian') {
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0x141118,
      roughness: 0.32, metalness: 0.25, envMapIntensity: 0.9, flatShading: true });
    for (let i = 0; i < 14; i++) {
      const a = Math.PI * (0.08 + 0.84 * i / 13);
      const x = Math.cos(a) * 10.5, z = -Math.sin(a) * 8.5 - 1.5;
      const h = 2.2 + rnd() * 3.4;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.55 + rnd() * 0.5, h, 6), spikeMat);
      spike.position.set(x, h / 2 - 0.2, z);
      spike.rotation.set((rnd() - 0.5) * 0.24, rnd() * 3, (rnd() - 0.5) * 0.24);
      add(spike);
    }
    const crysMat = new THREE.MeshStandardMaterial({ color: 0x3a0d08,
      emissive: 0xff3c08, emissiveIntensity: 0.85, roughness: 0.25,
      flatShading: true });
    for (const [x, z, s] of [[-3.6, -1.8, 0.8], [4.0, -2.0, 1.0], [-5.4, 0.8, 0.6]]) {
      for (let i = 0; i < 4; i++) {
        const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.22 * s, 0), crysMat);
        c.scale.set(0.55, 2.4 + rnd() * 1.6, 0.55);
        c.position.set(x + (rnd() - 0.5) * 0.7, 0.45 * s, z + (rnd() - 0.5) * 0.7);
        c.rotation.set((rnd() - 0.5) * 0.6, rnd() * 3, (rnd() - 0.5) * 0.6);
        add(c);
      }
    }
  }
  if (concept === 'moss') {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x2c241c, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x1d3524,
      roughness: 1, flatShading: true });
    for (const [x, z, s] of [[-7.5, -5, 1.3], [-4.5, -7.5, 1.6], [5.5, -7, 1.5],
      [8, -4, 1.2], [-8.5, -1, 1.1], [8.8, -0.5, 1.0]]) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.34 * s, 4.6 * s, 9), trunkMat);
      trunk.position.set(x, 2.3 * s, z); trunk.rotation.z = (rnd() - 0.5) * 0.14; add(trunk);
      for (let i = 0; i < 5; i++) {
        const blob = new THREE.Mesh(displacedRock(THREE, (1.15 - i * 0.13) * s, seed + i * 7 + x * 10), leafMat);
        blob.position.set(x + (rnd() - 0.5) * 1.7 * s, (4.3 + i * 0.55) * s,
          z + (rnd() - 0.5) * 1.4 * s);
        add(blob);
      }
    }
  }
  // 火盆 (temple/moss): 碗+炭火+小点光+火焰锥 shader
  const brazierLights = [];
  if (concept !== 'obsidian') {
    for (const [x, z] of layout.braziers) {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.2, 0.85, hiGeo ? 32 : 10), metalMat);
      stand.position.set(x, 0.43, z); add(stand);
      const bowlPts = [[0.05, 0], [0.22, 0.08], [0.3, 0.2], [0.33, 0.26]]
        .map(([r, y]) => new THREE.Vector2(r, y));
      const bowl = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, hiGeo ? 56 : 22), metalMat);
      if (hiGeo) { // 火盆环耳 + 三脚 + 铆钉环 (金属轮廓细节)
        const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.018, 10, 56), metalMat);
        rimRing.rotation.x = Math.PI / 2; rimRing.position.set(x, 1.11, z); add(rimRing);
        for (let li = 0; li < 3; li++) {
          const la = li / 3 * Math.PI * 2 + 0.5;
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.92, 10), metalMat);
          leg.position.set(x + Math.cos(la) * 0.17, 0.45, z + Math.sin(la) * 0.17);
          leg.rotation.set(Math.sin(la) * 0.24, 0, -Math.cos(la) * 0.24); add(leg);
        }
        for (let ri = 0; ri < 12; ri++) {
          const ra = ri / 12 * Math.PI * 2;
          const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), metalMat);
          rivet.position.set(x + Math.cos(ra) * 0.315, 1.02, z + Math.sin(ra) * 0.315);
          add(rivet, false, false);
        }
      }
      bowl.position.set(x, 0.85, z); add(bowl);
      const coals = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 8),
        new THREE.MeshStandardMaterial({ color: 0x140806, emissive: 0xb83206,
          emissiveIntensity: 0.42, roughness: 1 }));
      coals.scale.set(0.8,0.3,0.8); coals.position.set(x, 1.12, z); add(coals, false, false);
      for (let ci = 0; ci < 7; ci++) {
        const lump = new THREE.Mesh(new THREE.IcosahedronGeometry(0.045 + rnd() * 0.04, 0),
          new THREE.MeshStandardMaterial({ color: 0x1a0d08, roughness: 1,
            flatShading: true, emissive: 0xd63c08,
            emissiveIntensity: 0.25 + rnd() * 0.7 }));
        const ca = rnd() * 6.28;
        lump.position.set(x + Math.cos(ca) * 0.11 * rnd(), 1.16 + rnd() * 0.04,
          z + Math.sin(ca) * 0.11 * rnd());
        lump.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
        add(lump, false, false);
      }
      // 真火焰: 侵蚀锥壳 (fbm 阈值随高上升, 非橙蛋色块)
      const flameMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        uniforms: { uTime: { value: 0 }, uSeed: { value: x * 3.1 } },
        vertexShader: `varying vec2 vUv; varying vec3 vPos;
          void main(){ vUv = uv; vPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `precision highp float;
          uniform float uTime; uniform float uSeed;
          varying vec2 vUv; varying vec3 vPos;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p){ vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
                       mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
          void main(){
            float n = noise(vec2(vUv.x * 9.0 + uSeed, vUv.y * 3.2 - uTime * 2.6))
              * 0.62 + noise(vec2(vUv.x * 21.0 - uSeed, vUv.y * 6.5 - uTime * 4.4)) * 0.38;
            float body = smoothstep(0.18, 0.62, n * (1.15 - vUv.y * 0.85)
              + (1.0 - vUv.y) * 0.34);
            float a = body * (1.0 - vUv.y * 0.8) * 0.19;
            vec3 col = mix(vec3(1.0, 0.72, 0.24), vec3(0.9, 0.22, 0.02), vUv.y);
            col = mix(vec3(1.0, 0.8, 0.42), col, smoothstep(0.0, 0.3, vUv.y));
            gl_FragColor = vec4(col * a, a);
          }`,
      });
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.26, 24, 1, true),
        flameMat);
      flame.position.set(x, 1.27, z);
      flame.renderOrder = 9; flame.userData.noDepth = true;
      group.add(flame);
      const flame2 = flame.clone();
      flame2.scale.set(0.62, 0.78, 0.62);
      flame2.rotation.y = 1.7;
      group.add(flame2);
      // 小火舌: 3 个错位小锥随 t 摆动 (单锥读蜡烛泪, blind1 舞台评)
      const tongues = [];
      for (let ti = 0; ti < 3; ti++) {
        const tg = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.24, 12, 1, true),
          flameMat);
        const ta = ti / 3 * Math.PI * 2 + x;
        tg.position.set(x + Math.cos(ta) * 0.07, 1.28, z + Math.sin(ta) * 0.07);
        tg.renderOrder = 9; tg.userData.noDepth = true;
        group.add(tg); tongues.push([tg, ta]);
      }
      animated.push(t => tongues.forEach(([tg, ta], ti) => {
        tg.rotation.z = Math.sin(t * 6.5 + ta * 3) * 0.16;
        tg.scale.y = 0.85 + 0.3 * Math.sin(t * 9 + ti * 2.4);
      }));
      animated.push(t => { flameMat.uniforms.uTime.value = t; });
      const fl = new THREE.PointLight(0xff8a3c, 3.6, 8, 1.8);
      fl.position.set(x, 1.55, z); group.add(fl); brazierLights.push(fl);
    }
    animated.push(t => brazierLights.forEach((l, i) => {
      l.intensity = 3.6 + Math.sin(t * 11 + i * 4.2) * 0.8 + Math.sin(t * 23 + i) * 0.45;
    }));
  }

  // ---- 散石/前景框景/草丛 ----
  const rockMat = hiTex
    ? new THREE.MeshStandardMaterial({ map: rockMaps.map,
        normalMap: rockMaps.normalMap, roughnessMap: rockMaps.roughnessMap,
        aoMap: rockMaps.aoMap, roughness: 1, flatShading: true,
        normalScale: new THREE.Vector2(1.4, 1.4) })
    : new THREE.MeshStandardMaterial({ color: new THREE.Color(...pal.stoneDark)
        .multiplyScalar(1.35), roughness: 0.97, flatShading: true,
        normalMap: pillarMaps.normalMap });
  for (const [x, z, r] of [[-3.2, 1.2, 0.34], [3.7, 1.6, 0.42], [-4.8, -2.2, 0.58],
    [5.2, -2.6, 0.64], [2.6, 3.1, 0.26], [-2.8, -3.4, 0.4], [4.6, 0.4, 0.3]]) {
    const rock = new THREE.Mesh(displacedRock(THREE, r, seed + x * 31 + z * 17, hiGeo ? 2 : 1), rockMat);
    rock.position.set(x, r * 0.5, z); rock.rotation.y = rnd() * 3; add(rock);
  }
  for (const [x, z] of layout.foreground) {
    const rock = makeStonePiece(THREE, { kind: 'boulder',
      size: [1.9, 1.15, 1.5], seed: seed + Math.round(x * 13),
      weathering: 0.7, age: 0.8 });
    rock.material.color = new THREE.Color(0.42, 0.44, 0.5);
    rock.position.set(x, rock.userData.groundOffset - 0.34, z);
    rock.rotation.y = rnd() * 3;
    add(rock);
  }
  { // 草丛: 实例化三片叶, 前景+石缝
    const blade = hiGeo ? grassClumpGeometry(THREE, { leaves: 9, seed: 6 })
      : new THREE.BufferGeometry();
    const verts = [];
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
      verts.push(-dz * 0.035, 0, dx * 0.035, dz * 0.035, 0, -dx * 0.035,
        dx * 0.13, 0.3, dz * 0.13);
    }
    if (!hiGeo) {
      blade.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      blade.computeVertexNormals();
    }
    const grassMat = new THREE.MeshStandardMaterial({
      color: concept === 'obsidian' ? 0x1c140e : 0x16281a,
      roughness: 1, side: THREE.DoubleSide, vertexColors: hiGeo });
    // final 草忙回收: 440→320 (B 几何保留, 密度/亮度克制不抢主体)
    const grassCount = plan.restrained ? 320 : hiGeo ? 440 : 260;
    const grass = new THREE.InstancedMesh(blade, grassMat, grassCount);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(),
      e = new THREE.Euler(), sc = new THREE.Vector3();
    for (let i = 0; i < grassCount; i++) {
      const a = rnd() * Math.PI * 2, r = 2.3 + Math.pow(rnd(), 0.6) * 6.5;
      const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.82 + 0.4;
      e.set((rnd() - 0.5) * 0.4, rnd() * 3.14, (rnd() - 0.5) * 0.4);
      q.setFromEuler(e);
      const s = 0.42 + rnd() * 0.62; sc.set(s, s * (0.7 + rnd() * 0.6), s);
      m4.compose(new THREE.Vector3(x, 0.05, z), q, sc);
      grass.setMatrixAt(i, m4);
    }
    { const c = new THREE.Color();
      const gDim = plan.restrained ? 0.62 : 1;
      for (let i = 0; i < grassCount; i++) {
        const dry = rnd();
        c.setRGB((0.55 + dry * 0.75) * gDim, (0.7 + rnd() * 0.5) * gDim,
          (0.45 + rnd() * 0.3) * gDim);
        grass.setColorAt(i, c);
      }
      if (grass.instanceColor) grass.instanceColor.needsUpdate = true; }
    add(grass, false, true);
  }
  // 接触 AO 盘
  const aoTexC = document.createElement('canvas'); aoTexC.width = aoTexC.height = 128;
  const ag = aoTexC.getContext('2d');
  const grad = ag.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, hiGeo ? 'rgba(0,0,0,0.72)' : 'rgba(0,0,0,0.55)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  ag.fillStyle = grad; ag.fillRect(0, 0, 128, 128);
  const aoTex = new THREE.CanvasTexture(aoTexC);
  const aoMat = new THREE.MeshBasicMaterial({ map: aoTex, transparent: true,
    depthWrite: false });
  for (const [x, z, r] of [...layout.pillars.map(([x, z]) => [x, z, 1.5]),
    [0, 0, 4.6], [-3.2, 1.2, 1.1], [3.7, 1.6, 1.2]]) {
    const ao = new THREE.Mesh(new THREE.CircleGeometry(r, 26), aoMat);
    ao.rotation.x = -Math.PI / 2; ao.position.set(x, 0.095, z);
    ao.renderOrder = 1; ao.userData.noDepth = true; group.add(ao);
  }

  // ---- 远景: distant-ridge 三层 (真高度场脊线+坡面分带, 删城堡
  // 平剪影) + 雾。顶点色乘暗 tint 压到空气透视量级 (线性 0.02-0.09)。
  const ridgeLayers = [
    { z: -40, h: 7.6, w: 96, ci: 0, seedOff: 101, y: -0.4 },
    { z: -31, h: 5.9, w: 82, ci: 1, seedOff: 202, y: -0.35 },
    { z: -23, h: 4.3, w: 68, ci: 2, seedOff: 303, y: -0.3 },
  ];
  for (const L of ridgeLayers) {
    const ridge = makeDistantRidge(THREE, { width: L.w, height: L.h,
      depth: L.h * 1.5, seed: seed + L.seedOff, detail: hiGeo ? 0.72 : 0.32,
      palette: 'coastal', snowline: 0.96, treeline: 0.9, forest: 0.25,
      haze: 0.55, hazeColor: 0x2a2440 });
    const col = pal.ridge[L.ci];
    ridge.traverse(o => {
      if (o.isMesh) {
        o.material = new THREE.MeshBasicMaterial({ vertexColors: true,
          fog: true, color: new THREE.Color(col[0], col[1], col[2]) });
        o.castShadow = false; o.receiveShadow = false;
      }
    });
    ridge.position.set(0, L.y, L.z);
    group.add(ridge);
  }

  // ---- 光 ----
  const hemi = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, pal.hemiI);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(pal.sun, pal.sunI);
  sun.position.set(...pal.sunPos);
  sun.castShadow = true;
  sun.shadow.mapSize.set(plan.shadowMapSize, plan.shadowMapSize);
  Object.assign(sun.shadow.camera,
    { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 34 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  group.add(sun);
  // final 克制光色 (A 档量级): B 补光致舞台泛白/洗白, 回收至 base
  const fillK = plan.restrained ? 0 : plan.lighting ? 1 : 0;
  const rim = new THREE.DirectionalLight(0x7a90d8, fillK ? 0.85 : 0.55);
  rim.position.set(8, 5, -9); group.add(rim);
  // round5 柱补光: 相机侧低强度暖反弹 (地面反弹光物理来源),
  // 只抬柱面明暗梯度不洗舞台; 强度 << 太阳。
  const bounce = new THREE.DirectionalLight(0x9a7f66, fillK ? 0.46 : 0.26);
  bounce.position.set(7, 2.2, 10); group.add(bounce);
  const coolFill = new THREE.DirectionalLight(0x5a70a8, fillK ? 0.52 : 0.34);
  coolFill.position.set(-9, 4, 7); group.add(coolFill);

  let meshes = 0;
  group.traverse(o => { if (o.isMesh) meshes++; });
  return { group, sky, hemi, sun, pal, layout, plinthTopY: layout.plinthTopY,
    stats: { meshes, concept, asset: plan.tier, textureSize: plan.textureSize },
    update(t) { animated.forEach(f => f(t)); } };
}
