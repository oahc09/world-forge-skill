// contact-patch.js @bound — 方向性接触影贴片主实现(2026-12-17 P1 合并)。
// 原双实现:systems/shadow-system makeContactPatch(bbox 投影扫掠+penumbra
// 扩散+头浓尾淡 alpha,纯函数核单测) 与 systems/lighting
// contactShadowDirectional(径向纹理拉长+0.55*height 近似偏移,无单测)。
// 合并后本文件为唯一主实现;shadow-system 转发导出(旧 import 路径不变),
// lighting 的 contactShadowDirectional/addDirectionalContactShadows 降为
// deprecated 兼容转发(签名/name/shadowOffset 不变,几何改走本件扫掠)。
// 抽独立文件而非互 import:lighting 需本件、shadow-system 需 lighting 的
// fitShadow,直连成环;本件为下层,两者单向依赖它。
// THREE 由调用方注入,纯函数核可 node 单测(tests/shadow.test.mjs)。
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// 默认光源角直径 = shadow-system LIGHT_ANGULAR.stylized(artistic 放大,
// 非物理真实太阳 .0093;与 PCSS 标定同口径,改值须两处同步)。
export const DEFAULT_CONTACT_ANGULAR = 0.05;
// penumbra 全宽: 遮挡物与接收面间距 gap, 光源角直径 theta
//   width = 2 * gap * tan(theta/2)   (相似三角形, gap=0 时宽=0 接触锐利)
// shadow-system 的 penumbraRadiusTexels/shadowCalibration 共用本式,
// 经 shadow-system 转发导出,旧 import 路径不变。
export const penumbraWidthWorld = (gapWorld, angular) =>
  2 * Math.max(0, gapWorld) * Math.tan(angular / 2);

// ---- 方向性接触影贴片(纯几何核) ----
// bbox: {min:[x,y,z], max:[x,y,z]} 世界坐标; toLight: 指向光源的单位向量
// (与 lighting rig sunDir 同源); groundY: 接收面高度。
// 投影扫掠: 顶面沿 -toLight.xz/toLight.y * height 平移, 贴片 = 足迹沿
// 影方向扫掠该平移量, 长/宽再加 penumbra 扩散。低角度光拉长封顶
// maxStretch(倍足迹长), 防贴片无限长糊满地面(截断声明在返回值 capped)。
export function contactPatchGeometry({
  bbox, toLight, groundY = 0, angular = DEFAULT_CONTACT_ANGULAR,
  maxStretch = 3, pad = 0.15,
} = {}) {
  const [minX, minY, minZ] = bbox.min, [maxX, maxY, maxZ] = bbox.max;
  const hx = (maxX - minX) / 2, hz = (maxZ - minZ) / 2;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const height = Math.max(0, maxY - groundY);
  const [lx, ly, lz] = toLight;
  const horiz = Math.hypot(lx, lz);
  // 影方向(地面投影, 背离光源); 光近垂直时退化为 +X, 贴片≈足迹本身
  const dir = horiz > 1e-4 ? [-lx / horiz, -lz / horiz] : [1, 0];
  const across = [-dir[1], dir[0]];
  const extentAlong = Math.abs(dir[0]) * hx + Math.abs(dir[1]) * hz;   // 半长
  const extentAcross = Math.abs(across[0]) * hx + Math.abs(across[1]) * hz; // 半宽
  // 顶面投影平移量(沿影方向): height * horiz/ly, ly<=0(光在地平下)封顶
  const rawShift = ly > 0.05 ? height * horiz / ly : Infinity;
  const maxShift = extentAlong * 2 * maxStretch;
  const shift = Math.min(rawShift, maxShift);
  const spread = penumbraWidthWorld(height, angular) / 2; // 单侧扩散
  const length = extentAlong * 2 + shift + spread * 2 + pad * 2;
  const width = extentAcross * 2 + spread * 2 + pad * 2;
  const center = [cx + dir[0] * shift / 2, groundY, cz + dir[1] * shift / 2];
  return {
    center, length, width, dir, shift, height, spread,
    capped: rawShift > maxShift,
    // mesh 约定: PlaneGeometry(length,width), rotation.x=-PI/2 后
    // rotation.z=angleZ 使本地 +X(贴图 u 增大, 头->尾)对齐影方向 dir
    angleZ: Math.atan2(-dir[1], dir[0]),
    stretch: length / Math.max(0.001, extentAlong * 2),
  };
}

// 贴片 alpha 纯函数: u 0=头部(基座) -> 1=尾部, v -1..1 横向。
// 头部平台全浓, u>0.25 起淡出到尾 0; 横向中心浓、边缘 0。单调不增。
export function contactPatchAlpha(u, v) {
  const along = Math.pow(1 - smoothstep(0.25, 1, clamp(u, 0, 1)), 1.2);
  const across = Math.pow(1 - smoothstep(0.45, 1, Math.abs(clamp(v, -1, 1))), 0.8);
  return along * across;
}

// color 色偏 -> 线性工作空间 rgb(纯函数,合并版烘顶点色用)。
// 逐件版 material.color 由 THREE ColorManagement 把 hex/字符串按
// sRGB 转 linear-srgb 工作空间;顶点色不经转换直入 shader,故合并版
// 须同式预转,否则同 color 两版亮度不一致(直烘 sRGB 值偏亮)。
// 输入口径: number=0xRRGGBB sRGB; string='#rgb'/'#rrggbb' sRGB;
// [r,g,b]=sRGB 0..1; {r,g,b}(THREE.Color)=已是工作空间,原样用。
const srgbToLinear = (c) => (c < 0.04045 ? c * 0.0773993808
  : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4)); // three r160 SRGBToLinear 同式
export function contactPatchColorLinear(color = 0x000000) {
  let rgb = null;
  if (typeof color === 'number' && Number.isFinite(color)) {
    const n = Math.round(color);
    rgb = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  } else if (typeof color === 'string') {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
    if (m) {
      const h = m[1].length === 3 ? m[1].split('').map(ch => ch + ch).join('') : m[1];
      rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
    }
  } else if (Array.isArray(color) && color.length >= 3
      && color.slice(0, 3).every(v => Number.isFinite(v))) {
    rgb = color.slice(0, 3).map(v => clamp(v, 0, 1));
  } else if (color && Number.isFinite(color.r)
      && Number.isFinite(color.g) && Number.isFinite(color.b)) {
    return [color.r, color.g, color.b]; // THREE.Color 已在工作空间
  }
  if (!rgb) throw new TypeError(
    `contactPatch color 不支持: ${String(color)}(用 0xRRGGBB/'#rrggbb'/[r,g,b] sRGB/THREE.Color)`);
  return rgb.map(srgbToLinear);
}

let _patchTex = null;
function patchTexture(THREE) {
  if (_patchTex) return _patchTex;
  const W = 256, H = 128;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = contactPatchAlpha(x / (W - 1), (y / (H - 1)) * 2 - 1);
    const i = (y * W + x) * 4;
    // rgb=255 白:色偏由 material.color/顶点色乘入(2026-12-19 修:
    // 旧版 rgb=0 把 color 乘掉,色偏恒不生效渲纯黑)。DataTexture
    // 而非 canvas:避 canvas 预乘 alpha 回读量化,且无 document 依赖。
    // alpha 横向对称,DataTexture flipY=false 与旧 CanvasTexture
    // flipY=true 采样结果一致;NoColorSpace 白=1 不受色彩空间影响。
    data[i] = data[i + 1] = data[i + 2] = 255;
    data[i + 3] = Math.round(a * 255);
  }
  _patchTex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  _patchTex.minFilter = THREE.LinearMipmapLinearFilter; // 与旧 CanvasTexture 默认同档
  _patchTex.magFilter = THREE.LinearFilter;
  _patchTex.generateMipmaps = true;
  _patchTex.needsUpdate = true;
  return _patchTex;
}

// 生成方向性接触影贴片 mesh。opacity 克制 .3-.55(与真影叠加防双黑);
// color 可带环境色偏(雪地影偏蓝紫而非纯黑: 传 0x1a2a4a 类)。
export function makeContactPatch(THREE, {
  bbox, toLight, groundY = 0, opacity = 0.42, color = 0x000000,
  angular = DEFAULT_CONTACT_ANGULAR, maxStretch = 3, pad = 0.15, lift = 0.03,
} = {}) {
  const geo = contactPatchGeometry({ bbox, toLight, groundY, angular, maxStretch, pad });
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(geo.length, geo.width),
    new THREE.MeshBasicMaterial({
      map: patchTexture(THREE), color, transparent: true, opacity,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    }));
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = geo.angleZ;
  m.position.set(geo.center[0], groundY + lift, geo.center[2]);
  m.renderOrder = 2;
  m.name = 'contact-patch';
  m.userData.patch = geo;
  return m;
}
// ---- 合并贴片(2026-12-19 Ground6 复测:逐件 mesh 每锚一 draw,
// F 组合 draw 166->241 中贴片占 68;合并后 N 贴片 = 1 draw) ----
// 机制:全部贴片 quad 烘进单 BufferGeometry(position/normal/uv/RGBA
// 顶点色),单 MeshBasicMaterial(vertexColors) 提交一次。三角数不变
// (每贴片仍 2 tri),省的是提交不是面数。选合并几何而非 InstancedMesh:
// 贴片长/宽/朝向/lift 逐件不同且 opacity 逐件不同,实例色无 alpha
// 通道;合并几何四者全烘得下。
// 视觉等价论证(与逐件版逐片元同式):
//  1) 几何:quad 角点 = PlaneGeometry(length,width) 角点经
//     Rx(-PI/2)*Rz(angleZ) + center/lift 的解析式(见下),uv/索引/
//     绕序与 PlaneGeometry 同;法线 (0,1,0)=原 (0,0,1) 旋转像。
//  2) 颜色:贴图 rgb 恒 255、alpha=contactPatchAlpha,故逐件版片元
//     rgb=material.color(linear)、alpha=opacity*texA;合并版顶点色
//     (colorLinear...,opacity) 且材质 color 默认白,片元同式。
//     (2026-12-19 修色偏:旧贴图 rgb=0 把 color 乘掉恒渲纯黑;
//     默认 color=0 时新旧逐片元同式,像素不变,只有显式传色偏的
//     场景变——量测/盲评见 validation/polish-20261219/color-fix/。)
//  3) 混合顺序:同色贴片重叠合成与顺序无关;异色贴片重叠时合成
//     依赖绘制顺序(合并版=items 序,逐件版=透明物距离排序),
//     重叠区可有小像素差(近等价边界);与同 renderOrder=2 的
//     其它透明物重叠时相对顺序亦可变。
//  4) 材质其余参数(depthWrite/polygonOffset/renderOrder/fog 默认)
//     与逐件版逐项相同;cast/receiveShadow 同为默认 false。
// 代价:视锥剔除粒度变粗(整桶包围球,跨场景≈恒提交 1 draw,仍远
// 小于 N);逐贴片显隐/移动不再可能(静态冻结,动态件用 merged:false)。
// 纯几何核不依赖 THREE/document,可 node 单测(tests/shadow.test.mjs)。
export function mergedContactPatchGeometry(items = []) {
  const positions = [], normals = [], uvs = [], colors = [], indices = [];
  const patches = [];
  // PlaneGeometry 角点序/uv/索引(three r160 PlaneGeometry 1x1 分段)
  const corners = [[-0.5, 0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, -0.5]];
  const cornerUv = [[0, 1], [1, 1], [0, 0], [1, 0]];
  items.forEach((it, k) => {
    const {
      bbox, toLight, groundY = 0, opacity = 0.42, color = 0x000000,
      angular = DEFAULT_CONTACT_ANGULAR, maxStretch = 3, pad = 0.15,
      lift = 0.03,
    } = it;
    const [cr, cg, cb] = contactPatchColorLinear(color);
    const geo = contactPatchGeometry({ bbox, toLight, groundY, angular, maxStretch, pad });
    patches.push(geo);
    // 本地 (x,y,0) -> Rz(angleZ) -> Rx(-PI/2):
    //   (x cosA - y sinA, 0, -(x sinA + y cosA)),
    // cosA=dir[0], sinA=-dir[1](angleZ=atan2(-dir[1],dir[0]),dir 单位)
    // => 世界偏移 (x*dir[0] + y*dir[1], 0, x*dir[1] - y*dir[0]);
    // x=+length/2(uv u=1 尾)落在 center+dir*length/2,影向一致。
    const [dx, dz] = geo.dir;
    for (let c = 0; c < 4; c++) {
      const lx = corners[c][0] * geo.length, ly = corners[c][1] * geo.width;
      positions.push(
        geo.center[0] + lx * dx + ly * dz,
        groundY + lift,
        geo.center[2] + lx * dz - ly * dx);
      normals.push(0, 1, 0);
      uvs.push(cornerUv[c][0], cornerUv[c][1]);
      colors.push(cr, cg, cb, opacity);
    }
    const b = k * 4;
    indices.push(b, b + 2, b + 1, b + 2, b + 3, b + 1);
  });
  return {
    positions, normals, uvs, colors, indices, patches,
    stats: {
      patches: items.length,
      draws: items.length ? 1 : 0,
      legacyDraws: items.length,
      tris: items.length * 2,
      vertices: items.length * 4,
    },
  };
}

// 合并版单 mesh;items 为空返回 null(不提交空 draw)。
export function makeMergedContactPatches(THREE, items, { name = 'contact-patches-merged' } = {}) {
  if (!items || !items.length) return null;
  const data = mergedContactPatchGeometry(items);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(data.colors, 4));
  g.setIndex(data.indices);
  if (g.computeBoundingSphere) g.computeBoundingSphere();
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
    map: patchTexture(THREE), vertexColors: true, transparent: true,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  }));
  m.renderOrder = 2;
  m.name = name;
  m.userData.mergedContactPatches = true;
  m.userData.patchCount = data.stats.patches;
  m.userData.patches = data.patches;
  m.userData.stats = data.stats;
  return m;
}

// 默认合并(1 draw);merged:false 回逐件版(逐贴片句柄/动态显隐)。
// 返回值恒为 mesh 数组:合并版 [mergedMesh](空 items 为 []),
// 逐件版与 items 一一对应。合并版逐贴片几何信息在
// mesh.userData.patches(与 items 同序)。
export function addContactPatches(THREE, scene, items, { merged = true } = {}) {
  if (merged) {
    const m = makeMergedContactPatches(THREE, items);
    if (!m) return [];
    scene.add(m);
    return [m];
  }
  return items.map(it => { const m = makeContactPatch(THREE, it); scene.add(m); return m; });
}
