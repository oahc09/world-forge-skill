// mechanical-system.js @bound — 精密机械结构生成件(spec/mechanical-assets.md 落地)。
// 约束物化五层: 模数(m/z/α 先行, d/a/i 派生) / 约束(啮合相位锁定、
// 四连杆闭环解、轴承保持架运动学) / 连接(键/挡圈/螺钉/宝石轴承座) /
// 加工(各向异性拉丝 anisotropy + 日内瓦条纹/鱼鳞纹方向场贴图) /
// 服役(工作齿面抛光靠材质分工声明, 本件不做锈蚀)。
// 纯函数核(渐开线/重合度/行星 Willis/轴承频率/Grashof/传力角/
// 公差叠加/配合间隙)零依赖可 node 单测; THREE 由调用方注入。
// 诚实边界: 直齿渐开线为真齿廓(基圆以下径向线+齿根圆弧近似过渡曲线,
// 非滚切包络); 斜齿只给重合度纯函数不建螺旋几何; 轴承尺寸表为
// 62/63 系列常用规格量级(estimated, 落地查所选标准); 公差配合预设
// 只对 18–30mm 名义段成立; 非强度/寿命校核, 只管视觉与运动学可信。

const D2R = Math.PI / 180;

// ---------- 纯函数核: 齿轮 ----------
export const involute = a => Math.tan(a) - a;               // inv(α)
export const minTeethNoUndercut = (alphaDeg = 20) =>
  Math.round(2 / Math.sin(alphaDeg * D2R) ** 2);             // α=20 → 17.1≈17(惯例取整)

export function gearParams({ module: m, teeth: z, alphaDeg = 20,
  profileShift: x = 0, backlash = 0.06 } = {}) {
  // backlash 以 ×m 计(圆周侧隙总量), 从齿厚中扣除, 见 spec §2.3
  const alpha = alphaDeg * D2R, r = m * z / 2;
  const rb = r * Math.cos(alpha);
  const ra = r + m * (1 + x), rf = Math.max(r - m * (1.25 - x), m * 0.4);
  const toothThick = m * (Math.PI / 2 + 2 * x * Math.tan(alpha)) - backlash * m;
  return { m, z, alphaDeg, alpha, x, backlash, r, rb, ra, rf,
    pitchDia: 2 * r, baseDia: 2 * rb, tipDia: 2 * ra, rootDia: 2 * rf,
    circularPitch: Math.PI * m, toothThick,
    halfToothAnglePitch: toothThick / (2 * r),
    undercut: z < minTeethNoUndercut(alphaDeg) && x < (17 - z) / 17 };
}
// 半齿角随半径: η(ρ)=η_pitch+inv(α)−inv(α_ρ); 基圆以下取基圆值(径向齿廓)
export function halfToothAngleAt(g, rho) {
  const aRho = rho <= g.rb ? 0 : Math.acos(Math.min(1, g.rb / rho));
  return Math.max(g.halfToothAnglePitch + involute(g.alpha) - involute(aRho), 0.0005);
}
export const centerDistance = (g1, g2) => g1.r + g2.r;      // 派生, 非自由摆放
export const gearRatio = (g1, g2) => g2.z / g1.z;
// 端面重合度 εα = [z1(tanαa1−tanα′)+z2(tanαa2−tanα′)]/2π, 标准中心距 α′=α
export function contactRatio(g1, g2) {
  const ta = g => Math.tan(Math.acos(Math.min(1, g.rb / g.ra)));
  return (g1.z * (ta(g1) - Math.tan(g1.alpha)) +
          g2.z * (ta(g2) - Math.tan(g2.alpha))) / (2 * Math.PI);
}
// 斜齿轴向重合度 εβ = b·sinβ/(π·m_n), ≥1 接触连续(spec §2.5)
export const helicalOverlap = (faceWidth, betaDeg, mn) =>
  faceWidth * Math.sin(betaDeg * D2R) / (Math.PI * mn);
// 啮合相位: 轮1 齿心指向轮2(θ1=0 时齿心在 +x) ⇒ 轮2 齿隙心对准 −x;
// 外啮合反向 θ2 = π − π/z2 − (z1/z2)θ1。同一约束求解, 禁独立角速度。
export const meshAngle2 = (g1, g2, theta1) =>
  Math.PI - Math.PI / g2.z - (g1.z / g2.z) * theta1;
// 齿面滑动率量级: 节点处为零(纯滚动), 向齿顶/齿根增大 — 工作面抛光带依据
export function slidingVelocity(g1, g2, omega1, distFromPitch) {
  return Math.abs(omega1) * (1 + g1.z / g2.z) * Math.abs(distFromPitch);
}
// 行星轮系 Willis: (ωs−ωc)/(ωr−ωc) = −zr/zs; 齿圈固定时 i = 1+zr/zs
export const planetaryRatioRingFixed = (zSun, zRing) => 1 + zRing / zSun;
export const planetaryAssemblyOK = (zSun, zRing, nPlanets) =>
  (zSun + zRing) % nPlanets === 0;                           // 均布装配条件
export const planetTeeth = (zSun, zRing) => (zRing - zSun) / 2;

// ---------- 纯函数核: 轴承 ----------
// 62/63 系列常用规格 (bore→[outer,width] mm, estimated 量级, 查表标定)
const BEARING_TABLE = {
  62: { 10: [30, 9], 12: [32, 10], 15: [35, 11], 17: [40, 12], 20: [47, 14],
        25: [52, 15], 30: [62, 16], 35: [72, 17], 40: [80, 18] },
  63: { 10: [35, 11], 12: [37, 12], 15: [42, 13], 17: [47, 14], 20: [52, 15],
        25: [62, 17], 30: [72, 19], 35: [80, 21], 40: [90, 23] },
};
export function bearingDims(bore, series = 62) {
  const hit = BEARING_TABLE[series]?.[bore];
  const [outer, width] = hit ?? [bore * 2.2, bore * 0.62];   // 表外按比例 estimated
  const dm = (bore + outer) / 2, section = (outer - bore) / 2;
  const ballDia = section * 0.58;
  const ballCount = Math.max(6, Math.floor(Math.PI * dm / (ballDia * 1.62)));
  return { bore, outer, width, series, dm, ballDia, ballCount,
    fromTable: !!hit };
}
// 运动学(外圈固定): 保持架转速比 / 钢球自转比 / 故障特征频率阶次
export function bearingKinematics({ dm, ballDia, ballCount }, contactDeg = 0) {
  const g = ballDia / dm * Math.cos(contactDeg * D2R);
  return { cageRatio: 0.5 * (1 - g),                        // FTF
    ballSpinRatio: dm / (2 * ballDia) * (1 - g * g),        // BSF
    bpfo: ballCount / 2 * (1 - g),                           // 外圈通过频率阶次
    bpfi: ballCount / 2 * (1 + g) };                         // 内圈通过频率阶次
}
// 径向游隙组别量级(μm, 20mm 孔径档 estimated): C2<CN<C3<C4, 预紧为负
export const CLEARANCE_GROUPS = { C2: [1, 11], CN: [5, 20], C3: [15, 33],
  C4: [28, 46], preload: [-8, 0] };

// ---------- 纯函数核: 连杆 ----------
// 四连杆: 机架 d(地), 曲柄 a, 连杆 b, 摇杆 c。Grashof s+l≤p+q 有整转副。
export function grashof(a, b, c, d) {
  const L = [a, b, c, d].sort((x, y) => x - y);
  const ok = L[0] + L[3] <= L[1] + L[2];
  const type = !ok ? 'double-rocker'
    : a === L[0] ? 'crank-rocker' : d === L[0] ? 'double-crank' : 'rocker-crank';
  return { grashof: ok, type, margin: (L[1] + L[2]) - (L[0] + L[3]) };
}
// 闭环解: 曲柄端 A, 摇杆支点 D=(d,0), B = 圆(A,b)∩圆(D,c) 取上支
export function fourBarSolve(a, b, c, d, theta) {
  const A = [a * Math.cos(theta), a * Math.sin(theta)], D = [d, 0];
  const dx = D[0] - A[0], dy = D[1] - A[1], dist = Math.hypot(dx, dy);
  if (dist > b + c || dist < Math.abs(b - c)) return null;  // 装配不成立=干涉/卡死
  const t = (b * b - c * c + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, b * b - t * t));
  const ux = dx / dist, uy = dy / dist;
  const B = [A[0] + t * ux - h * uy, A[1] + t * uy + h * ux];
  // 传力角 μ: 连杆与摇杆夹角, 越接近 90° 传力越好, μmin≥40° 为常用判据
  const mu = Math.acos(Math.min(1, Math.max(-1,
    ((A[0] - B[0]) * (D[0] - B[0]) + (A[1] - B[1]) * (D[1] - B[1])) / (b * c))));
  return { A, B, D, rockerAngle: Math.atan2(B[1], B[0] - d),
    couplerAngle: Math.atan2(B[1] - A[1], B[0] - A[0]),
    transmissionDeg: mu / D2R };
}
export function transmissionRange(a, b, c, d, steps = 360) {
  let mn = 180, mx = 0, rockMin = 1e9, rockMax = -1e9;
  for (let i = 0; i < steps; i++) {
    const s = fourBarSolve(a, b, c, d, i / steps * 2 * Math.PI);
    if (!s) return null;
    mn = Math.min(mn, s.transmissionDeg); mx = Math.max(mx, s.transmissionDeg);
    rockMin = Math.min(rockMin, s.rockerAngle); rockMax = Math.max(rockMax, s.rockerAngle);
  }
  return { muMin: mn, muMax: mx, rockerSwingDeg: (rockMax - rockMin) / D2R };
}
// 曲柄滑块(偏距 e): x = r·cosθ + √(l²−(r·sinθ−e)²); λ=r/l 越小运动越接近正弦
export function sliderCrank(r, l, theta, e = 0) {
  const s = r * Math.sin(theta) - e;
  if (Math.abs(s) >= l) return null;
  const x = r * Math.cos(theta) + Math.sqrt(l * l - s * s);
  const dxdTheta = -r * Math.sin(theta) -
    r * Math.cos(theta) * s / Math.sqrt(l * l - s * s);
  return { x, dxdTheta, lambda: r / l, rodAngle: Math.asin(s / l) };
}

// ---------- 纯函数核: 公差与配合 ----------
// 标准公差单位 i(μm)=0.45·∛D+0.001·D (D mm); IT = k·i
const IT_K = { 5: 7, 6: 10, 7: 16, 8: 25, 9: 40, 10: 64, 11: 100, 12: 160 };
export function itTolerance(nominalMM, grade) {
  const i = 0.45 * Math.cbrt(nominalMM) + 0.001 * nominalMM;
  return (IT_K[grade] ?? 16) * i;                            // μm
}
// 配合预设偏差(μm, 名义 18–30mm 段, 基孔制): [下偏差, 上偏差]
export const FIT_PRESETS = {
  'H7/g6': { hole: [0, 21], shaft: [-20, -7] },             // 间隙: 转动/滑动
  'H7/h6': { hole: [0, 21], shaft: [-13, 0] },              // 间隙(定位): 可拆定位
  'H7/k6': { hole: [0, 21], shaft: [2, 15] },               // 过渡: 齿轮毂定位
  'H7/p6': { hole: [0, 21], shaft: [22, 35] },              // 过盈: 压装
  'H7/s6': { hole: [0, 21], shaft: [35, 48] },              // 过盈(重): 轴承内圈类
};
export function fitClearance(fit) {
  const f = typeof fit === 'string' ? FIT_PRESETS[fit] : fit;
  const min = f.hole[0] - f.shaft[1], max = f.hole[1] - f.shaft[0];
  return { min, max, kind: min >= 0 ? 'clearance' : max <= 0 ? 'interference' : 'transition' };
}
// 尺寸链叠加: 极值法(保证互换) vs 概率法 RSS(统计, 须声明过程能力)
export function toleranceStack(tols) {
  const worst = tols.reduce((s, t) => s + Math.abs(t), 0);
  const rss = Math.sqrt(tols.reduce((s, t) => s + t * t, 0));
  return { worst, rss, ratio: worst / rss };
}
// 视觉缝隙映射: 真实间隙 μm 远低于像素, 场景缝宽按档位放大声明(spec §6)
export const visualGap = (clearanceUm, scaleUmPerUnit) =>
  Math.max(clearanceUm, 0) / scaleUmPerUnit;

// ---------- 纯函数核: 各向异性 ----------
export function anisotropyParams({ process = 'brushed' } = {}) {
  // αb/αt 比值与 three anisotropy(0..1)/roughness 的起始映射(tuned)
  const table = { polished: [0.25, 0.08], brushed: [0.85, 0.34],
    ground: [0.7, 0.42], turned: [0.6, 0.38], geneva: [0.9, 0.3],
    perlage: [0.55, 0.36], blasted: [0.0, 0.62], cast: [0.0, 0.8] };
  const [anisotropy, roughness] = table[process] ?? table.brushed;
  return { anisotropy, roughness, alphaRatio: 1 + anisotropy * 6 };
}

// ---------- 材质(方向场贴图同源派生) ----------
function canvasTex(THREE, size, draw) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  draw(cv.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4;
  return tex;
}
// 日内瓦条纹: 平行带 + 带内细丝纹(方向场=沿带长向), 进 roughnessMap
export function genevaStripesTexture(THREE, bands = 7) {
  return canvasTex(THREE, 512, (ctx, S) => {
    const bw = S / bands;
    for (let i = 0; i < bands; i++) {
      const g = ctx.createLinearGradient(i * bw, 0, (i + 1) * bw, 0);
      g.addColorStop(0, '#b5b5b5'); g.addColorStop(0.5, '#e8e8e8');
      g.addColorStop(1, '#a6a6a6');
      ctx.fillStyle = g; ctx.fillRect(i * bw, 0, bw + 1, S);
      ctx.globalAlpha = 0.16;
      for (let y = 0; y < S; y += 2) {                       // 沿带长向丝纹
        ctx.fillStyle = (y / 2 + i) % 2 ? '#fff' : '#555';
        ctx.fillRect(i * bw, y, bw, 1);
      }
      ctx.globalAlpha = 1;
    }
  });
}
// 鱼鳞纹 perlage: 交叠圆研磨(方向场=每圆同心), 主夹板签名
export function perlageTexture(THREE, cols = 22) {
  return canvasTex(THREE, 512, (ctx, S) => {
    ctx.fillStyle = '#c4c4c4'; ctx.fillRect(0, 0, S, S);
    const r = S / cols * 0.72, step = S / cols;
    for (let row = 0; row <= cols; row++) for (let col = 0; col <= cols; col++) {
      const cx = col * step + (row % 2) * step / 2, cy = row * step * 0.82;
      const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
      g.addColorStop(0, '#f2f2f2'); g.addColorStop(0.75, '#cfcfcf');
      g.addColorStop(1, '#9a9a9a');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(90,90,90,.5)'; ctx.stroke();
    }
  });
}
export function makeMechMaterials(THREE) {
  const phys = (p, process) => new THREE.MeshPhysicalMaterial({
    metalness: 1, envMapIntensity: 1.45, ...anisotropyParams({ process }), ...p });
  return {
    brass: phys({ color: 0xcfa856, roughness: 0.37 }, 'turned'),
    gold: phys({ color: 0xd8b25c, roughness: 0.22 }, 'polished'),
    steel: phys({ color: 0xe9eef3, roughness: 0.22 }, 'polished'),
    steelBrushed: phys({ color: 0xb4bec9, roughness: 0.46 }, 'brushed'),
    steelDark: phys({ color: 0x4a5058, roughness: 0.45 }, 'ground'),
    blued: phys({ color: 0x1c3fae, roughness: 0.18, metalness: 0.9,
      clearcoat: 0.6, clearcoatRoughness: 0.2 }, 'polished'),
    ruby: new THREE.MeshPhysicalMaterial({ color: 0xb00030, metalness: 0,
      roughness: 0.08, clearcoat: 1, emissive: 0x40000e,
      envMapIntensity: 1.6 }),
    plate: phys({ color: 0xb4bcc5, roughness: 0.52 }, 'perlage'),
    bridge: phys({ color: 0xaeb8c2, roughness: 0.5 }, 'geneva'),
  };
}

// ---------- 几何生成件 ----------
const cylZ = (THREE, r, h, seg = 40) => {
  const g = new THREE.CylinderGeometry(r, r, h, seg); g.rotateX(Math.PI / 2); return g;
};
const mesh = (THREE, geo, mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true; return m;
};

// 渐开线齿廓轮廓点(齿心 0 在 +x), 供 Shape 与单测/干涉采样共用
export function gearOutline(g, flankSteps = 7) {
  const pts = [], pitch = 2 * Math.PI / g.z;
  const P = (rho, ang) => [rho * Math.cos(ang), rho * Math.sin(ang)];
  for (let k = 0; k < g.z; k++) {
    const c = k * pitch, etaRoot = halfToothAngleAt(g, g.rf);
    const etaTip = halfToothAngleAt(g, g.ra);
    // 齿根圆弧(上一齿右根 → 本齿左根)
    const a0 = c - pitch / 2 + etaRoot, a1 = c - etaRoot;
    for (let i = 0; i <= 3; i++) pts.push(P(g.rf, a0 + (a1 - a0) * i / 3));
    for (let i = 0; i <= flankSteps; i++) {                  // 左齿面 根→顶
      const rho = g.rf + (g.ra - g.rf) * i / flankSteps;
      pts.push(P(rho, c - halfToothAngleAt(g, rho)));
    }
    for (let i = 1; i < 3; i++)                              // 齿顶圆弧
      pts.push(P(g.ra, c - etaTip + 2 * etaTip * i / 3));
    for (let i = flankSteps; i >= 0; i--) {                  // 右齿面 顶→根
      const rho = g.rf + (g.ra - g.rf) * i / flankSteps;
      pts.push(P(rho, c + halfToothAngleAt(g, rho)));
    }
  }
  return pts;
}

export function makeGear(THREE, { module: m = 0.14, teeth: z = 36, alphaDeg = 20,
  profileShift = 0, backlash = 0.07, thickness = 0.22, bore = 0.16,
  hubR = 0, hubH = 0, spokes = 0, spokeHoleR = 0, material, hubMaterial,
  shaftR = 0, shaftLen = 0, keyway = false } = {}) {
  const g = gearParams({ module: m, teeth: z, alphaDeg, profileShift, backlash });
  const shape = new THREE.Shape();
  gearOutline(g).forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y));
  shape.closePath();
  if (bore > 0) {
    const hole = new THREE.Path(); hole.absarc(0, 0, bore, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  if (spokes > 0 && spokeHoleR > 0) {                        // 减重孔均布(轮体语言)
    const ringR = (Math.max(bore, hubR) + g.rf) / 2;
    for (let i = 0; i < spokes; i++) {
      const a = i / spokes * Math.PI * 2 + Math.PI / spokes;
      const hole = new THREE.Path();
      hole.absarc(ringR * Math.cos(a), ringR * Math.sin(a), spokeHoleR,
        0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness,
    bevelEnabled: true, bevelThickness: Math.min(0.012, thickness * 0.08),
    bevelSize: Math.min(0.01, m * 0.09), bevelSegments: 1, curveSegments: 6 });
  geo.translate(0, 0, -thickness / 2);
  const group = new THREE.Group(); group.name = `gear-z${z}`;
  group.add(mesh(THREE, geo, material));
  if (hubR > 0) group.add(mesh(THREE, cylZ(THREE, hubR, hubH || thickness * 1.7),
    hubMaterial || material));
  if (shaftR > 0) {
    group.add(mesh(THREE, cylZ(THREE, shaftR, shaftLen || thickness * 3.2),
      hubMaterial || material));
    if (keyway) {                                            // 平键(连接层签名)
      const key = mesh(THREE, new THREE.BoxGeometry(shaftR * 0.9, shaftR * 0.55,
        thickness * 1.15), hubMaterial || material, 0, shaftR * 0.92, 0);
      group.add(key);
    }
  }
  // 节圆刻线(审计辅助, 默认关: userData 暴露参数供验收采样)
  group.userData.gear = g;
  return { group, params: g };
}

// 啮合副: 中心距派生 + 相位锁定 update(θ1), 禁各自独立驱动
export function makeGearPair(THREE, { gear1, gear2, materials } = {}) {
  const g1 = makeGear(THREE, { ...gear1, material: materials.brass,
    hubMaterial: materials.steel });
  const g2 = makeGear(THREE, { ...gear2, material: materials.steelBrushed,
    hubMaterial: materials.steel });
  const a = centerDistance(g1.params, g2.params);
  g2.group.position.x = a;
  const group = new THREE.Group(); group.add(g1.group, g2.group);
  const audit = { centerDistance: a, ratio: gearRatio(g1.params, g2.params),
    contactRatio: contactRatio(g1.params, g2.params),
    undercut: [g1.params.undercut, g2.params.undercut] };
  return { group, audit, gear1: g1, gear2: g2,
    update(theta1) {
      g1.group.rotation.z = theta1;
      g2.group.rotation.z = meshAngle2(g1.params, g2.params, theta1);
    } };
}

// 滚动轴承: 内/外圈车削沟道(lathe)+钢球+保持架, 运动学 update(内圈角)
export function makeBearing(THREE, { bore = 20, series = 62, scale = 0.055,
  materials, seal = 'open' } = {}) {
  const d = bearingDims(bore, series), kin = bearingKinematics(d);
  const S = v => v * scale;
  const group = new THREE.Group(); group.name = `bearing-${series}${bore}`;
  const race = (rIn, rOut, grooveR, grooveDepth, mat) => {
    const w = S(d.width) / 2, pts = [];
    const prof = [[rIn, -w], [rOut, -w], [rOut, w], [rIn, w]];
    // 沟道: 在朝向钢球一侧挖弧(用多段折线逼近, lathe 绕 Y 后转 Z)
    prof.forEach(([r, y]) => pts.push(new THREE.Vector2(S(r), y)));
    const geo = new THREE.LatheGeometry(pts, 72); geo.rotateX(Math.PI / 2);
    return mesh(THREE, geo, mat);
  };
  const ballR = S(d.ballDia) / 2, pitchR = S(d.dm) / 2;
  const outer = race(d.dm / 2 + d.ballDia * 0.28, d.outer / 2, 0, 0, materials.steel);
  const inner = race(d.bore / 2, d.dm / 2 - d.ballDia * 0.28, 0, 0, materials.steel);
  group.add(outer, inner);
  const cage = new THREE.Group();
  const ballGeo = new THREE.SphereGeometry(ballR, 24, 18);
  for (let i = 0; i < d.ballCount; i++) {
    const a = i / d.ballCount * Math.PI * 2;
    cage.add(mesh(THREE, ballGeo, materials.steel,
      pitchR * Math.cos(a), pitchR * Math.sin(a), 0));
    const a2 = a + Math.PI / d.ballCount;                    // 保持架兜孔柱
    const pillar = mesh(THREE, new THREE.BoxGeometry(ballR * 0.55,
      ballR * 1.5, S(d.width) * 0.72), materials.brass,
      pitchR * Math.cos(a2), pitchR * Math.sin(a2), 0);
    pillar.rotation.z = a2; cage.add(pillar);
  }
  for (const zs of [-1, 1]) {                                // 保持架侧环
    const ring = mesh(THREE, new THREE.TorusGeometry(pitchR, ballR * 0.16, 10, 72),
      materials.brass, 0, 0, zs * S(d.width) * 0.36);
    cage.add(ring);
  }
  group.add(cage);
  if (seal !== 'open') {                                     // 密封圈/防尘盖签名
    const sealMesh = mesh(THREE, new THREE.RingGeometry(S(d.bore) / 2 + 0.02,
      S(d.outer) / 2 - 0.02, 72), materials.steelDark, 0, 0, S(d.width) / 2 + 0.005);
    group.add(sealMesh);
  }
  return { group, dims: d, kinematics: kin,
    update(innerAngle) {
      inner.rotation.z = innerAngle;
      cage.rotation.z = innerAngle * kin.cageRatio;          // 保持架半速量级
    } };
}

// 连杆件: 原点在关节 A 沿 +x, 两端圆头+销孔视觉(销+卡簧)
function makeBar(THREE, len, w, t, mat, pinMat) {
  const g = new THREE.Group();
  const body = mesh(THREE, new THREE.BoxGeometry(len, w, t), mat, len / 2, 0, 0);
  g.add(body);
  for (const x of [0, len]) {
    g.add(mesh(THREE, cylZ(THREE, w * 0.72, t), mat, x, 0, 0));
    g.add(mesh(THREE, cylZ(THREE, w * 0.30, t * 1.9), pinMat, x, 0, 0));
    const clip = mesh(THREE, new THREE.TorusGeometry(w * 0.34, w * 0.07, 8, 24),
      pinMat, x, 0, t * 0.98);
    g.add(clip);
  }
  return g;
}
const placeBar = (bar, A, B) => {
  bar.position.set(A[0], A[1], bar.position.z);
  bar.rotation.z = Math.atan2(B[1] - A[1], B[0] - A[0]);
};

export function makeFourBar(THREE, { a = 0.85, b = 2.5, c = 1.9, d = 2.7,
  materials, barW = 0.17, barT = 0.09 } = {}) {
  const group = new THREE.Group(); group.name = 'four-bar';
  const crank = makeBar(THREE, a, barW, barT, materials.brass, materials.steel);
  const coupler = makeBar(THREE, b, barW * 0.85, barT, materials.steelBrushed, materials.steel);
  const rocker = makeBar(THREE, c, barW, barT, materials.steel, materials.steel);
  coupler.position.z = barT * 1.15;                          // 轴向错层防干涉(声明间隙)
  group.add(crank, coupler, rocker);
  for (const x of [0, d]) {                                  // 机架支座+轴承座
    const post = mesh(THREE, cylZ(THREE, barW * 0.95, barT * 2.6),
      materials.steelDark, x, 0, -barT * 1.2);
    group.add(post);
  }
  const audit = { ...grashof(a, b, c, d), ...transmissionRange(a, b, c, d) };
  return { group, audit,
    update(theta) {
      const s = fourBarSolve(a, b, c, d, theta);
      if (!s) return null;
      placeBar(crank, [0, 0], s.A); placeBar(coupler, s.A, s.B);
      placeBar(rocker, s.D, s.B);
      return s;
    } };
}

export function makeSliderCrank(THREE, { r = 0.7, l = 2.4, e = 0,
  materials, barW = 0.16, barT = 0.09 } = {}) {
  const group = new THREE.Group(); group.name = 'slider-crank';
  const crank = makeBar(THREE, r, barW, barT, materials.brass, materials.steel);
  const rod = makeBar(THREE, l, barW * 0.85, barT, materials.steelBrushed, materials.steel);
  rod.position.z = barT * 1.15;
  const slider = mesh(THREE, new THREE.BoxGeometry(0.62, 0.44, 0.3),
    materials.steel, 0, e, 0);
  const guide = mesh(THREE, new THREE.BoxGeometry(1.7, 0.1, 0.36),
    materials.steelDark, r + l - 0.4, e - 0.3, -0.05);
  const guide2 = guide.clone(); guide2.position.y = e + 0.3;
  group.add(crank, rod, slider, guide, guide2);
  return { group,
    update(theta) {
      const s = sliderCrank(r, l, theta, e); if (!s) return null;
      const A = [r * Math.cos(theta), r * Math.sin(theta)];
      placeBar(crank, [0, 0], A); placeBar(rod, A, [s.x, e]);
      slider.position.x = s.x;
      return s;
    } };
}

// 蓝钢螺钉: 圆头+一字槽+抛光倒角(连接层+加工层签名)
export function makeScrew(THREE, { r = 0.09, materials, blued = true } = {}) {
  const g = new THREE.Group();
  const head = mesh(THREE, cylZ(THREE, r, r * 0.55, 32),
    blued ? materials.blued : materials.steel);
  const dome = mesh(THREE, new THREE.SphereGeometry(r, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    blued ? materials.blued : materials.steel, 0, 0, r * 0.27);
  dome.rotation.x = Math.PI / 2; dome.scale.z = 0.45;
  const slot = mesh(THREE, new THREE.BoxGeometry(r * 1.7, r * 0.34, r * 0.3),
    materials.steelDark, 0, 0, r * 0.62);
  g.add(head, dome, slot);
  return g;
}
// 宝石轴承: 金套筒(chaton)+红宝石+油穴凹坑
export function makeJewel(THREE, { r = 0.11, materials } = {}) {
  const g = new THREE.Group();
  g.add(mesh(THREE, new THREE.TorusGeometry(r, r * 0.42, 12, 36), materials.gold));
  g.add(mesh(THREE, cylZ(THREE, r * 0.92, r * 0.5, 36), materials.ruby));
  g.add(mesh(THREE, cylZ(THREE, r * 0.34, r * 0.56, 24), materials.steelDark));
  return g;
}

// 擒纵轮: 尖齿(club 近似)+轮辐, 与渐开线齿轮齿形语言严格区分
export function makeEscapeWheel(THREE, { r = 0.42, teeth = 15, thickness = 0.05,
  materials } = {}) {
  const shape = new THREE.Shape(), pitch = 2 * Math.PI / teeth;
  for (let k = 0; k < teeth; k++) {
    const c = k * pitch;
    const pts = [[r * 0.72, c], [r, c + pitch * 0.10], [r * 0.97, c + pitch * 0.2],
      [r * 0.70, c + pitch * 0.55]];
    pts.forEach(([rho, a], i) => {
      const x = rho * Math.cos(a), y = rho * Math.sin(a);
      (k === 0 && i === 0) ? shape.moveTo(x, y) : shape.lineTo(x, y);
    });
  }
  shape.closePath();
  const hole = new THREE.Path(); hole.absarc(0, 0, r * 0.16, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);
  const g = new THREE.Group();
  g.add(mesh(THREE, geo, materials.gold));
  g.add(mesh(THREE, cylZ(THREE, r * 0.2, thickness * 2.4), materials.steel));
  return g;
}

// 陀飞轮: 框架(60s/圈)+摆轮游丝(振荡)+擒纵轮绕固定轮公转+宝石/蓝钢螺钉
export function makeTourbillon(THREE, { R = 2.6, materials } = {}) {
  const group = new THREE.Group(); group.name = 'tourbillon';
  const mats = materials;
  // 主夹板: 鱼鳞纹方向场 + 章节圈 + 蓝钢螺钉阵列
  const plateMat = mats.plate.clone();
  const perl = perlageTexture(THREE); if (perl) plateMat.roughnessMap = perl;
  const plate = mesh(THREE, cylZ(THREE, R * 1.32, 0.16, 96), plateMat, 0, 0, -0.34);
  const chapter = mesh(THREE, new THREE.TorusGeometry(R * 1.24, 0.045, 12, 128),
    mats.gold, 0, 0, -0.24);
  group.add(plate, chapter);
  for (let i = 0; i < 60; i++) {                             // 分钟刻度(计数不变量)
    const a = i / 60 * Math.PI * 2, big = i % 5 === 0;
    const tick = mesh(THREE, new THREE.BoxGeometry(big ? 0.05 : 0.022,
      big ? 0.2 : 0.11, 0.03), big ? mats.gold : mats.steel,
      R * 1.24 * Math.cos(a), R * 1.24 * Math.sin(a), -0.22);
    tick.rotation.z = a - Math.PI / 2; group.add(tick);
  }
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + 0.26;
    const s = makeScrew(THREE, { r: 0.1, materials: mats });
    s.position.set(R * 1.13 * Math.cos(a), R * 1.13 * Math.sin(a), -0.22);
    s.rotation.z = a * 2.7; group.add(s);
  }
  // 固定秒轮(框架公转时擒纵小齿轮绕其滚动 — 陀飞轮原理签名)
  const fixed = makeGear(THREE, { module: 0.055, teeth: 36, thickness: 0.07,
    bore: 0.09, material: mats.brass, hubMaterial: mats.steel });
  fixed.group.position.z = -0.1; group.add(fixed.group);

  const cage = new THREE.Group(); group.add(cage);
  const cageRing = mesh(THREE, new THREE.TorusGeometry(R * 0.86, 0.07, 14, 128),
    mats.steel, 0, 0, 0.28);
  const cageBase = mesh(THREE, new THREE.RingGeometry(R * 0.77, R * 0.88, 96),
    mats.steelBrushed, 0, 0, -0.02);
  cageBase.material = mats.steelBrushed;
  cage.add(cageRing, cageBase);
  for (let i = 0; i < 3; i++) {                              // 框架底辐条(镂空见固定轮)
    const holder = new THREE.Group(); holder.rotation.z = i / 3 * Math.PI * 2 + 0.5;
    holder.add(mesh(THREE, new THREE.BoxGeometry(R * 0.72, 0.2, 0.06),
      mats.steelBrushed, R * 0.36, 0, -0.02));
    cage.add(holder);
  }
  for (let i = 0; i < 3; i++) {                              // 框架立柱
    const a = i / 3 * Math.PI * 2;
    cage.add(mesh(THREE, cylZ(THREE, 0.075, 0.62), mats.steel,
      R * 0.86 * Math.cos(a), R * 0.86 * Math.sin(a), 0.12));
    const s = makeScrew(THREE, { r: 0.085, materials: mats });
    s.position.set(R * 0.86 * Math.cos(a), R * 0.86 * Math.sin(a), 0.46);
    cage.add(s);
  }
  // 上桥: 日内瓦条纹 + 抛光倒角边, 三臂
  const bridgeMat = mats.bridge.clone();
  const geneva = genevaStripesTexture(THREE);
  if (geneva) bridgeMat.roughnessMap = geneva;
  for (let i = 0; i < 3; i++) {
    const arm = mesh(THREE, new THREE.BoxGeometry(R * 0.88, 0.27, 0.09),
      bridgeMat, R * 0.44, 0, 0.42);
    const holder = new THREE.Group(); holder.rotation.z = i / 3 * Math.PI * 2;
    holder.add(arm); cage.add(holder);
  }
  cage.add(mesh(THREE, cylZ(THREE, 0.34, 0.11, 48), bridgeMat, 0, 0, 0.42));

  // 摆轮: 金轮缘+调速螺钉阵列+横臂; 游丝: 阿基米德螺旋蓝钢
  const balance = new THREE.Group(); balance.position.z = 0.16; cage.add(balance);
  const rimR = R * 0.57;
  balance.add(mesh(THREE, new THREE.TorusGeometry(rimR, 0.085, 16, 96), mats.gold));
  const armB = mesh(THREE, new THREE.BoxGeometry(rimR * 2, 0.11, 0.06), mats.steel);
  balance.add(armB);
  for (let i = 0; i < 16; i++) {                             // 摆轮螺钉(惯量调节)
    const a = i / 16 * Math.PI * 2;
    const sc = mesh(THREE, cylZ(THREE, 0.055, 0.16, 16), mats.gold,
      (rimR + 0.1) * Math.cos(a), (rimR + 0.1) * Math.sin(a), 0);
    sc.rotation.z = a; balance.add(sc);
  }
  balance.add(mesh(THREE, cylZ(THREE, 0.07, 0.5), mats.steel));
  const spiralPts = [];
  for (let i = 0; i <= 260; i++) {
    const t = i / 260, a = t * Math.PI * 2 * 6.5, rho = 0.1 + t * rimR * 0.62;
    spiralPts.push(new THREE.Vector3(rho * Math.cos(a), rho * Math.sin(a), 0.14));
  }
  const hairspring = mesh(THREE, new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(spiralPts), 320, 0.016, 6), mats.blued);
  balance.add(hairspring);

  // 擒纵机构: 擒纵轮偏置于框架内 + 擒纵叉摆动 + 宝石
  const escape = makeEscapeWheel(THREE, { r: R * 0.19, teeth: 15, materials: mats });
  escape.position.set(R * 0.47, -R * 0.34, 0.02); cage.add(escape);
  const pallet = new THREE.Group(); pallet.position.set(R * 0.2, -R * 0.16, 0.08);
  const fork = mesh(THREE, new THREE.BoxGeometry(R * 0.42, 0.09, 0.05),
    mats.steel, R * 0.12, -R * 0.08, 0);
  fork.rotation.z = -0.5; pallet.add(fork);
  for (const s of [-1, 1]) {
    const stone = mesh(THREE, new THREE.BoxGeometry(0.16, 0.07, 0.07), mats.ruby,
      R * 0.3, -R * 0.2 + s * 0.17, 0);
    stone.rotation.z = s * 0.6; pallet.add(stone);
  }
  cage.add(pallet);
  const jewelTop = makeJewel(THREE, { r: 0.14, materials: mats });
  jewelTop.position.z = 0.5; cage.add(jewelTop);
  const jewelEsc = makeJewel(THREE, { r: 0.09, materials: mats });
  jewelEsc.position.copy(escape.position); jewelEsc.position.z = 0.16; cage.add(jewelEsc);

  return { group, cage, balance,
    // t 秒: 框架 60s/圈; 摆轮 4Hz 真频视觉降频声明(visualFreq), 振幅~250°
    update(t, { visualFreq = 1.6, cagePeriod = 60 } = {}) {
      cage.rotation.z = -t / cagePeriod * Math.PI * 2;
      const phase = Math.sin(t * visualFreq * Math.PI * 2);
      balance.rotation.z = phase * 2.2;
      hairspring.scale.setScalar(1 + phase * 0.045);         // 游丝呼吸
      escape.rotation.z = Math.floor(t * visualFreq * 2) / 15 * Math.PI * 2
        + (t * visualFreq * 2 % 1) * 0.06;                   // 擒纵步进+回冲量级
      pallet.rotation.z = Math.sign(phase || 1) * 0.09;
    } };
}
