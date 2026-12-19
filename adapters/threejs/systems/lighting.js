// lighting.js @bound — 主体布光 + 阴影标定。
// 病灶(评审三轮复现): 主体剪影化 = 只有环境光+远处主光, 主体正面无光;
// 阴影发糊/发飘 = shadow camera 覆盖过大 texel 粗 + normalBias 随手填。
// 本资产: 三点布光(key 带影 / fill 半球 / rim 轮廓) + 主体 accent spot
// (从相机侧打主体正面, 物理衰减 decay=2, intensity 按 candela 量级标定)
// + fitShadow 紧框标定(texel 尺寸可复算, normalBias=1.5 texel)
// + contactShadow 接触影贴片(治接地发飘, 与 post-system 顶点 AO 互补)。
// 诚实边界: 无真 CSM 级联(three addons 无 CSM, 双光源分层会重复计光);
// 紧框+接触影是本尺度(主体区 <120m)的实用替代, 远景靠雾/接触 AO。
// PCFSoft 下 shadow.radius 无效(three 实现), 柔边靠 texel 密度本身。
// THREE 由调用方注入, 纯函数核可 node 单测。
import { makeContactPatch, makeMergedContactPatches } from './contact-patch.js';

// 强度锚点(与 filament-system EV 标定同口径): 太阳直射 ~90000lx,
// 场景单位强度 3.4 ≈ 90000lx => 1 单位 ≈ 26500lx; 月光满月 ~0.25lx
// 影视化抬升到可读(非物理真实, 标注 artistic)。点/聚光 decay=2 时
// intensity 为 candela: 距离 d 处照度 = I/d^2(单位), 5m 处要 0.5 单位需 I=12.5。
export const LIGHT_PRESETS = {
  nightCamp: { key:{ color:0xaec6ff, intensity:2.3 },           // 月光 key(artistic 抬升)
               fill:{ sky:0x46589a, ground:0x54402c, intensity:.85 },
               rim:{ color:0x8fd8e0, intensity:1.7 },            // 冷轮廓, 勾主体边缘
               accent:{ color:0xffa050, intensity:55, angle:.62, penumbra:.95 } }, // 篝火侧暖 accent
  dawnSnow:  { key:{ color:0xffb877, intensity:3.4 },           // 晨阳 ≈90000lx
               fill:{ sky:0x9db9e2, ground:0xdfe8f4, intensity:.6 },
               rim:{ color:0xa8cfff, intensity:1.15 },
               accent:{ color:0xffc98a, intensity:260, angle:.5, penumbra:1 } },   // 站房正面补暖
  day:       { key:{ color:0xfff2e0, intensity:3.6 },
               fill:{ sky:0xbdd4f2, ground:0x8a7a66, intensity:.55 },
               rim:{ color:0xcfe4ff, intensity:.9 },
               accent:{ color:0xffffff, intensity:180, angle:.55, penumbra:1 } },
  dusk:      { key:{ color:0xff9a58, intensity:3.0 },
               fill:{ sky:0x7a86c2, ground:0x4c3c34, intensity:.6 },
               rim:{ color:0x9fb8ff, intensity:1.3 },
               accent:{ color:0xffb070, intensity:200, angle:.55, penumbra:1 } },
};
export const lightPreset = name => {
  const p = LIGHT_PRESETS[name];
  if (!p) throw new Error('unknown light preset: ' + name);
  return p;
};
// candela 标定: 目标照度(场景单位) * 距离^2
export const candelaFor = (illuminanceUnits, distance) => illuminanceUnits * distance * distance;

// 三点布光 + 主体 accent。sunDir 与 skybox 盘面同源(单一事实源);
// accentFrom/accentTarget 给主体正面补光(相机侧偏上), 无则不建。
export function makeLightingRig(THREE, scene, presetName, {
  sunDir = [-0.6, 0.45, -0.65], sunDistance = 70, target = [0, 0, 0],
  rimDir = null, accentFrom = null, accentTarget = null, shadow = null,
  accentIlluminance = null, accentIntensity = null,
} = {}) {
  const p = lightPreset(presetName);
  const key = new THREE.DirectionalLight(p.key.color, p.key.intensity);
  key.position.set(...sunDir).normalize().multiplyScalar(sunDistance).add(new THREE.Vector3(...target));
  key.target.position.set(...target);
  scene.add(key, key.target);
  const fill = new THREE.HemisphereLight(p.fill.sky, p.fill.ground, p.fill.intensity);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(p.rim.color, p.rim.intensity);
  const rd = rimDir || [-sunDir[0] * .8, Math.abs(sunDir[1]) + .25, -sunDir[2] * .8];
  rim.position.set(...rd).normalize().multiplyScalar(sunDistance).add(new THREE.Vector3(...target));
  rim.target.position.set(...target);
  scene.add(rim, rim.target);
  let accent = null, accentInfo = null;
  if (accentFrom && accentTarget) {
    // accent 强度三路(2026-12-17 修地板 no-op: 旧 max(预设, E*d^2)
    // 使显式调低 accentIlluminance 完全无效):
    // 1) accentIntensity 显式传值 = 直接覆盖 candela, 优先级最高。
    // 2) accentIlluminance 显式传值 = 精确 I=E*d^2, 不设预设地板,
    //    调低/调到 0 都如实生效(E 起始 0.4-0.8 单位 tuned)。
    // 3) 两者皆 null(默认) = 旧地板行为兼容: max(预设 candela,
    //    0.55*d^2), 远距按目标照度抬升, 否则 decay=2 下 15m+ 主体
    //    accent 近乎无光(AB5 b4 实测 55cd@17m=0.19u)。
    const accentDist = Math.hypot(accentFrom[0]-accentTarget[0],
      accentFrom[1]-accentTarget[1], accentFrom[2]-accentTarget[2]);
    for (const [name, v] of [['accentIntensity', accentIntensity],
        ['accentIlluminance', accentIlluminance]]) {
      if (v !== null && !(Number.isFinite(v) && v >= 0))
        throw new RangeError(name + ' must be finite >= 0 or null: ' + v);
    }
    let accentI, source;
    if (accentIntensity !== null) {
      accentI = accentIntensity; source = 'accentIntensity';
    } else if (accentIlluminance !== null) {
      accentI = candelaFor(accentIlluminance, accentDist);
      source = 'accentIlluminance';
    } else {
      accentI = Math.max(p.accent.intensity, candelaFor(0.55, accentDist));
      source = 'default-floor';
    }
    accentInfo = { intensity: accentI, dist: accentDist, source };
    accent = new THREE.SpotLight(p.accent.color, accentI, 0, p.accent.angle, p.accent.penumbra, 2);
    accent.position.set(...accentFrom);
    accent.target.position.set(...accentTarget);
    scene.add(accent, accent.target);
  }
  const rig = { key, fill, rim, accent, accentInfo };
  if (shadow) rig.shadowInfo = fitShadow(key, shadow);
  return rig;
}

// 阴影紧框标定: 以主体区中心+半径定 ortho 框, texel 尺寸可复算,
// normalBias 按 texel 标定(治 acne 与 peter-panning 的平衡点),
// bias 小负值。返回 {texelSize, mapSize, extent} 供审计声明。
export function fitShadow(light, { center = [0, 0, 0], radius = 30, mapSize = 2048, depth = null } = {}) {
  light.castShadow = true;
  const cam = light.shadow.camera;
  cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
  const dist = light.position.distanceTo(light.target.position);
  cam.near = Math.max(1, dist - (depth ?? radius * 1.6));
  cam.far = dist + (depth ?? radius * 1.6);
  cam.updateProjectionMatrix();
  light.shadow.mapSize.set(mapSize, mapSize);
  const texelSize = (radius * 2) / mapSize;
  light.shadow.normalBias = texelSize * 1.5;
  light.shadow.bias = -0.0002;
  return { texelSize, mapSize, extent: radius * 2, center };
}
export function enableShadows(THREE, renderer, { type = 'pcfsoft' } = {}) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = type === 'vsm' ? THREE.VSMShadowMap : THREE.PCFSoftShadowMap;
  return renderer.shadowMap.type;
}

// 接触影贴片: 径向渐变黑斑, 贴地治接地发飘(主体/帐篷/建筑基座)。
// 不是真阴影: 无方向性, 与方向阴影叠加时 opacity 克制(.32-.5)。
let _contactTex = null;
export function contactShadow(THREE, { radius = 2, opacity = .42, squash = .72 } = {}) {
  if (!_contactTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(.55, 'rgba(0,0,0,.45)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    _contactTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2 * squash),
    new THREE.MeshBasicMaterial({ map: _contactTex, transparent: true, opacity,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = 2; m.name = 'contact-shadow';
  return m;
}
export function addContactShadows(THREE, scene, spots) {
  return spots.map(s => {
    const m = contactShadow(THREE, s);
    m.position.set(s.x, (s.y ?? 0) + .03, s.z);
    if (s.rotY) m.rotation.z = s.rotY;
    scene.add(m); return m;
  });
}

// ---- 2026-12-16 升级: IBL 程序化环境 + EV 曝光 + 方向接触影(P1 已合并至 contact-patch,此处 deprecated 转发) + 预算审计 ----
// 病灶: 金属无环境贴图=纯黑(showcase20 R8 实测); 曝光随手填无锚点;
// 接触影无方向与 key 光向矛盾; fill≥key 洗白无审计。
LIGHT_PRESETS.pondDawn = {  // 池塘黎明: 暖晨阳 key + 青绿 fill + 粉樱 rim
  key: { color: 0xffd9a0, intensity: 3.1 },
  fill: { sky: 0x9fd8c8, ground: 0x2e5a44, intensity: 0.55 },
  rim: { color: 0xffb7cf, intensity: 1.25 },
  accent: { color: 0xffe6b8, intensity: 150, angle: 0.55, penumbra: 1 } };
LIGHT_PRESETS.underwater = { // 水下: 顶光青 key + 深蓝 fill + 粉 rim(生物轮廓)
  key: { color: 0xbfeaff, intensity: 2.6 },
  fill: { sky: 0x2a7ea6, ground: 0x0a2e3e, intensity: 0.8 },
  rim: { color: 0xff9ec6, intensity: 1.4 },
  accent: { color: 0xd8f4ff, intensity: 120, angle: 0.6, penumbra: 1 } };

// EV100 曝光: 每 +1 EV 曝光减半(定义), referenceEV 为场景标定锚
// (本包场景单位下 EV12≈toneMappingExposure 1.0, 与 filament EV 同口径声明)
export const exposureFromEV100 = (ev100, referenceEV = 12) =>
  Math.pow(2, referenceEV - ev100);
export function applyEVExposure(renderer, ev100, { referenceEV = 12 } = {}) {
  renderer.toneMappingExposure = exposureFromEV100(ev100, referenceEV);
  return renderer.toneMappingExposure;
}
export const EV_ANCHORS = { fullSun: 15, overcast: 12.5, dawnPond: 11.7,
  interior: 9, dusk: 7, underwaterReef: 11.8, nightStreet: 4 };

// 程序化 equirect 环境 → PMREM IBL: 天空梯度+太阳盘+地平暗带+地面反弹。
// 暗带是金属读数的关键(反射有明暗交界才有形, envmap-darkband 机制)。
// P1 主推:一般场景环境光走本件;helpers/envmap-darkband 降棚拍窗条专用档
// (固定窗条/太阳位不可调/无 PMREM),仅产品棚拍要窗条反射结构时用。
export const ENV_PRESETS = {
  dawn:  { zenith: '#4a7ea8', horizon: '#f2c98a', ground: '#2e4a3a', sun: '#fff0c8', sunI: 3.2 },
  day:   { zenith: '#3d74b8', horizon: '#cfe4ee', ground: '#5a6a52', sun: '#fff6e0', sunI: 3.6 },
  dusk:  { zenith: '#2c3a6e', horizon: '#e88a52', ground: '#33261e', sun: '#ffb070', sunI: 2.6 },
  reef:  { zenith: '#8fd8ec', horizon: '#1a6a94', ground: '#0a3049', sun: '#e8fbff', sunI: 2.4 },
  night: { zenith: '#0c1830', horizon: '#24365a', ground: '#0a0f16', sun: '#cfe0ff', sunI: 1.2 },
};
export function makeEnvIBL(THREE, renderer, presetName = 'day', {
  sunDir = [-0.62, 0.55, 0.28], intensity = 1, scene = null,
} = {}) {
  // 传 scene 即自动 apply; 不传须手动 .apply(scene)——漏 apply 时 IBL
  // 静默未接入(AB5 五题全漏, 画面发暗主因), 新代码优先传 scene。
  const p = ENV_PRESETS[presetName];
  if (!p) throw new Error('unknown env preset: ' + presetName);
  const W = 512, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, p.zenith); grad.addColorStop(0.46, p.horizon);
  grad.addColorStop(0.52, p.ground); grad.addColorStop(1, p.ground);
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  // 地平暗带(植被/建筑剪影带): 金属反射的明暗交界
  g.fillStyle = 'rgba(10,18,14,0.55)'; g.fillRect(0, H * 0.475, W, H * 0.045);
  // 太阳盘+辉光(equirect: u=方位角, v=极角)
  const sd = new THREE.Vector3(...sunDir).normalize();
  const u = (Math.atan2(sd.x, sd.z) / (Math.PI * 2) + 0.5) * W;
  const v = (Math.acos(Math.min(1, Math.max(-1, sd.y))) / Math.PI) * H;
  for (const [r, a] of [[70, 0.16], [34, 0.34], [13, 0.95]]) {
    const rg = g.createRadialGradient(u, v, 0, u, v, r);
    rg.addColorStop(0, p.sun); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.globalAlpha = Math.min(1, a * p.sunI / 2.4); g.fillStyle = rg;
    g.beginPath(); g.arc(u, v, r, 0, 7); g.fill();
    if (u < 80 || u > W - 80) { // wrap 接缝补绘
      const u2 = u < W / 2 ? u + W : u - W;
      const rg2 = g.createRadialGradient(u2, v, 0, u2, v, r);
      rg2.addColorStop(0, p.sun); rg2.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rg2; g.beginPath(); g.arc(u2, v, r, 0, 7); g.fill();
    }
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromEquirectangular(tex);
  tex.dispose(); pmrem.dispose();
  const env = { texture: envRT.texture, intensity, applied: false,
           apply(sc) { sc.environment = envRT.texture;
                          if ('environmentIntensity' in sc)
                            sc.environmentIntensity = intensity;
                          env.applied = true; return env; } };
  if (scene) env.apply(scene);
  return env;
}

// 方向性接触影 deprecated 兼容转发(P1 合并):主实现为
// systems/contact-patch.js makeContactPatch(bbox 投影扫掠+penumbra),
// 本函数旧径向拉长实现已删。新代码直接用 makeContactPatch/addContactPatches。
// 兼容面:签名/name/userData.shadowOffset 不变;radius 译为边长 2*radius
// 方形足迹、height 译为 bbox 顶高,贴片长度改走扫掠(足迹+投影+penumbra),
// 与旧近似拉长数值不同(更长且方向由扫掠几何定)。
export function contactShadowDirectional(THREE, {
  radius = 2, opacity = 0.42, sunDir = [-0.62, 0.55, 0.28], height = 1,
  color = 0x000000, angular = undefined, maxStretch = undefined, pad = undefined,
} = {}) {
  const m = makeContactPatch(THREE, {
    bbox: { min: [-radius, 0, -radius], max: [radius, height, radius] },
    toLight: sunDir, groundY: 0, opacity, color,
    ...(angular !== undefined ? { angular } : {}),
    ...(maxStretch !== undefined ? { maxStretch } : {}),
    ...(pad !== undefined ? { pad } : {}),
  });
  m.userData.shadowOffset = [m.userData.patch.center[0], m.userData.patch.center[2]];
  m.name = 'contact-shadow-dir';
  return m;
}
export function addDirectionalContactShadows(THREE, scene, spots, sunDir, { merged = true } = {}) {
  if (!merged) {
    return spots.map(s => {
      const m = contactShadowDirectional(THREE, { ...s, sunDir });
      const [ox, oz] = m.userData.shadowOffset;
      m.position.set(s.x + ox, (s.y ?? 0) + 0.03, s.z + oz);
      scene.add(m); return m;
    });
  }
  // 合并版(默认,1 draw):逐 spot 的 bbox 平移到 (s.x, s.y, s.z),
  // 与逐件版先建原点贴片再 position 平移逐项等价(height=maxY-groundY
  // 不变、center 平移同量、y=groundY+lift)。返回 [mergedMesh](空为
  // []);name 不变,userData.shadowOffsets 与 spots 同序,
  // shadowOffset 保留为首个(旧代码读单值时不崩)。
  const items = spots.map(s => {
    const radius = s.radius ?? 2, height = s.height ?? 1, gy = s.y ?? 0;
    return {
      bbox: { min: [s.x - radius, gy, s.z - radius],
              max: [s.x + radius, gy + height, s.z + radius] },
      toLight: sunDir, groundY: gy,
      opacity: s.opacity ?? 0.42, color: s.color ?? 0x000000, lift: 0.03,
      ...(s.angular !== undefined ? { angular: s.angular } : {}),
      ...(s.maxStretch !== undefined ? { maxStretch: s.maxStretch } : {}),
      ...(s.pad !== undefined ? { pad: s.pad } : {}),
    };
  });
  const m = makeMergedContactPatches(THREE, items, { name: 'contact-shadow-dir' });
  if (!m) return [];
  m.userData.shadowOffsets = m.userData.patches.map(
    (p, i) => [p.center[0] - spots[i].x, p.center[2] - spots[i].z]);
  m.userData.shadowOffset = m.userData.shadowOffsets[0];
  scene.add(m);
  return [m];
}

// 光照预算审计(纯函数): key 主导、fill 不洗白、rim 只勾边。
// 输入强度(场景单位), 返回占比与警告; 阈值 tuned 起始量级。
export function auditLightBudget({ key = 0, fill = 0, rim = 0, ibl = 0 } = {}) {
  const total = key + fill + rim + ibl || 1;
  const shares = { key: key / total, fill: fill / total,
                   rim: rim / total, ibl: ibl / total };
  const warnings = [];
  if (fill + ibl > key * 0.85) warnings.push('ambient-washout: fill+ibl>0.85*key 阴影侧同亮');
  if (rim > key * 0.75) warnings.push('rim-overpower: rim>0.75*key 轮廓抢主光');
  if (key <= 0) warnings.push('no-key: 无主光方向, 形体靠环境光读不出');
  return { shares, warnings, pass: warnings.length === 0 };
}
