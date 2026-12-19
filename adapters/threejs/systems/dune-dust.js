// systems/dune-dust @approx PARTIAL 沙丘尘墙:高度场沙丘(迎风缓/
// 背风陡剖面+蜿蜒脊线)+尘墙粒子/体积近似骨架。
// 覆盖缺口补齐(2026-12-17,spec/coverage-gaps.md §3):此前沙漠题
// 只有 sand 材质与 routing 一行「沙丘高度场+脊线高光」,无生成件——
// 对称正弦丘读雪堆/幕布(geology-assets 实证语境)。本件:横向
// 非对称剖面(迎风坡缓升约 10-15°/背风滑落面陡降近休止角
// ~32°,derived)+脊线沿走向蜿蜒+振幅沿脊调制+坡向顶点色;
// 尘墙:确定性粒子云(前锋面+高度衰减密度)+半透明 slab 层
// 体积近似(复用 thickness-volume slab 思路的薄版)。
// 诚实边界 PARTIAL:无风沙输运/脊线迁移模拟、无真体积光照
// (无自阴影步进,slab alpha 为解析近似)、粒子为 Points 非
// 软粒子深度淡出(需叠 systems/particle-system)、未实渲标定/
// 未盲评。THREE 由调用方注入,纯函数核可 node 单测。
// 约定:风沿 +X,脊线大体沿 Z,原点场地中心,y=0 丘间低地。
import { rng, clamp, stdMat, mesh } from '../forms/kit.js';

export function dunePlan(o = {}) {
  return {
    size: clamp(o.size ?? 120, 10, 2000),          // m,场地边长(方形)
    height: clamp(o.height ?? 8, .5, 120),         // m,丘高
    wavelength: clamp(o.wavelength ?? 64, 6, 600), // m,横向波长
    crestAt: clamp(o.crestAt ?? .76, .55, .9),     // 脊位 u(迎风段占比)
    meanderAmp: clamp(o.meanderAmp ?? 7, 0, 200),  // m,脊线蜿蜒幅
    meanderWave: clamp(o.meanderWave ?? 95, 12, 1200),
    ampMod: clamp(o.ampMod ?? .35, 0, .9),         // 沿脊振幅调制深度
    rippleAmp: clamp(o.rippleAmp ?? .05, 0, 1),    // m,风纹幅(几何档)
    seed: o.seed ?? 1,
  };
}

const frac = v => v - Math.floor(v);
const smooth = (a, b, v) => {
  const u = clamp((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};

// 横向剖面 u∈[0,1):0 丘间低地 -> crestAt 脊顶 -> 1 下一低地。
// 迎风段幂曲线缓升(近脊变陡),背风段近线性陡降(滑落面)。
export function duneProfile(plan, u) {
  u = frac(u);
  const c = plan.crestAt;
  if (u < c) {
    const s = u / c;
    return Math.pow(s, 1.55); // 缓升近脊变陡,脊点连续且锐(身份签名)
  }
  const s = (u - c) / (1 - c);
  return Math.pow(1 - s, 1.12); // 滑落面近直,趾部微凹
}

export function duneCrestOffset(plan, z) {
  return plan.meanderAmp
    * Math.sin(2 * Math.PI * z / plan.meanderWave + plan.seed * 1.37)
    + plan.meanderAmp * .38
    * Math.sin(2 * Math.PI * z / (plan.meanderWave * .41) + plan.seed * 2.9);
}

// 沿脊振幅调制(确定性):丘高沿 z 起伏,防等高长墙。
export function duneAmpAt(plan, z) {
  const m = .5 + .5 * Math.sin(2 * Math.PI * z / (plan.meanderWave * 1.7)
    + plan.seed * 4.1);
  return 1 - plan.ampMod + plan.ampMod * m;
}

export function duneHeightAt(plan, x, z) {
  const s = x - duneCrestOffset(plan, z);
  const u = frac(s / plan.wavelength);
  let h = plan.height * duneAmpAt(plan, z) * duneProfile(plan, u);
  // 风纹:迎风坡小波纹(波长约 .9m,近脊衰减),几何档起始值
  const windward = u < plan.crestAt ? Math.sin(Math.PI * u / plan.crestAt) : 0;
  h += plan.rippleAmp * windward
    * Math.sin(2 * Math.PI * s / .9 + Math.sin(z * .8) * 1.2);
  return h;
}

// 坡向着色乘子(纯函数):脊线提亮、背风面压暗、迎风面中性——
// 与光照无关的身份分带,真实明暗仍由法线/光照给。
export function duneShadeAt(plan, x, z) {
  const e = plan.wavelength * .01;
  const slopeX = (duneHeightAt(plan, x + e, z)
    - duneHeightAt(plan, x - e, z)) / (2 * e);
  const h01 = clamp(duneHeightAt(plan, x, z) / plan.height, 0, 1);
  const crestGlow = smooth(.82, 1, h01) * .22;
  const leeDark = clamp(-slopeX, 0, .8) * .38;
  const v = clamp(1 + crestGlow - leeDark, .45, 1.3);
  return [v, v * (1 - leeDark * .12), v * (1 - leeDark * .3)];
}

export function duneAudit(plan) {
  // 剖面最大坡度(迎风/背风分段数值微分,单位 rise/run)
  let windSlope = 0, leeSlope = 0;
  const N = 400;
  for (let i = 0; i < N; i++) {
    const u0 = i / N, u1 = (i + 1) / N;
    const d = (duneProfile(plan, u1) - duneProfile(plan, u0))
      * plan.height / (plan.wavelength / N);
    if (u0 < plan.crestAt) windSlope = Math.max(windSlope, d);
    else leeSlope = Math.max(leeSlope, -d);
  }
  return {
    windwardSlopeDeg: Math.atan(windSlope) * 180 / Math.PI,
    leeSlopeDeg: Math.atan(leeSlope) * 180 / Math.PI,
    slopeRatio: leeSlope / Math.max(windSlope, 1e-9),
    crestAt: plan.crestAt,
    meanderRatio: plan.meanderAmp / plan.wavelength,
  };
}

export function duneGeometry(THREE, plan, seg = 160) {
  const pos = [], col = [], uv = [], idx = [];
  const half = plan.size / 2;
  for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) {
    const x = -half + i / seg * plan.size;
    const z = -half + j / seg * plan.size;
    pos.push(x, duneHeightAt(plan, x, z), z);
    col.push(...duneShadeAt(plan, x, z));
    uv.push(x / 8, z / 8); // 8m/tile 起始档,材质 repeat 按 tileMeters 反推
    if (i < seg && j < seg) {
      const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1;
      idx.push(a, c, b, b, c, c + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  if (geo.computeVertexNormals) geo.computeVertexNormals();
  return geo;
}

export function dune(THREE, o = {}, mats = {}) {
  const plan = dunePlan(o);
  let mat = mats.sand ?? stdMat(THREE, o.color ?? 0xd9bd8f, .93);
  if (!mat.vertexColors && mat.clone) {
    mat = mat.clone(); mat.vertexColors = true;
  }
  const m = mesh(THREE, duneGeometry(THREE, plan, o.seg ?? 160), mat);
  m.name = 'dune';
  m.userData.plan = plan;
  return m;
}

// ---- 尘墙:前锋推进的粒子云 + slab 体积近似 ----
export function dustWallPlan(o = {}) {
  return {
    width: clamp(o.width ?? 160, 10, 2000),    // m,墙面横向宽(Z)
    height: clamp(o.height ?? 42, 4, 400),     // m,墙高
    depth: clamp(o.depth ?? 34, 4, 400),       // m,墙厚(X,前锋后拖尾)
    count: Math.round(clamp(o.count ?? 2600, 16, 60000)),
    advanceSpeed: clamp(o.advanceSpeed ?? 7, 0, 60), // m/s,前锋推进(+X)
    densityFalloff: clamp(o.densityFalloff ?? 2.1, .4, 8), // 高度衰减指数
    seed: o.seed ?? 1,
  };
}

// 解析密度/alpha 近似(纯函数):y01 高度比、d01 自前锋向后深度比。
// 底部最浓、顶部羽化;前锋面最锐、向后拖尾衰减。
export function dustAlphaAt(plan, y01, d01) {
  const vertical = Math.pow(clamp(1 - y01, 0, 1), plan.densityFalloff);
  const depth = Math.exp(-2.6 * clamp(d01, 0, 1));
  return clamp(vertical * (0.35 + 0.65 * depth), 0, 1);
}

export function createDustWall(plan) {
  const R = rng(plan.seed * 104729 + 7);
  const pos = new Float32Array(plan.count * 3);
  const seedOf = new Float32Array(plan.count);
  for (let i = 0; i < plan.count; i++) {
    // 高度分布按密度衰减反采样近似:y01=1-u^(1/(k+1)) 偏底部
    const y01 = 1 - Math.pow(R(), 1 / (plan.densityFalloff + 1));
    // 边缘密度渐隐(2026-12-18 竖直硬缝回修):均匀分布在墙体侧缘/
    // 前锋面密度阶跃到零,投影成硬直切线。z 用 asin 映射使侧缘
    // 密度→0;x 前锋留 4% 羽化带且近似均匀(旧 pow1.6 把粒子堆在
    // 前锋面,硬边最锐)。墙体身份靠 slab+底部密度,不靠硬前锋。
    pos[i * 3] = -(0.04 + 0.96 * Math.pow(R(), 1.05)) * plan.depth;
    pos[i * 3 + 1] = y01 * plan.height;
    pos[i * 3 + 2] = Math.asin(R() * 2 - 1) / (Math.PI / 2)
      * plan.width / 2 * .99;
    seedOf[i] = R() * Math.PI * 2;
  }
  return { plan, pos, seedOf, frontX: 0, time: 0, stepCount: 0 };
}

// 确定性步进:整体随前锋推进 + 逐粒子解析湍流(sin 场,无随机);
// 粒子相对前锋坐标不变分布(墙体自相似推进),湍流只做位移预览量
// 由 dustParticleOffset 给出,不累积漂移。
export function dustParticleOffset(state, i) {
  const t = state.time, s = state.seedOf[i];
  const y01 = clamp(state.pos[i * 3 + 1] / state.plan.height, 0, 1);
  const amp = 1.6 + 3.2 * y01; // 顶部翻卷幅更大
  return [
    Math.sin(t * .55 + s) * amp * .6,
    Math.sin(t * .42 + s * 1.7) * amp * .45,
    Math.cos(t * .48 + s * 2.3) * amp * .6,
  ];
}

export function stepDustWall(state, dt) {
  state.time += dt;
  state.frontX += state.plan.advanceSpeed * dt;
  state.stepCount++;
  return state;
}

export function dustWallAudit(state) {
  const { plan, pos } = state;
  let bottom = 0, top = 0, finite = true;
  for (let i = 0; i < plan.count; i++) {
    const y01 = pos[i * 3 + 1] / plan.height;
    if (y01 < .25) bottom++;
    if (y01 > .75) top++;
    if (!Number.isFinite(pos[i * 3] + pos[i * 3 + 1] + pos[i * 3 + 2]))
      finite = false;
  }
  return { count: plan.count, bottomFrac: bottom / plan.count,
    topFrac: top / plan.count, frontX: state.frontX, finite,
    alphaBottomFront: dustAlphaAt(plan, 0, 0),
    alphaTopBack: dustAlphaAt(plan, 1, 1) };
}

// 圆形软边粒子贴图(程序生成,零资产):无贴图的 PointsMaterial 是
// 硬方块,近景读马赛克(2026-12-17 实渲标定实证)。无 document 的
// 宿主(node 单测 fake THREE)返回 null 降级无贴图,不报错。
let dustSprite = undefined;
function makeDustSprite(THREE) {
  if (dustSprite !== undefined) return dustSprite;
  dustSprite = null;
  try {
    if (typeof document === 'undefined' || !THREE.CanvasTexture)
      return dustSprite;
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const ctx = cv.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,.85)');
    grad.addColorStop(.55, 'rgba(255,255,255,.38)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    dustSprite = new THREE.CanvasTexture(cv);
  } catch { dustSprite = null; }
  return dustSprite;
}

let slabAlphaTex = undefined;
function makeSlabAlpha(THREE) {
  if (slabAlphaTex !== undefined) return slabAlphaTex;
  slabAlphaTex = null;
  try {
    if (typeof document === 'undefined' || !THREE.CanvasTexture)
      return slabAlphaTex;
    const cv = document.createElement('canvas');
    cv.width = 128; cv.height = 128;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(128, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const v01 = y / 127;                  // flipY:canvas 底行=纹理 v=0=盒底(浓),顶行羽化
      const u01 = x / 127;
      const vert = Math.pow(v01, 1.6);      // 底浓顶羽化
      const edge = Math.min(1, Math.min(u01, 1 - u01) / .14);
      const a = Math.round(255 * vert * edge * edge);
      const k = (y * 128 + x) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = a;
      img.data[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    slabAlphaTex = new THREE.CanvasTexture(cv);
  } catch { slabAlphaTex = null; }
  return slabAlphaTex;
}

// 返回 {group,state,step(dt),audit()};group 含 Points + 3 slab。
// o.originX:前锋起始世界 x(step 写 originX+frontX;直接改
// group.position.x 会被 step 覆写——2026-12-17 实渲标定抓的真 bug,
// duneDust 组合件同病,已一并改走 originX)。
export function dustWall(THREE, o = {}, mats = {}) {
  const plan = dustWallPlan(o);
  const state = createDustWall(plan);
  const originX = o.originX ?? 0;
  const group = new THREE.Group();
  group.position.x = originX;
  const geo = new THREE.BufferGeometry();
  const renderPos = new Float32Array(state.pos);
  geo.setAttribute('position', new THREE.BufferAttribute(renderPos, 3));
  const sprite = makeDustSprite(THREE);
  const pmat = mats.dust ?? new THREE.PointsMaterial({
    color: o.color ?? 0xc9a06a, size: o.pointSize ?? 2.6,
    sizeAttenuation: true, transparent: true, opacity: .34,
    depthWrite: false,
    ...(sprite ? { map: sprite, alphaTest: .01 } : {}) });
  const points = new THREE.Points(geo, pmat);
  points.name = 'dust-wall-points';
  points.frustumCulled = false;
  group.add(points);
  // slab 体积近似:三层薄盒 alpha 递减,给墙体连续感(非真体积)。
  // alphaMap 程序渐变(底浓顶羽化+横向边缘渐隐):无渐变的 slab
  // 硬矩形轮廓读墙板(2026-12-17 实渲标定实证,spec 失败模式命中)。
  const slabAlpha = makeSlabAlpha(THREE);
  const slabs = [];
  for (let i = 0; i < 3; i++) {
    const smat = new THREE.MeshBasicMaterial({
      color: o.color ?? 0xc9a06a, transparent: true,
      opacity: .16 - i * .04, depthWrite: false, side: THREE.DoubleSide,
      ...(slabAlpha ? { alphaMap: slabAlpha } : {}) });
    const slabGeo = new THREE.BoxGeometry(plan.depth * .34,
      plan.height * (1 - i * .16), plan.width);
    // 侧/顶/底面 alpha 置零(2026-12-18 竖直硬缝回修):Box 六面同
    // alphaMap 时,射线穿层数在盒剪影边阶跃(前面+侧面→无),投影
    // 成竖直硬缝;alphaMap 羽化只在面内 u 方向,管不到面间阶跃。
    // BoxGeometry 面序 px,nx,py,ny,pz,nz 各 4 顶点:只留 px/nx
    // (前后大面,羽化在 z 向),其余面 uv 钉到 alpha=0 角(0,1)。
    if (slabAlpha && slabGeo.attributes && slabGeo.attributes.uv) {
      const uv = slabGeo.attributes.uv;
      for (let f = 2; f < 6; f++)
        for (let v = 0; v < 4; v++) uv.setXY(f * 4 + v, 0, 1);
      uv.needsUpdate = true;
    }
    const slab = new THREE.Mesh(slabGeo, smat);
    slab.position.set(-plan.depth * (.17 + i * .3),
      plan.height * (1 - i * .16) / 2, 0);
    slab.name = `dust-wall-slab-${i}`;
    slab.renderOrder = 8 + i;
    group.add(slab); slabs.push(slab);
  }
  points.renderOrder = 11;
  const api = {
    group, state, plan,
    step(dt) {
      stepDustWall(state, dt);
      for (let i = 0; i < plan.count; i++) {
        const off = dustParticleOffset(state, i);
        renderPos[i * 3] = state.pos[i * 3] + off[0];
        renderPos[i * 3 + 1] = Math.max(0, state.pos[i * 3 + 1] + off[1]);
        renderPos[i * 3 + 2] = state.pos[i * 3 + 2] + off[2];
      }
      geo.attributes.position.needsUpdate = true;
      group.position.x = originX + state.frontX;
      return api;
    },
    audit() { return dustWallAudit(state); },
  };
  api.step(0);
  return api;
}

// 沙丘+尘墙组合:尘墙前锋默认置于场地迎风侧外。
export function duneDust(THREE, o = {}, mats = {}) {
  const group = new THREE.Group();
  const duneMesh = dune(THREE, o.dune ?? o, mats);
  const wall = dustWall(THREE,
    { originX: -(duneMesh.userData.plan.size / 2) - 6, ...(o.dust ?? {}) },
    mats);
  group.add(duneMesh);
  group.add(wall.group);
  return { group, dune: duneMesh, dustWall: wall,
    step(dt) { wall.step(dt); return this; } };
}

// 命名规范别名(2026-12-17):新代码用 makeX,旧名保留兼容。
export { dune as makeDune, dustWall as makeDustWall, duneDust as makeDuneDust };
