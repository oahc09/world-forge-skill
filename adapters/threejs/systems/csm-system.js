// csm-system.js @approx — CSM 级联阴影 + texel snapping(大场景覆盖/分辨率分配)。
// 分工: CSM 管覆盖与 texel 世界尺寸分配, PCSS(shadow-system)管滤波半影。
// 与 PCSS 组合结论(2026-12-17 实查): 当前二选一,不叠加。原因三条:
//  1) three/addons CSM 的 setupMaterial 直接覆写 material.onBeforeCompile
//     (不串联), 顺序错了 PCSS 注入被吞;
//  2) PCSS uniform 只有一份标定(texelWorld/depthRange), 各级联 texel 差
//     数倍, getShadow 签名不带级联索引, 半影半径必然逐级错标定;
//  3) getShadow 签名随 three 版本漂移(r186 多 shadowIntensity 参数),
//     PCSS 的旧签名定义在新版调用点下不匹配。
// 故: 小场景单紧框用 PCSS; 大场景(半径>~60m 或 texel 审计超标)用 CSM +
// PCF(shadow.radius 按级 texel 标定)。逐级 PCSS 需改 CSMShader 传索引,
// 列为后续, 不在本件冒充已组合。
// 底座: three/addons CSM(级联选择/fade 混合/多方向光影图), 本件包装:
// practical 分割(λ 混合均匀/对数)、稳定包围球拟合(半径与相机朝向无关,
// 防旋转缩放游泳)、texel snapping(光空间中心量化, 防平移影边游泳)、
// 逐级 bias/normalBias 按 texel 标定、texel 审计与启用判定。
// 不变量: 分割单调覆盖 [near,far]; snapping 后影相机中心恒为 texel 整数
// 倍, 相机微移 <1 texel 时影相机不动; 近级 texel ≤ 远级 texel。
// 失败模式: fade 混合带内邻级影图覆盖不足会漏光(靠 extent pad 缓解,
// pad 不足时接缝处亮带); 动态大物体跨级联无特殊处理; alpha 镂空影
// 仍走深度图二值化。THREE 与 CSM 类由调用方注入, 纯核可 node 单测。
import { shadowCalibration } from './shadow-system.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = len(a) || 1; return mul(a, 1 / l); };

// ---- 级联分割(practical scheme) ----
// C_i = λ·C_log + (1-λ)·C_uniform, λ=1 纯对数(近密远疏最激进),
// λ=0 纯均匀。返回 cascades+1 个边界深度, 单调覆盖 [near, far]。
export function cascadeSplits({ near, far, cascades = 3, lambda = 0.8 } = {}) {
  if (!(near > 0) || !(far > near)) throw new Error('cascadeSplits: need 0 < near < far');
  if (!Number.isInteger(cascades) || cascades < 1 || cascades > 4)
    throw new Error('cascadeSplits: cascades must be int 1..4');
  const lam = clamp(lambda, 0, 1);
  const splits = [near];
  for (let i = 1; i < cascades; i++) {
    const t = i / cascades;
    const uni = near + (far - near) * t;
    const log = near * Math.pow(far / near, t);
    splits.push(lam * log + (1 - lam) * uni);
  }
  splits.push(far);
  return splits;
}

// ---- 视锥切片角点(世界坐标) ----
// forward/right/up 为相机正交基(单位向量); d0/d1 为沿 forward 的深度。
export function frustumSliceCorners({
  position = [0, 0, 0], forward = [0, 0, -1], right = [1, 0, 0], up = [0, 1, 0],
  fovYDeg = 55, aspect = 1, d0, d1,
} = {}) {
  const tanY = Math.tan(fovYDeg * Math.PI / 360);
  const corners = [];
  for (const d of [d0, d1]) {
    const hy = d * tanY, hx = hy * aspect;
    const c = add(position, mul(forward, d));
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, -1], [-1, 1]])
      corners.push(add(add(c, mul(right, sx * hx)), mul(up, sy * hy)));
  }
  return corners;
}

// ---- 光空间基 ----
// forward = 光传播方向(指向场景); right/up 与之正交。光近垂直时换参考轴,
// 防 cross 退化。基只依赖光向, 不依赖相机 -> snapping 网格世界锚定。
export function lightBasis(lightDirection) {
  const forward = norm(lightDirection);
  const ref = Math.abs(forward[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  const right = norm(cross(ref, mul(forward, -1)));
  const up = cross(mul(forward, -1), right);
  return { forward, right, up };
}

export const snapToTexel = (v, texel) => Math.round(v / texel) * texel;

// ---- 切片光空间拟合 ----
// 稳定拟合: 半径 = 切片角点最大两两距离/2。切片形状在相机空间固定,
// 两两距离与相机位置/朝向无关 -> extent 不随转头缩放(防缩放游泳)。
// extent = 2·radius + 2·padMeters(fade 混合带/ snapping 位移的覆盖余量)。
// 中心 = 光空间 AABB 中心, snapping 时 x/y 量化到 texel 整数倍。
export function sliceLightFit(corners, lightDirection, {
  mapSize = 2048, snapping = true, padMeters = 0.5,
} = {}) {
  const basis = lightBasis(lightDirection);
  let maxDist = 0;
  for (let i = 0; i < corners.length; i++)
    for (let j = i + 1; j < corners.length; j++)
      maxDist = Math.max(maxDist, len(sub(corners[i], corners[j])));
  const radius = maxDist / 2;
  const extent = 2 * radius + 2 * padMeters;
  const texelWorld = extent / mapSize;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of corners) {
    const q = [dot(p, basis.right), dot(p, basis.up), dot(p, mul(basis.forward, -1))];
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], q[k]); max[k] = Math.max(max[k], q[k]); }
  }
  const centerLight = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const snappedCenterLight = snapping
    ? [snapToTexel(centerLight[0], texelWorld), snapToTexel(centerLight[1], texelWorld), centerLight[2]]
    : [...centerLight];
  const toWorld = q => add(add(mul(basis.right, q[0]), mul(basis.up, q[1])),
    mul(mul(basis.forward, -1), q[2]));
  return {
    basis, radius, extent, texelWorld, mapSize,
    aabb: { min, max }, centerLight, snappedCenterLight,
    centerWorld: toWorld(snappedCenterLight),
    depthExtent: max[2] - min[2],
  };
}

// ---- texel 审计(相机在原点看 -Z 的参考姿态, texel 与姿态无关) ----
export function cascadeAudit({
  near = 0.5, far = 160, cascades = 3, lambda = 0.8, mapSize = 2048,
  fovYDeg = 55, aspect = 1, lightDirection = [-0.45, -1, -0.3], padMeters = 0.5,
} = {}) {
  const splits = cascadeSplits({ near, far, cascades, lambda });
  const rows = [];
  for (let i = 0; i < cascades; i++) {
    const corners = frustumSliceCorners({ fovYDeg, aspect, d0: splits[i], d1: splits[i + 1] });
    const fit = sliceLightFit(corners, lightDirection, { mapSize, padMeters });
    rows.push({
      cascade: i, d0: splits[i], d1: splits[i + 1],
      extent: fit.extent, texelWorld: fit.texelWorld,
    });
  }
  return { splits, rows };
}

// 单张影图覆盖全场时的 texel(对照组): extent=2·sceneRadius。
export const singleMapTexel = (sceneRadius, mapSize = 2048) => 2 * sceneRadius / mapSize;

// 启用判定写死: 场景半径 >60m 或单图 texel 超标(默认靶 2cm)才启用 CSM;
// 否则单紧框(+PCSS)不回归。返回 {enabled, reason, singleTexel}。
export function shouldEnableCSM({ sceneRadius, mapSize = 2048, texelTarget = 0.02 } = {}) {
  const singleTexel = singleMapTexel(sceneRadius, mapSize);
  if (sceneRadius > 60) return { enabled: true, reason: 'sceneRadius>60m', singleTexel };
  if (singleTexel > texelTarget) return { enabled: true, reason: 'singleTexel>target', singleTexel };
  return { enabled: false, reason: 'single tight box suffices', singleTexel };
}

// ---- Three 集成(包装 three/addons CSM) ----
// API: const csm = makeCSM(THREE, CSM, {scene, camera, lightDirection,
//   cascades:3, mapSize:2048, lambda:0.8, maxFar:160}); 每帧 csm.update();
//   材质逐个 csm.setupMaterial(mat)(须在 PCSS 等注入之前, 见文件头);
//   bypass: csm.setSnapping(false) / csm.setFade(false)。
// update() 先让 addon 更新级联选择 uniform, 再用本件稳定拟合+snapping
// 覆写每级光位置/影相机框( addon 自带拟合无 pad 且中心 floor 量化,
// 本件 round 量化+逐级 bias 标定, 审计口径与纯核一致)。
export function makeCSM(THREE, CSMClass, {
  scene, camera, lightDirection = [-0.45, -1, -0.3], lightIntensity = 3,
  lightColor = 0xffffff, cascades = 3, mapSize = 2048, lambda = 0.8,
  maxFar = 160, lightMargin = 80, fade = true, snapping = true,
  padMeters = 0.5, angular = undefined,
} = {}) {
  if (!scene || !camera) throw new Error('makeCSM: scene and camera required');
  const dir = norm(lightDirection);
  // addon 构造器内即调 updateFrustums, custom 回调来不及注入 -> 先 practical
  // 构造, 再切 custom + 回调重算(实测踩坑, r186)。
  const csm = new CSMClass({
    camera, parent: scene, cascades, maxFar, mode: 'practical',
    shadowMapSize: mapSize, shadowBias: 0,
    lightDirection: new THREE.Vector3(...dir),
    lightIntensity, lightNear: 1, lightFar: lightMargin * 2 + maxFar,
    lightMargin,
  });
  csm.mode = 'custom';
  csm.customSplitsCallback = (amount, near, far, target) => {
    const splits = cascadeSplits({ near, far, cascades: amount, lambda });
    for (let i = 1; i <= amount; i++) target.push(splits[i] / far);
  };
  csm.fade = fade;
  for (const light of csm.lights) light.color.set(lightColor);
  csm.updateFrustums();

  const state = { snapping, fade, lastAudit: null };
  const splits = () => cascadeSplits({
    near: camera.near, far: Math.min(camera.far, maxFar), cascades, lambda,
  });

  function update() {
    camera.updateMatrixWorld();
    csm.update(); // 级联 uniform/光位基线, 下面覆写光位与影框
    const sp = splits();
    const e = camera.matrixWorld.elements;
    const position = [e[12], e[13], e[14]];
    const right = norm([e[0], e[1], e[2]]);
    const up = norm([e[4], e[5], e[6]]);
    const forward = mul(norm([e[8], e[9], e[10]]), -1);
    const rows = [];
    for (let i = 0; i < cascades; i++) {
      const corners = frustumSliceCorners({
        position, forward, right, up,
        fovYDeg: camera.fov, aspect: camera.aspect, d0: sp[i], d1: sp[i + 1],
      });
      const fit = sliceLightFit(corners, dir, { mapSize, snapping: state.snapping, padMeters });
      const light = csm.lights[i];
      const cam = light.shadow.camera;
      cam.left = -fit.extent / 2; cam.right = fit.extent / 2;
      cam.top = fit.extent / 2; cam.bottom = -fit.extent / 2;
      cam.near = 1;
      cam.far = lightMargin + fit.depthExtent + fit.extent;
      cam.updateProjectionMatrix();
      // 逐级 bias/normalBias 按本级 texel 标定(复用 shadowCalibration 口径)
      const cal = shadowCalibration({
        extent: fit.extent, mapSize, depthRange: cam.far - cam.near,
        ...(angular !== undefined ? { angular } : {}),
      });
      light.shadow.normalBias = cal.normalBias;
      light.shadow.bias = cal.bias;
      light.shadow.radius = 2; // PCF 采样半径(texel), 非 PCSS 倍率语义
      const pos = sub(fit.centerWorld, mul(dir, lightMargin));
      light.position.set(...pos);
      light.target.position.set(...add(pos, dir));
      light.target.updateMatrixWorld();
      rows.push({
        cascade: i, d0: sp[i], d1: sp[i + 1], extent: fit.extent,
        texelWorld: fit.texelWorld, centerLight: fit.snappedCenterLight,
        normalBias: cal.normalBias, bias: cal.bias,
      });
    }
    state.lastAudit = { splits: sp, rows };
    return state.lastAudit;
  }

  return {
    csm, lights: csm.lights, update,
    setupMaterial: mat => csm.setupMaterial(mat),
    setupSceneMaterials: () => {
      const mats = new Set();
      scene.traverse(o => {
        if (!o.isMesh) return;
        for (const m of (Array.isArray(o.material) ? o.material : [o.material]))
          if (m && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) mats.add(m);
      });
      for (const m of mats) csm.setupMaterial(m);
      return mats.size;
    },
    setSnapping: v => { state.snapping = !!v; },
    setFade: v => { state.fade = !!v; csm.fade = !!v; csm.updateFrustums(); },
    audit: () => state.lastAudit ?? cascadeAudit({
      near: camera.near, far: Math.min(camera.far, maxFar), cascades, lambda,
      mapSize, fovYDeg: camera.fov, aspect: camera.aspect,
      lightDirection: dir, padMeters,
    }),
    dispose: () => { csm.remove(); csm.dispose?.(); },
  };
}
