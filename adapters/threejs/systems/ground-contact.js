// systems/ground-contact @approx PARTIAL 地面与接触(2026-12-18 Ground6)
// 病灶:地面=单色平面+顶点噪声,树干/岩石直接插进地里(无根盘/
// 接触环/湿土),水道与岸无湿润带过渡,落叶碎石苔藓要么没有
// 要么均匀撒。四机制共用 systems/environment-field 一份环境数据:
//   B 多尺度地表材质(宏斑块/中尺度/微颗粒+湿度混色+湿润降粗糙)
//   C 接触落地(树根板根鳍+根盘湿土环+岩石土裙,方向接触影复用
//     systems/contact-patch,不重造)
//   D 水位湿润带(沿水道双岸梯度带+水线泡沫碎边,alpha 渐隐)
//   E 环境驱动散布(落叶/苔藓/碎石按场势拒绝采样,非均匀撒)
// 每机制 dose=0 即 bypass:地面回 base 色、其余返回空计划/空组,
// 与无机制基线逐项等价(单测负对照)。纯核不依赖 THREE。
import { clamp01, smoothstep, fbm2, valueNoise2 } from './environment-field.js';
import { makeContactPatch, makeMergedContactPatches } from './contact-patch.js';

const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hexRgb = (hex) => [((hex >> 16) & 255) / 255,
  ((hex >> 8) & 255) / 255, (hex & 255) / 255];
// sRGB 调色板(地面生态色族;场景可覆盖,数值是起始档非标定真值)
export const GROUND_PALETTE = {
  base: 0x3f6b2e,      // 基线草地(bypass 色)
  dryGrass: 0x6d8a3a,  // 干草黄绿
  moss: 0x2c5c26,      // 苔藓深绿
  soil: 0x4c3a26,      // 露土
  wetMud: 0x33291c,    // 湿泥
  gravel: 0x767a70,    // 近岸碎石土
  litter: 0x5d4a24,    // 落叶层棕
};
function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---- B 多尺度地表材质(纯核) ----
// 三个尺度带不交叠:宏 0.045/m(生态斑块) 中 0.38/m(土/草交界)
// 微 2.6/m(颗粒,顶点分辨率不够时由 fragment 注入补,见 makeGroundMesh)
// 混色由场驱动:湿度->苔藓/湿泥,落叶势->落叶层,近岸->碎石土,
// 坡度->露土。dose 线性混回 base(dose=0 严格等于 base)。
// 2026-12-19 表达面修复(跨题复测缺口 4):palette 本就可换色,新增
// weights{key:倍率} 逐混色层剂量(湿度暗带减半=weights{moss:.5,
// wetMud:.5};talus 向草色收=soil 色近草+weights.soil<1)、
// microAmp 微颗粒振幅(雪面 0.1-0.2 防脏灰,默认 1 与旧版逐值等价)、
// maskFn(x,z,sample)->{color:hex|[r,g,b],amount,roughness?}|null
// 分区/路径/轮迹图案通道(amount=1 全覆盖该点混色,dose 仍混回 base)。
export function groundSurfaceAt(field, x, z, {
  palette = GROUND_PALETTE, dose = 1, seed = 7,
  weights = null, microAmp = 1, maskFn = null,
} = {}) {
  const pal = { ...GROUND_PALETTE, ...palette };
  const base = hexRgb(pal.base);
  if (!(dose > 0)) return { color: base, roughness: 0.96, wetness: 0, moisture: 0 };
  const w = (k) => (weights && weights[k] !== undefined ? weights[k] : 1);
  const s = field.sample(x, z);
  const macro = fbm2(x * 0.045, z * 0.045, { octaves: 3, seed });
  const meso = fbm2(x * 0.38, z * 0.38, { octaves: 3, seed: seed + 31 });
  const micro = valueNoise2(x * 2.6, z * 2.6, seed + 57);
  let c = mix3(hexRgb(pal.dryGrass), hexRgb(pal.base),
    clamp01(0.25 + macro * 0.9 + s.moisture * 0.35 * w('moisture')));
  c = mix3(c, hexRgb(pal.moss),
    clamp01((s.moss * 0.85 + smoothstep(0.62, 0.9, s.moisture) * 0.4) * w('moss'))
    * (0.55 + meso * 0.6));
  c = mix3(c, hexRgb(pal.litter),
    clamp01(s.litter * 0.75 * w('litter')) * smoothstep(0.35, 0.75, meso));
  c = mix3(c, hexRgb(pal.soil),
    clamp01((smoothstep(0.3, 0.85, s.slope) * 0.8
      + smoothstep(0.72, 0.95, meso) * 0.35) * w('soil')));
  c = mix3(c, hexRgb(pal.gravel),
    clamp01(s.gravel * 0.7 * w('gravel')) * smoothstep(0.3, 0.7, micro));
  c = mix3(c, hexRgb(pal.wetMud), clamp01(s.wetness * 1.15 * w('wetMud')));
  const grain = 1 + (micro - 0.5) * 0.28 * microAmp; // amp=1 即旧 0.86+micro*0.28
  c = c.map((v) => clamp01(v * grain));
  let roughness = 0.96 - 0.5 * s.wetness * w('wetMud') - 0.08 * s.moisture;
  if (maskFn) {
    const m = maskFn(x, z, s);
    if (m && m.amount > 0) {
      const mc = Array.isArray(m.color) ? m.color : hexRgb(m.color);
      c = mix3(c, mc, clamp01(m.amount));
      if (m.roughness !== undefined) {
        roughness = roughness + (m.roughness - roughness) * clamp01(m.amount);
      }
    }
  }
  const d = clamp01(dose);
  return {
    color: mix3(base, c, d),
    roughness: 0.96 + (roughness - 0.96) * d,
    wetness: s.wetness, moisture: s.moisture,
  };
}
// THREE 地面:与基线同尺寸/同分段时几何三角数不变,增益只来自
// 顶点混色+fragment 微颗粒注入(注入命中断言,防 replace 静默失败)。
// 2026-12-19 缺口 1 修复:默认按 field 高度位移(displace:true),
// 与 scatterPlan 的 y=sample.height、湿带/接触 y 同一事实源——
// talus 坡/雪漂/路径凹陷直接写进 heightFn 即可;displace:false
// 回旧平网(负对照/主体布局冻结在 y=0 时用,此时散布须 groundY:0)。
// dose=0 只回 base 色,位移保留(与基线地形等价,bypass 仍成立)。
// microDetail:true|false|振幅数(雪面传 0.1-0.2,0/false 不注入);
// weights/maskFn/microAmp 透传 groundSurfaceAt(microAmp 缺省随
// microDetail 振幅,显式传则以显式为准)。
export function makeGroundMesh(THREE, field, {
  width = 80, depth = 90, segX = 48, segZ = 48, palette, dose = 1,
  seed = 7, baseColorFn = null, microDetail = true,
  displace = true, weights = null, maskFn = null, microAmp = null,
  offsetX = 0, offsetZ = 0,
} = {}) {
  const microAmpEff = microAmp !== null ? microAmp
    : (typeof microDetail === 'number' ? microDetail : 1);
  const g = new THREE.PlaneGeometry(width, depth, segX, segZ);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, col = [];
  const tmp = new THREE.Color();
  const heightAt = field
    ? (field.heightFn || ((x, z) => field.sample(x, z).height))
    : () => 0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + offsetX, z = p.getZ(i) + offsetZ;
    if (displace) p.setY(i, heightAt(x, z));
    let rgb;
    if (dose > 0) {
      rgb = groundSurfaceAt(field, x, z, {
        palette, dose, seed, weights, maskFn, microAmp: microAmpEff,
      }).color;
    } else if (baseColorFn) { const c = baseColorFn(x, z); rgb = [c.r, c.g, c.b]; }
    else rgb = hexRgb((palette && palette.base) || GROUND_PALETTE.base);
    tmp.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
    col.push(tmp.r, tmp.g, tmp.b);
  }
  if (p.needsUpdate !== undefined) p.needsUpdate = true;
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 });
  mat.userData.groundInjected = false;
  mat.userData.groundMicroAmp = microAmpEff;
  if (dose > 0 && microDetail && microAmpEff > 0) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uGroundDose = { value: clamp01(dose) };
      shader.uniforms.uGroundMicro = { value: microAmpEff };
      const vHead = 'varying vec3 vGroundW;\n';
      const vMain = '#include <worldpos_vertex>\n'
        + 'vGroundW = (modelMatrix * vec4(transformed,1.0)).xyz;\n';
      const fHead = 'varying vec3 vGroundW;\nuniform float uGroundDose;\n'
        + 'uniform float uGroundMicro;\n'
        + 'float gHash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }\n'
        + 'float gNoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);\n'
        + ' return mix(mix(gHash(i),gHash(i+vec2(1,0)),f.x),'
        + 'mix(gHash(i+vec2(0,1)),gHash(i+vec2(1,1)),f.x),f.y); }\n';
      const fColor = '#include <color_fragment>\n'
        + '{ float meso = gNoise(vGroundW.xz*2.1);'
        + ' float micro = gNoise(vGroundW.xz*11.0);'
        + ' float fleck = step(0.93, gHash(floor(vGroundW.xz*14.0)));'
        // uGroundMicro=1 即旧振幅;雪面 0.15 时颗粒只剩 ±2% 级不读脏
        + ' float inner = (0.78+meso*0.34)*(0.88+micro*0.24)+fleck*0.10;'
        + ' float k = mix(1.0, 1.0+(inner-1.0)*uGroundMicro, uGroundDose);'
        + ' diffuseColor.rgb *= k; }\n';
      const fRough = '#include <roughnessmap_fragment>\n'
        + 'roughnessFactor = clamp(roughnessFactor'
        + ' - (gNoise(vGroundW.xz*1.4)-0.5)*0.22*uGroundDose*uGroundMicro, 0.35, 1.0);\n';
      const hits = [
        ['#include <common>', '#include <common>\n' + vHead, 'vertexShader'],
        ['#include <worldpos_vertex>', vMain, 'vertexShader'],
        ['#include <common>', '#include <common>\n' + fHead, 'fragmentShader'],
        ['#include <color_fragment>', fColor, 'fragmentShader'],
        ['#include <roughnessmap_fragment>', fRough, 'fragmentShader'],
      ];
      for (const [from, to, stage] of hits) {
        if (!shader[stage].includes(from)) {
          throw new Error(`ground-contact shader inject miss: ${from} in ${stage}`);
        }
        shader[stage] = shader[stage].replace(from, to);
      }
      mat.userData.groundInjected = true;
    };
  }
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  mesh.name = 'ground-contact-ground';
  if (offsetX || offsetZ) mesh.position.set(offsetX, 0, offsetZ);
  mesh.userData.stats = { displaced: !!displace, microAmp: microAmpEff };
  return mesh;
}

// ---- C 接触落地(纯计划 + THREE 组装) ----
// anchors: [{x,z,radius,kind:'tree'|'rock'|'collar',height,collarScale?}]
// 树=板根鳍+根盘,岩/普通干/建筑=collar 土裙环('collar' 为
// 'rock' 的正名别名,2026-12-19;矩形 footprint/背风裙剖面仍缺,
// 见规格 PARTIAL)。鳍数/朝向由种子定,长度随半径与湿度。
// plan 带 y=field 高度,makeContactGroup 逐锚贴地(与位移地面一致)。
export function contactPlan(anchors, field, { seed = 11, dose = 1 } = {}) {
  if (!(dose > 0)) return [];
  const R = rng(seed);
  return anchors.map((a) => {
    const s = field ? field.sample(a.x, a.z)
      : { moisture: 0.4, wetness: 0, height: 0 };
    const fins = [];
    if (a.kind === 'tree') {
      const n = 5 + Math.floor(R() * 3);
      const phase = R() * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        fins.push({
          angle: phase + (i / n) * Math.PI * 2 + (R() - 0.5) * 0.5,
          len: a.radius * (2.6 + R() * 1.8) * (0.7 + 0.6 * clamp01(dose)),
          height: (a.height || 1.1) * (0.75 + R() * 0.6),
          thick: Math.max(0.05, a.radius * 0.34),
        });
      }
    }
    return {
      x: a.x, z: a.z, y: s.height || 0, radius: a.radius,
      kind: a.kind || 'rock',
      height: a.height || a.radius * 2,
      collarRadius: a.radius * (a.kind === 'tree' ? 3.1 : 1.85)
        * (1 + 0.35 * s.moisture) * (0.6 + 0.4 * clamp01(dose))
        * (a.collarScale || 1),
      collarDark: clamp01(0.35 + 0.5 * s.moisture + 0.3 * s.wetness),
      fins,
    };
  });
}
function pushTri(pos, col, a, b, c, ca, cb, cc) {
  pos.push(...a, ...b, ...c); col.push(...ca, ...cb, ...cc);
}
export function makeContactGroup(THREE, plan, {
  sunDir = [0.4, 0.8, -0.3], barkColor = 0x4e4030, soilColor = 0x3a2e1e,
  withPatches = true, groundY = null, mergePatches = true,
  patchOpacity = 0.34,
} = {}) {
  // groundY 缺省逐锚用 plan.y(field 高度);显式传数则全组覆盖(旧行为)
  const yOf = (item) => (groundY !== null && groundY !== undefined
    ? groundY : (item.y || 0));
  const group = new THREE.Group();
  group.name = 'ground-contact-contact';
  if (!plan.length) return group;
  const bark = hexRgb(barkColor), soil = hexRgb(soilColor);
  const tmp = new THREE.Color();
  const lin = (rgb, k = 1) => {
    tmp.setRGB(rgb[0] * k, rgb[1] * k, rgb[2] * k, THREE.SRGBColorSpace);
    return [tmp.r, tmp.g, tmp.b];
  };
  // 板根鳍:三角剖面棱柱(干面->地面渐入土),全部合并一几何一 draw
  const pos = [], col = [];
  for (const item of plan) for (const f of item.fins) {
    const dx = Math.cos(f.angle), dz = Math.sin(f.angle);
    const px = -dz * f.thick / 2, pz = dx * f.thick / 2;
    const gy = yOf(item);
    const base = [item.x + dx * item.radius * 0.55, gy - 0.06, item.z + dz * item.radius * 0.55];
    const top = [item.x + dx * item.radius * 0.8, gy + f.height, item.z + dz * item.radius * 0.8];
    const tip = [item.x + dx * (item.radius + f.len), gy - 0.05, item.z + dz * (item.radius + f.len)];
    const cTop = lin(bark, 1.05), cBase = lin(mix3(bark, soil, 0.55)), cTip = lin(soil, 0.9);
    for (const sgn of [1, -1]) {
      const o = [px * sgn, 0, pz * sgn];
      const A = [base[0] + o[0], base[1], base[2] + o[2]];
      const B = [top[0] + o[0], top[1], top[2] + o[2]];
      const C = [tip[0] + o[0] * 0.3, tip[1], tip[2] + o[2] * 0.3];
      if (sgn > 0) pushTri(pos, col, A, B, C, cBase, cTop, cTip);
      else pushTri(pos, col, A, C, B, cBase, cTip, cTop);
    }
    // 鳍脊面(顶->尖的窄面,防侧面看成纸片)
    const B1 = [top[0] + px, top[1], top[2] + pz], B2 = [top[0] - px, top[1], top[2] - pz];
    const C1 = [tip[0] + px * 0.3, tip[1], tip[2] + pz * 0.3];
    const C2 = [tip[0] - px * 0.3, tip[1], tip[2] - pz * 0.3];
    pushTri(pos, col, B1, B2, C2, cTop, cTop, cTip);
    pushTri(pos, col, B1, C2, C1, cTop, cTip, cTip);
  }
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const fins = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.95, side: THREE.DoubleSide,
    }));
    fins.castShadow = fins.receiveShadow = true;
    group.add(fins);
  }
  // 根盘/土裙:径向 alpha 渐隐圆盘合并(顶点 RGBA),湿土压暗
  const dPos = [], dCol = [], dIdx = [];
  let vBase = 0;
  const SEG = 20;
  for (const item of plan) {
    const c = lin(soil, 1 - item.collarDark * 0.45);
    dPos.push(item.x, yOf(item) + 0.025, item.z);
    dCol.push(c[0], c[1], c[2], 0.82);
    for (let ring = 1; ring <= 2; ring++) {
      const r = item.collarRadius * (ring === 1 ? 0.55 : 1);
      const alpha = ring === 1 ? 0.55 : 0;
      for (let i = 0; i < SEG; i++) {
        const a = (i / SEG) * Math.PI * 2;
        const wob = 1 + (valueNoise2(Math.cos(a) * 2 + item.x, Math.sin(a) * 2 + item.z, 5) - 0.5) * 0.35;
        dPos.push(item.x + Math.cos(a) * r * wob, yOf(item) + 0.025 - ring * 0.004,
          item.z + Math.sin(a) * r * wob);
        dCol.push(c[0], c[1], c[2], alpha);
      }
    }
    for (let i = 0; i < SEG; i++) {
      const a = 1 + i, b = 1 + (i + 1) % SEG;
      dIdx.push(vBase, vBase + b, vBase + a);
      const c1 = 1 + SEG + i, c2 = 1 + SEG + (i + 1) % SEG;
      dIdx.push(vBase + a, vBase + b, vBase + c2, vBase + a, vBase + c2, vBase + c1);
    }
    vBase += 1 + SEG * 2;
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.Float32BufferAttribute(dPos, 3));
  dg.setAttribute('color', new THREE.Float32BufferAttribute(dCol, 4));
  dg.setIndex(dIdx); dg.computeVertexNormals();
  const discs = new THREE.Mesh(dg, new THREE.MeshStandardMaterial({
    vertexColors: true, transparent: true, roughness: 0.9,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  }));
  discs.receiveShadow = true; discs.renderOrder = 1;
  group.add(discs);
  // 方向接触影:复用 contact-patch(影方向与太阳同源)。默认合并
  // 单 draw(2026-12-19:逐锚一 draw 是 Ground6 F draw +45% 主因,
  // 68 贴片 -> 1 draw,视觉等价论证见 contact-patch.js);
  // mergePatches:false 回逐件版(负对照/逐贴片句柄)。
  let patchDraws = 0;
  if (withPatches && plan.length) {
    const items = plan.map((item) => {
      const r = item.radius * 1.15;
      const gy = yOf(item);
      return {
        bbox: {
          min: [item.x - r, gy, item.z - r],
          max: [item.x + r, gy + Math.min(item.height, 2.2), item.z + r],
        },
        // color 0x14200f 深绿影色偏(2026-12-19 修后生效,见
        // contact-patch.md);雪面靠 patchOpacity 减淡
        toLight: sunDir, groundY: gy, opacity: patchOpacity,
        color: 0x14200f, lift: 0.035,
      };
    });
    if (mergePatches) {
      group.add(makeMergedContactPatches(THREE, items));
      patchDraws = 1;
    } else {
      for (const it of items) group.add(makeContactPatch(THREE, it));
      patchDraws = items.length;
    }
  }
  group.userData.stats = {
    anchors: plan.length,
    fins: plan.reduce((t, i) => t + i.fins.length, 0),
    finTris: pos.length / 9, discTris: dIdx.length / 3,
    patches: withPatches ? plan.length : 0,
    patchDraws, patchTris: withPatches ? plan.length * 2 : 0,
  };
  return group;
}

// ---- D 水位湿润带(纯几何数组 + THREE 组装) ----
// 沿水道中心线双岸条带:内缘湿泥深色低粗糙->外缘渐隐回地面,
// 水线处一条泡沫碎边(alpha 由噪声打碎,非连续白线)
export function wetBandGeometry(path, field, {
  inner = 0.1, outer = 1.7, dose = 1, seed = 13, foam = true,
  mudColor = 0x2e2417, foamColor = 0xdfe8d8, yMode = 'water', lift = 0.03,
} = {}) {
  // yMode:'water' 带面不低于水位(湿带旧行为);'terrain' 贴地形
  // 高度(路径带:雪面凹陷/土路低于 0 时不浮空,2026-12-19 缺口 6)
  const empty = { positions: [], colors: [], indices: [], foam: null };
  if (!(dose > 0) || !path || path.length < 2) return empty;
  const pos = [], col = [], idx = [];
  const fPos = [], fCol = [], fIdx = [];
  const tmpMud = hexRgb(mudColor), tmpFoam = hexRgb(foamColor);
  const rows = [0, 0.35, 0.7, 1]; // 内->外归一偏移
  let vBase = 0, fBase = 0;
  for (const side of [1, -1]) {
    const start = vBase;
    path.forEach(([cx, cz], i) => {
      const [nx, nz] = path[Math.min(path.length - 1, i + 1)];
      const [px2, pz2] = path[Math.max(0, i - 1)];
      let tx = nx - px2, tz = nz - pz2;
      const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const ox = -tz * side, oz = tx * side;
      const wob = 0.75 + fbm2(i * 0.35, side * 7.3, { octaves: 2, seed }) * 0.6;
      for (const t of rows) {
        const off = (inner + (outer - inner) * t) * wob;
        const x = cx + ox * off, z = cz + oz * off;
        const s = field ? field.sample(x, z) : { height: 0, wetness: 1 - t };
        const floorY = yMode === 'terrain' ? s.height
          : Math.max(s.height, field ? (field.waterLevel || 0) : 0);
        const y = floorY + lift - t * 0.008;
        pos.push(x, y, z);
        const dark = 0.75 + 0.45 * (1 - t);
        col.push(tmpMud[0] * dark, tmpMud[1] * dark, tmpMud[2] * dark,
          clamp01(dose) * (1 - t) * (1 - t) * 0.88);
      }
      if (foam) {
        for (const t of [0, 1]) {
          const off = (inner - 0.06 + t * 0.22) * wob;
          const x = cx + ox * off, z = cz + oz * off;
          const broken = valueNoise2(i * 0.9, side * 3.1 + t, seed + 3);
          fPos.push(x, 0.045, z);
          fCol.push(tmpFoam[0], tmpFoam[1], tmpFoam[2],
            clamp01(dose) * smoothstep(0.45, 0.8, broken) * (t ? 0.12 : 0.5));
        }
      }
    });
    const n = path.length, R = rows.length;
    for (let i = 0; i + 1 < n; i++) for (let r = 0; r + 1 < R; r++) {
      const a = start + i * R + r, b = a + R;
      if (side > 0) idx.push(a, b, a + 1, b, b + 1, a + 1);
      else idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    vBase += n * R;
    if (foam) {
      for (let i = 0; i + 1 < path.length; i++) {
        const a = fBase + i * 2;
        if (side > 0) fIdx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
        else fIdx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
      fBase += path.length * 2;
    }
  }
  return {
    positions: pos, colors: col, indices: idx,
    foam: foam ? { positions: fPos, colors: fCol, indices: fIdx } : null,
  };
}
export function makeWetBand(THREE, path, field, opts = {}) {
  const geo = wetBandGeometry(path, field, opts);
  const group = new THREE.Group();
  group.name = 'ground-contact-wetband';
  if (!geo.positions.length) return group;
  const tmp = new THREE.Color();
  const toLin = (colors) => {
    const out = [];
    for (let i = 0; i < colors.length; i += 4) {
      tmp.setRGB(colors[i], colors[i + 1], colors[i + 2], THREE.SRGBColorSpace);
      out.push(tmp.r, tmp.g, tmp.b, colors[i + 3]);
    }
    return out;
  };
  const build = (data, rough) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(toLin(data.colors), 4));
    g.setIndex(data.indices); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      vertexColors: true, transparent: true, roughness: rough,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      side: THREE.DoubleSide,
    }));
    m.receiveShadow = true; m.renderOrder = 1;
    return m;
  };
  group.add(build(geo, opts.roughness !== undefined ? opts.roughness : 0.42));
  if (geo.foam) group.add(build(geo.foam, 0.6));
  group.userData.stats = { tris: geo.indices.length / 3
    + (geo.foam ? geo.foam.indices.length / 3 : 0) };
  return group;
}
// D 泛化:路径压实带(2026-12-19 缺口 6)。与湿带同几何核,语义
// 独立:无泡沫、贴地形 y、颜色/粗糙由场景给(雪面压实偏蓝灰低粗糙,
// 土路偏干土色)。inner/outer=带内/外缘距路径中心线距离(米)。
export function pathBandGeometry(path, field, opts = {}) {
  return wetBandGeometry(path, field, {
    inner: 0, outer: 1.0, foam: false, yMode: 'terrain', lift: 0.025,
    mudColor: 0x8a7a5e, ...opts,
  });
}
export function makePathBand(THREE, path, field, opts = {}) {
  const group = makeWetBand(THREE, path, field, {
    inner: 0, outer: 1.0, foam: false, yMode: 'terrain', lift: 0.025,
    mudColor: 0x8a7a5e, roughness: 0.8, ...opts,
  });
  group.name = 'ground-contact-pathband';
  return group;
}

// ---- E 环境驱动散布(纯计划 + THREE 组装) ----
// 拒绝采样:候选点按该类势能概率接受,势能低处自然稀疏;
// accept(x,z,sample,kind) 可加场景约束(如避开路面/主体)。
// 2026-12-19 表达面修复(跨题复测缺口 2/3):种类表可注入——
// scatterPlan(field,{kinds:{名:{...}}}) 覆盖/新增种类,字段:
//   potential: 场通道名 | (x,z,sample)->[0,1] 自定义势(风场/墙脚/
//     路径势工厂见 environment-field make*Potential);缺省按旧生态势
//   floor: 保底密度,势=floor+(1-floor)*potential(花 0.45+0.55 甜点)
//   exponent: 接受概率 pow(势,exponent),缺省 0.75
//   scale:[min,max] 米;tints:[hex..](银杏金叶/红棕碎石/冰块色可配)
//   count: 件数(优先于 counts[名]);geometry:'leaf'|'leafFlat'|
//     'mound'|'rock'|'flower'|'tuft'(组装形制,自定义名默认 'rock';
//     leafFlat=2 tri 平叶,城市落叶/大面积 litter 成本档,2026-12-19
//     银杏复测:折 V 叶卡小尺度读三角碎片且 6 tri/片)
//   minDistWater: 距水下限(缺省 pebble -0.25 其余 0.12;无水题材
//     distWater=Infinity 不受影响);yOffset/squashY 组装微调
// scatterPlan 不传空间分布新参数时保留旧 RNG 序列。scatterLayout 总是按种类分流。
export const SCATTER_KINDS = {
  litter: {
    potential: 'litter', scale: [0.16, 0.34], geometry: 'leaf',
    tints: [0x6d5426, 0x7d6430, 0x54401e, 0x8a7038],
  },
  moss: {
    potential: 'moss', scale: [0.35, 0.95], geometry: 'mound',
    tints: [0x2c5c26, 0x38682c, 0x244e20],
  },
  pebble: {
    potential: 'gravel', scale: [0.07, 0.24], geometry: 'rock',
    tints: [0x767a70, 0x686e62, 0x82867a, 0x5d6258], minDistWater: -0.25,
  },
  // 花:茎+花头两层实例(组装 2 draw);scale 为整体倍率,势缺省
  // 喜光缓坡(1-shade),题材甜点带用 potential/floor 注入覆盖
  flower: {
    potential: (x, z, s) => clamp01((1 - s.shade)
      * (1 - smoothstep(0.35, 0.9, s.slope))),
    scale: [0.7, 1.3], geometry: 'flower',
    tints: [0xe8e4f2, 0xd96a8a, 0xf2c53d, 0xb48ad9, 0xffffff],
  },
  // 草丛:锥簇,势缺省湿度×光照
  tuft: {
    potential: (x, z, s) => clamp01(s.moisture * (0.4 + 0.6 * s.tau)),
    scale: [0.7, 1.4], geometry: 'tuft',
    tints: [0x4f6a30, 0x6d8a3a, 0x86a04c],
  },
};
// 每类的位置、筛选和外观分别派生，调色或拒绝不会改变后续候选序列。
function scatterRng(seed, name) {
  let h = (seed | 0) ^ 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return rng(h);
}

function candidateSampler({ mode = 'uniform', path, width = 0, centers, radius },
  { minX, maxX, minZ, maxZ }, target, R) {
  const w = maxX - minX, d = maxZ - minZ;
  const validPoint = p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  if (mode === 'uniform') return () => [minX + R() * w, minZ + R() * d];
  if (mode === 'stratified') {
    // 等面积分层：末行不足时按格数分配行高。每轮每个未填格只试一次。
    const cols = d === 0 ? target : Math.max(1, Math.min(target, Math.round(Math.sqrt(target * w / d))));
    let pending = Array.from({ length: target }, (_, i) => target - i - 1);
    let retry = [], cell;
    return (failed) => {
      if (failed) retry.push(cell);
      if (!pending.length) {
        pending = retry.reverse();
        retry = [];
      }
      cell = pending.pop();
      const first = cell - cell % cols, n = Math.min(cols, target - first);
      return [minX + (cell - first + R()) * w / n, minZ + (first + R() * n) * d / target];
    };
  }
  if (mode === 'cluster') {
    if (!Array.isArray(centers) || !centers.length || !centers.every(validPoint)
      || !Number.isFinite(radius) || radius <= 0) throw new Error('scatter cluster needs centers and radius > 0');
    return () => {
      const [x, z] = centers[Math.floor(R() * centers.length)];
      const a = R() * Math.PI * 2, r = radius * Math.sqrt(R());
      return [x + r * Math.cos(a), z + r * Math.sin(a)];
    };
  }
  if (mode !== 'path') throw new Error(`unknown scatter mode: ${mode}`);
  if (!Array.isArray(path) || !path.every(validPoint) || !Number.isFinite(width) || width < 0)
    throw new Error('scatter path needs [x,z] points and width >= 0');
  let length = 0;
  const segments = [];
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1], dx = path[i][0] - x, dz = path[i][1] - z;
    const len = Math.hypot(dx, dz);
    if (!len) continue;
    segments.push({ x, z, ux: dx / len, uz: dz / len, start: length });
    length += len;
  }
  if (!(length > 0 && Number.isFinite(length))) throw new Error('scatter path needs finite positive length');
  return () => {
    const t = R() * length, offset = (2 * R() - 1) * width;
    let lo = 0, hi = segments.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1;
      if (segments[mid].start <= t) lo = mid;
      else hi = mid;
    }
    const { x, z, ux, uz, start } = segments[lo];
    return [x + ux * (t - start) - uz * offset, z + uz * (t - start) + ux * offset];
  };
}

// 格宽等于最小间距，九格覆盖全部可能冲突。仅在候选通过全部约束后登记。
function spacingFilter(distance) {
  if (!distance) return () => true;
  const cells = new Map();
  return (x, z) => {
    const a = Math.floor(x / distance), b = Math.floor(z / distance);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const near = cells.get(`${a + i},${b + j}`);
      if (near?.some(p => Math.hypot(x - p.x, z - p.z) < distance)) return false;
    }
    const key = `${a},${b}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push({ x, z });
    return true;
  };
}

export function scatterPlan(field, opts = {}) {
  const spatial = opts.distribution || opts.minDistance !== undefined || opts.exclude
    || Object.values(opts.kinds || {}).some(k => k?.distribution);
  return planScatter(field, opts, !spatial).items;
}

export function scatterLayout(field, opts = {}) {
  return planScatter(field, opts, false);
}

function planScatter(field, {
  seed = 17, dose = 1, bounds = { minX: -14, maxX: 14, minZ: -34, maxZ: 17 },
  counts = { litter: 900, moss: 260, pebble: 320 },
  kinds = null, accept = null, maxAttemptsPerItem = 24,
  distribution = {}, minDistance = 0, exclude = [],
} = {}, legacy = false) {
  const items = [], diagnostics = [];
  if (!(dose > 0)) return { items, diagnostics };
  if (!Number.isFinite(minDistance) || minDistance < 0 || !Number.isFinite(maxAttemptsPerItem)
    || maxAttemptsPerItem < 0 || !Array.isArray(exclude)
    || exclude.some(c => ![c.x, c.z, c.radius].every(Number.isFinite) || c.radius < 0))
    throw new Error('invalid scatter distance, attempt budget or exclusion circle');
  const { minX, minZ, maxX, maxZ } = bounds;
  if (![minX, minZ, maxX, maxZ].every(Number.isFinite) || minX > maxX || minZ > maxZ)
    throw new Error('invalid scatter bounds');
  const reserve = spacingFilter(minDistance);
  const shared = rng(seed);
  // 顺序:内置三类在前(旧序列),kinds 新增类按声明序追加;
  // 只覆盖内置类参数不新增时,RNG 消耗序与旧版一致
  const order = ['litter', 'moss', 'pebble'];
  if (kinds) for (const k of Object.keys(kinds)) {
    if (!order.includes(k)) order.push(k);
  }
  for (const kind of order) {
    const cfg = { ...(SCATTER_KINDS[kind] || { geometry: 'rock' }),
      ...((kinds && kinds[kind]) || {}) };
    const declared = cfg.count !== undefined ? cfg.count : (counts[kind] || 0);
    const target = Math.round(declared * clamp01(dose));
    if (!Number.isSafeInteger(target) || !Number.isSafeInteger(Math.ceil(target * maxAttemptsPerItem)))
      throw new Error('invalid scatter count or attempt budget');
    if (!(target > 0)) continue;
    if (!cfg.tints || !cfg.tints.length || !cfg.scale) {
      throw new Error(`scatterPlan kind "${kind}" needs tints and scale`);
    }
    const potFn = typeof cfg.potential === 'function' ? cfg.potential
      : (x, z, s) => s[cfg.potential || 'gravel'];
    const floor = clamp01(cfg.floor || 0);
    const exponent = cfg.exponent !== undefined ? cfg.exponent : 0.75;
    const minDist = cfg.minDistWater !== undefined ? cfg.minDistWater : 0.12;
    const stream = `scatter/${kind}`;
    const draw = key => legacy ? shared : scatterRng(seed, `${stream}/${key}`);
    const propose = candidateSampler(cfg.distribution || distribution, bounds, target, draw('position'));
    const chance = draw('accept'), R = draw('appearance');
    const rejected = { bounds: 0, excluded: 0, water: 0, potential: 0, accept: 0, distance: 0 };
    let placed = 0, attempts = 0, failed = false;
    while (placed < target && attempts < target * maxAttemptsPerItem) {
      attempts++;
      const [x, z] = propose(failed);
      failed = true;
      if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) {
        rejected.bounds++; continue;
      }
      if (exclude.some(c => Math.hypot(x - c.x, z - c.z) <= c.radius)) {
        rejected.excluded++; continue;
      }
      const s = field.sample(x, z);
      if (s.distWater < minDist) { rejected.water++; continue; }
      const pot = clamp01(floor + (1 - floor) * clamp01(potFn(x, z, s)));
      if (chance() > Math.pow(pot, exponent)) { rejected.potential++; continue; }
      if (accept && !accept(x, z, s, kind)) { rejected.accept++; continue; }
      if (!reserve(x, z)) { rejected.distance++; continue; }
      failed = false;
      items.push({
        kind, x, z, y: s.height, rot: R() * Math.PI * 2,
        scale: cfg.scale[0] + R() * (cfg.scale[1] - cfg.scale[0]),
        tint: cfg.tints[Math.floor(R() * cfg.tints.length)],
        potential: pot, moisture: s.moisture, distWater: s.distWater,
        geometry: cfg.geometry || 'rock',
        yOffset: cfg.yOffset, squashY: cfg.squashY,
      });
      placed++;
    }
    diagnostics.push({ kind, stream, requested: target, placed, shortfall: target - placed,
      attempts, rejected });
  }
  return { items, diagnostics };
}
// 组装:按 kind 分组,每类一 InstancedMesh(flower 茎+头两层);
// kinds 覆盖组装面:{名:{geometry:THREE几何|形制名,materialOpts,
// yOffset,squashY,roughness}}。groundY 缺省逐件用 item.y(场高度,
// 与位移地面一致);显式传数全组覆盖(旧平网负对照)。
export function makeScatterGroup(THREE, items, { groundY = null, kinds = null } = {}) {
  const group = new THREE.Group();
  group.name = 'ground-contact-scatter';
  const stats = { litter: 0, moss: 0, pebble: 0, tris: 0, draws: 0, byKind: {} };
  group.userData.stats = stats;
  if (!items.length) return group;
  const byKind = {};
  for (const it of items) (byKind[it.kind] = byKind[it.kind] || []).push(it);
  const dummy = new THREE.Object3D();
  const geoTris = (geo) => (geo.index ? geo.index.count
    : geo.attributes.position.count) / 3;
  const fill = (list, geo, mat, yFn, squashY = 1, scaleMul = 1, fixedColor = null) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => {
      dummy.position.set(it.x, (groundY ?? it.y ?? 0) + yFn(it), it.z);
      dummy.rotation.set(0, it.rot, 0);
      dummy.scale.set(it.scale * scaleMul,
        it.scale * scaleMul * squashY, it.scale * scaleMul);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      im.setColorAt(i, new THREE.Color(fixedColor !== null ? fixedColor : it.tint));
    });
    im.receiveShadow = true;
    im.castShadow = false;
    group.add(im);
    stats.tris += Math.round(geoTris(geo)) * list.length;
    stats.draws += 1;
  };
  // 形制几何(懒建,同组内共享)
  const geos = {};
  const buildGeo = (shape) => {
    if (geos[shape]) return geos[shape];
    let geo;
    if (shape === 'leaf') {
      // 落叶:折 V 叶卡平放(与叶幕叶卡同族形制,贴地微倾)
      const leafPos = [-0.5, 0, 0, 0, 0.06, 0.1, 0.5, 0, 0,
        -0.28, 0.02, 0.55, 0, 0.09, 0.62, 0.28, 0.02, 0.55, 0, 0.03, 1];
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(leafPos, 3));
      geo.setIndex([0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5, 3, 6, 4, 4, 6, 5]);
      geo.computeVertexNormals();
    } else if (shape === 'leafFlat') {
      // 平叶:2 tri 矩形叶卡(宽 1 深 .76),贴地;大面积城市落叶用,
      // 折 V 的 leaf 在 .15-.3m 尺度读三角碎片(银杏复测实证)
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(
        [-0.5, 0, -0.38, 0.5, 0, -0.38, 0.5, 0, 0.38, -0.5, 0, 0.38], 3));
      geo.setIndex([0, 2, 1, 0, 3, 2]);
      geo.computeVertexNormals();
    } else if (shape === 'mound') {
      geo = new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    } else if (shape === 'tuft') {
      geo = new THREE.ConeGeometry(0.11, 0.42, 5);
    } else if (shape === 'flowerHead') {
      geo = new THREE.IcosahedronGeometry(0.075, 0);
    } else if (shape === 'flowerStem') {
      geo = new THREE.ConeGeometry(0.035, 0.3, 4);
    } else { // rock 及未知形制
      geo = new THREE.IcosahedronGeometry(0.5, 0);
    }
    geos[shape] = geo;
    return geo;
  };
  const shapeDefaults = {
    leaf: { y: () => 0.035, squashY: 1, rough: 0.95, doubleSide: true },
    leafFlat: { y: () => 0.035, squashY: 1, rough: 0.95, doubleSide: true },
    mound: { y: () => 0.005, squashY: 0.32, rough: 1 },
    rock: { y: (it) => it.scale * 0.18, squashY: 0.72, rough: 0.95, flat: true },
    tuft: { y: (it) => 0.19 * it.scale, squashY: 1, rough: 0.95 },
    flower: { y: () => 0, squashY: 1, rough: 0.8 },
  };
  for (const [kind, list] of Object.entries(byKind)) {
    const over = (kinds && kinds[kind]) || {};
    const shape = over.geometry && typeof over.geometry === 'string'
      ? over.geometry : (list[0].geometry || 'rock');
    const dflt = shapeDefaults[shape] || shapeDefaults.rock;
    const yOff = over.yOffset !== undefined ? over.yOffset
      : (list[0].yOffset !== undefined ? list[0].yOffset : null);
    const yFn = yOff !== null ? () => yOff : dflt.y;
    const squashY = over.squashY !== undefined ? over.squashY
      : (list[0].squashY !== undefined ? list[0].squashY : dflt.squashY);
    const matOpts = {
      roughness: over.roughness !== undefined ? over.roughness : dflt.rough,
      ...(dflt.doubleSide ? { side: THREE.DoubleSide } : {}),
      ...(dflt.flat ? { flatShading: true } : {}),
      ...(over.materialOpts || {}),
    };
    if (shape === 'flower' && !(over.geometry && typeof over.geometry !== 'string')) {
      // 茎(定色绿)+花头(实例色)两层,同矩阵不同 y/形制
      fill(list, buildGeo('flowerStem'),
        new THREE.MeshStandardMaterial({ roughness: 0.95 }),
        (it) => yFn(it) + 0.13 * it.scale, 1, 1, 0x5d7538);
      fill(list, buildGeo('flowerHead'),
        new THREE.MeshStandardMaterial(matOpts),
        (it) => yFn(it) + 0.3 * it.scale, 1, 1, null);
    } else {
      const geo = over.geometry && typeof over.geometry !== 'string'
        ? over.geometry : buildGeo(shape);
      fill(list, geo, new THREE.MeshStandardMaterial(matOpts), yFn, squashY);
    }
    stats.byKind[kind] = list.length;
    if (kind in stats && typeof stats[kind] === 'number') stats[kind] = list.length;
  }
  return group;
}
export function auditGroundContact({ plan = [], scatter = [], wet = null } = {}) {
  const mean = (a, f) => (a.length ? a.reduce((t, v) => t + f(v), 0) / a.length : null);
  const byKind = (k) => scatter.filter((i) => i.kind === k);
  const scatterCounts = {};
  for (const i of scatter) scatterCounts[i.kind] = (scatterCounts[i.kind] || 0) + 1;
  return {
    contactAnchors: plan.length,
    fins: plan.reduce((t, i) => t + i.fins.length, 0),
    scatter: {
      litter: byKind('litter').length, moss: byKind('moss').length,
      pebble: byKind('pebble').length, ...scatterCounts,
    },
    // 生态一致性:苔藓平均湿度应高于落叶,碎石平均距水应最近
    mossMoisture: mean(byKind('moss'), (i) => i.moisture),
    litterMoisture: mean(byKind('litter'), (i) => i.moisture),
    pebbleDistWater: mean(byKind('pebble'), (i) => i.distWater),
    litterDistWater: mean(byKind('litter'), (i) => i.distWater),
    wetTris: wet ? wet.indices.length / 3 : 0,
  };
}
