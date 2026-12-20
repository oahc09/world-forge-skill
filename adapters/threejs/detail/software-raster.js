// detail/software-raster @approx CPU 三角光栅化纯函数核：z-buffer+透视校正插值+贴图采样+深度排序广告牌+线性雾，无 GPU 环境降级链最后一档与确定性参考图 oracle
// 规格 spec/astra-gallery-mechanisms.md §8；来源: 2026-12-19 Astra Worlds 画廊提炼（#65 Daichi 手写软光栅三角形+z-buffer、#50 Iran 地面四边形+深度排序广告牌两类图元、#25 Berlin 无 GPU 兜底复用同一相机与模拟只换 draw、#10 Polarpost 静态背景离屏烘焙只渲一次）。
// 约定：矩阵 16 元行主序 m[row*4+col] 作用列向量（同 engine-kernels）；OpenGL 式 NDC z∈[-1,1]（near→-1、far→+1）；
// 屏幕坐标 y 向下、像素中心 (i+0.5,j+0.5)；帧缓冲 {w,h,color:Float32Array(w*h*4) 线性 RGBA,depth:Float32Array(w*h) 存 NDC z（clear=1，近者更小，stats 以 depth<1 记覆盖）}。
// 正面判定：屏幕空间（y 向下图像约定）有符号面积为正=视觉顺时针=正面；视觉逆时针=背面剔除。移植 GL 系引擎默认 frontFace=CCW（NDC y 向上系）网格时需翻转 index 绕序。
// 近平面（声明行为）：clip 空间对 w=near 平面做 Sutherland–Hodgman 裁剪（标准透视阵下 w_clip=眼深）；三顶点全 w<=near 整只丢弃，跨越者裁出可见多边形再扇形剖分、每只子三角独立做朝向判定；属性沿裁剪边线性插值是正确的（clip 坐标与顶点属性在眼空间皆仿射量），逐像素再按 1/w 透视校正。
// 局限（坦白）：无 top-left 规则，共享边像素可能被相邻两三角形各画一次——不透明+深度写时两次数值一致无伪影，alpha 材质会重复混合；depth 存 NDC z 对眼深非线性，雾/淡出应以眼深或 1/w 为深度参数由调用方换算；左右上下视锥面不做几何裁剪（靠包围盒钳位视口兜底）。
// 纪律：教科书公式（透视校正=屏幕空间对 1/w 线性插值后除回）/零依赖、不碰浏览器文档对象与 ImageData，出入皆为普通对象与 TypedArray /未实渲验证。
// A线交叉验证(2026-12-19,探针 validation/upgrade-20261219/A/probe-raster.mjs,回归入 tests):
// 独立 oracle(眼空间射线-平面求交+3D重心)对 200 随机三角 327.68 万像素覆盖零分歧,
// 颜色/深度最大误差 3e-8(Float32 量级;关透视校正误差 0.405 对照);近裁剪边落屏幕内
// 覆盖 16384/16384 全对、最小涂抹眼深 0.102>=near;深度排序两画序逐位一致且重叠区
// 近者胜 1066/1066;双线性采样对解析 tent 核误差 2e-16。广告牌 fringe 修复:像素中心
// 须在方形内(旧版 half=10 涂 441 像素、41 个在方形外,修后恰 400)。仍未实渲/GPU 对照。
// 零依赖选择：自包含不 import engine-kernels——全文件只需一次 4x4 点乘，oracle 角色要求单文件可审计；投影/视图矩阵由调用方构造（可 import render-kernels 的 perspectiveMatrix）。

const clamp01 = x => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;
// viewport 与帧缓冲求交钳制:负 x/y 或越出右/下界的窗口旧版会让包围盒带出负/越界像素坐标,
// pi=py*W+px 把像素写进上一行行尾/下一行行首(回绕写坏)。钳后空窗口 w/h<=0,循环自然不执行。
function clampViewport(fb, viewport) {
  const vp = { x: 0, y: 0, w: fb.w, h: fb.h, ...viewport };
  const x0 = Math.max(0, Math.floor(vp.x)), y0 = Math.max(0, Math.floor(vp.y));
  const x1 = Math.min(fb.w, Math.ceil(vp.x + vp.w)), y1 = Math.min(fb.h, Math.ceil(vp.y + vp.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function xform4(m, p) {
  const [x, y, z] = p;
  return [
    m[0] * x + m[1] * y + m[2] * z + m[3],
    m[4] * x + m[5] * y + m[6] * z + m[7],
    m[8] * x + m[9] * y + m[10] * z + m[11],
    m[12] * x + m[13] * y + m[14] * z + m[15],
  ];
}

// ---------- 1. 帧缓冲 ----------
export function createFramebuffer(w, h) {
  if (!(Number.isInteger(w) && w > 0 && Number.isInteger(h) && h > 0))
    throw new Error(`createFramebuffer: 需正整数 w,h，得到 ${w},${h}`);
  const depth = new Float32Array(w * h);
  depth.fill(1);
  return { w, h, color: new Float32Array(w * h * 4), depth };
}

export function clear(fb, { color = [0, 0, 0], depth = 1 } = {}) {
  if (!color || ![color[0], color[1], color[2]].every(Number.isFinite)
    || (color[3] !== undefined && !Number.isFinite(color[3])) || !Number.isFinite(depth))
    throw new Error('clear: color/depth 须有限');
  const c = fb.color, n = fb.w * fb.h;
  for (let i = 0; i < n; i++) {
    c[i * 4] = color[0]; c[i * 4 + 1] = color[1]; c[i * 4 + 2] = color[2]; c[i * 4 + 3] = color[3] ?? 1;
  }
  fb.depth.fill(depth);
  return fb;
}

// 线性值逐通道钳位到 8bit；不做 gamma/sRGB——是否做色彩管理由调用方决定
export function toRGBA8(fb) {
  const out = new Uint8ClampedArray(fb.w * fb.h * 4), c = fb.color;
  for (let i = 0; i < out.length; i++) out[i] = clamp01(c[i]) * 255;
  return out;
}

// ---------- 2. 投影 ----------
// 世界点 -> {x,y,z}=NDC、w=clip w、invW=1/w（透视校正权重载体，∝眼深）；给 size={w,h} 时附屏幕坐标 sx,sy
export function projectPoint(mvp, p, size = null) {
  if (!mvp || mvp.length < 16 || ![...mvp].slice(0, 16).every(Number.isFinite)
    || !p || ![p[0], p[1], p[2]].every(Number.isFinite))
    throw new Error('projectPoint: mvp/p 须有限');
  const c = xform4(mvp, p);
  if (c[3] === 0) throw new Error('projectPoint: clip w=0（点位于过眼点的平面，透视除法无定义）');
  const invW = 1 / c[3];
  const x = c[0] * invW, y = c[1] * invW;
  const out = { x, y, z: c[2] * invW, w: c[3], invW };
  if (![out.x, out.y, out.z, out.invW].every(Number.isFinite))
    throw new Error('projectPoint: 投影溢出非有限');
  if (size) {
    out.sx = (x * 0.5 + 0.5) * size.w;
    out.sy = (0.5 - y * 0.5) * size.h;
  }
  return out;
}

// 视锥保守粗判（跳批提示，正确性不依赖它——光栅化按包围盒钳位视口兜底）：w>near 且 NDC 三轴均在 [-1,1]
export function insideFrustum(v, { near = 1e-3 } = {}) {
  return !!v && [v.x, v.y, v.z, v.w].every(Number.isFinite)
    && v.w > near && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && Math.abs(v.z) <= 1;
}

// ---------- 3. 三角形光栅化（半空间包围盒 + 重心坐标 + 透视校正） ----------
// mesh: {positions, indices?, colors?(每顶点RGB), uvs?}
// opts: {cullBack=true, depthTest=true, depthWrite=true, near=1e-3, viewport={x,y,w,h},
//        shader(attrs,screenXY)->[r,g,b]|null（null=丢弃片元）, perspCorrect=true}
// 默认着色：顶点色 colors；无 colors 用 uvs 当颜色 [u,v,0]；都无则白。attrs={color,uv,invW,z}。
// far 不设 opts：远裁剪由投影矩阵承担，片元 NDC z>1 直接丢弃。
// viewport 是帧缓冲内的像素窗口（分块渲染用）：只做包围盒钳位裁剪，不缩放不平移——
// NDC->像素 映射恒按 fb.w/fb.h，故子窗口渲染与整帧渲染在窗口内逐位一致。
export function rasterizeTriangles(fb, mesh, mvp, opts = {}) {
  const { cullBack = true, depthTest = true, depthWrite = true, near = 1e-3, shader, perspCorrect = true } = opts;
  if (!(near > 0) || !Number.isFinite(near)) throw new Error('rasterizeTriangles: near 须有限正数');
  if (!mesh || !mesh.positions) throw new Error('rasterizeTriangles: 缺 positions');
  if (!mvp || mvp.length < 16 || ![...mvp].slice(0, 16).every(Number.isFinite))
    throw new Error('rasterizeTriangles: mvp 须有限 16 元');
  if (opts.viewport && !['x', 'y', 'w', 'h'].every(k =>
    opts.viewport[k] === undefined || Number.isFinite(opts.viewport[k])))
    throw new Error('rasterizeTriangles: viewport 须有限');
  const vp = clampViewport(fb, opts.viewport);
  const pos = mesh.positions, colors = mesh.colors, uvs = mesh.uvs;
  const nVert = Math.floor(pos.length / 3);
  if (pos.length !== nVert * 3) throw new Error('rasterizeTriangles: positions 长度须为 3 的倍数');
  if (colors && colors.length < nVert * 3) throw new Error('rasterizeTriangles: colors 长度不足');
  if (uvs && uvs.length < nVert * 2) throw new Error('rasterizeTriangles: uvs 长度不足');
  // NaN 顶点/属性旧版经包围盒 NaN 静默不画(与背面剔除不可分),oracle 须响亮失败
  for (const arr of [pos, colors, uvs]) if (arr)
    for (let i = 0; i < arr.length; i++)
      if (!Number.isFinite(arr[i])) throw new Error('rasterizeTriangles: positions/colors/uvs 须有限');
  const idx = mesh.indices;
  const color = fb.color, depth = fb.depth, W = fb.w;
  for (let t = 0; t < (idx ? idx.length : nVert); t += 3) {
    let poly = [0, 1, 2].map(k => {
      const vi = idx ? idx[t + k] : t + k;
      if (!Number.isInteger(vi) || !(vi >= 0 && vi < nVert))
        throw new Error(`rasterizeTriangles: 顶点索引越界 ${vi}`);
      const c = xform4(mvp, [pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]]);
      // attr 5 槽 = [r,g,b,u,v]；缺省顶点色白、uv 0
      const u = uvs ? uvs[vi * 2] : 0, v = uvs ? uvs[vi * 2 + 1] : 0;
      return { cx: c[0], cy: c[1], cz: c[2], cw: c[3], attr: [colors ? colors[vi * 3] : 1, colors ? colors[vi * 3 + 1] : 1, colors ? colors[vi * 3 + 2] : 1, u, v] };
    });
    // 近平面：全在近侧之外整只丢弃；跨越则裁出可见多边形（裁后全部 cw>near，除法安全）
    if (poly[0].cw <= near && poly[1].cw <= near && poly[2].cw <= near) continue;
    if (poly[0].cw <= near || poly[1].cw <= near || poly[2].cw <= near) poly = clipNear(poly, near);
    if (poly.length < 3) continue;
    for (const v of poly) {
      v.invW = 1 / v.cw;
      v.x = v.cx * v.invW; v.y = v.cy * v.invW; v.z = v.cz * v.invW;
      v.sx = (v.x * 0.5 + 0.5) * W;
      v.sy = (0.5 - v.y * 0.5) * fb.h;
    }
    for (let i = 1; i + 1 < poly.length; i++) fillTri(poly[0], poly[i], poly[i + 1]);
  }
  return fb;

  function fillTri(a, b, c) {
    const area2 = (b.sx - a.sx) * (c.sy - a.sy) - (b.sy - a.sy) * (c.sx - a.sx);
    // 屏幕 y 向下：area2>0 = 视觉顺时针 = 正面；退化与背面跳过
    if (area2 === 0 || (cullBack && area2 <= 0)) return;
    const x0 = Math.max(vp.x, Math.floor(Math.min(a.sx, b.sx, c.sx))), x1 = Math.min(vp.x + vp.w - 1, Math.ceil(Math.max(a.sx, b.sx, c.sx)));
    const y0 = Math.max(vp.y, Math.floor(Math.min(a.sy, b.sy, c.sy))), y1 = Math.min(vp.y + vp.h - 1, Math.ceil(Math.max(a.sy, b.sy, c.sy)));
    const s = area2 > 0 ? 1 : -1;
    for (let py = y0; py <= y1; py++) {
      const fy = py + 0.5;
      for (let px = x0; px <= x1; px++) {
        const fx = px + 0.5;
        // 三条边函数同号归一 -> 重心坐标；全 >=0 才在三角形内（共享边像素可能被两侧各画一次，见文件头局限）
        const e0 = (c.sx - b.sx) * (fy - b.sy) - (c.sy - b.sy) * (fx - b.sx);
        const e1 = (a.sx - c.sx) * (fy - c.sy) - (a.sy - c.sy) * (fx - c.sx);
        const e2 = (b.sx - a.sx) * (fy - a.sy) - (b.sy - a.sy) * (fx - a.sx);
        if (e0 * s < 0 || e1 * s < 0 || e2 * s < 0) continue;
        const l0 = e0 / area2, l1 = e1 / area2, l2 = e2 / area2;
        // NDC z 屏幕线性（标准投影性质），近/远平面外都丢弃（旧版只丢 z>1，
        // z=-5 的片元照画且 depth=-5 压过一切；标准投影下近裁剪已保证 z>=-1，
        // 自定义 MVP/恒等阵时靠这里兜底）
        const z = l0 * a.z + l1 * b.z + l2 * c.z;
        if (z > 1 || z < -1) continue;
        const pi = py * W + px;
        if (depthTest && z >= depth[pi]) continue;
        const wSum = l0 * a.invW + l1 * b.invW + l2 * c.invW;
        const p = new Array(5);
        for (let k = 0; k < 5; k++) {
          p[k] = perspCorrect
            ? (l0 * a.attr[k] * a.invW + l1 * b.attr[k] * b.invW + l2 * c.attr[k] * c.invW) / wSum
            : l0 * a.attr[k] + l1 * b.attr[k] + l2 * c.attr[k];
        }
        const attrs = { color: [p[0], p[1], p[2]], uv: [p[3], p[4]], invW: wSum, z };
        const rgb = shader ? shader(attrs, [fx, fy])
          : colors ? attrs.color : (uvs ? [attrs.uv[0], attrs.uv[1], 0] : [1, 1, 1]);
        if (!rgb) continue;
        if (![rgb[0], rgb[1], rgb[2]].every(Number.isFinite)
          || (rgb[3] !== undefined && !Number.isFinite(rgb[3])))
          throw new Error('rasterizeTriangles: shader 须返回有限 [r,g,b]');
        const o = pi * 4;
        color[o] = rgb[0];
        color[o + 1] = rgb[1];
        color[o + 2] = rgb[2];
        color[o + 3] = rgb[3] ?? 1;
        if (depthWrite) depth[pi] = z;
      }
    }
  }
}

// Sutherland–Hodgman 对 w=near 单平面：保序输出可见多边形（3..4 顶点），属性随边线性（眼空间仿射量，线性正确）
function clipNear(poly, near) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ain = a.cw > near, bin = b.cw > near;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (near - a.cw) / (b.cw - a.cw);
      out.push({
        cx: lerp(a.cx, b.cx, t), cy: lerp(a.cy, b.cy, t), cz: lerp(a.cz, b.cz, t), cw: near,
        attr: [0, 1, 2, 3, 4].map(k => lerp(a.attr[k], b.attr[k], t)),
      });
    }
  }
  return out;
}

// ---------- 4. 贴图采样 + 贴图光栅化 ----------
// tex: {w,h,data:Uint8ClampedArray|Uint8Array(0..255)|Float32Array(0..1)}，RGB 每纹素 3 通道
// clamp 寻址；nearest 取 floor(u*w)；bilinear 按纹素中心对齐（u*w-0.5），纹素中心处精确等于纹素值
export function sampleTexture(tex, u, v, filter = 'nearest') {
  if (!tex || !Number.isInteger(tex.w) || tex.w < 1 || !Number.isInteger(tex.h) || tex.h < 1
    || !tex.data || tex.data.length < tex.w * tex.h * 3)
    throw new Error('sampleTexture: tex {w,h,data} 不完整');
  if (!Number.isFinite(u) || !Number.isFinite(v)) throw new Error('sampleTexture: u/v 须有限');
  if (filter !== 'nearest' && filter !== 'bilinear')
    throw new Error(`sampleTexture: 未知 filter '${filter}'`);
  const inv = tex.data.BYTES_PER_ELEMENT === 1 ? 255 : 1;
  const px = (x, y) => {
    const xi = Math.min(tex.w - 1, Math.max(0, x)), yi = Math.min(tex.h - 1, Math.max(0, y));
    const o = (yi * tex.w + xi) * 3;
    return [tex.data[o] / inv, tex.data[o + 1] / inv, tex.data[o + 2] / inv];
  };
  const uu = clamp01(u), vv = clamp01(v);
  if (filter !== 'bilinear') return px(Math.floor(uu * tex.w), Math.floor(vv * tex.h));
  const fx = uu * tex.w - 0.5, fy = vv * tex.h - 0.5;
  const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
  const c00 = px(x0, y0), c10 = px(x0 + 1, y0), c01 = px(x0, y0 + 1), c11 = px(x0 + 1, y0 + 1);
  return [0, 1, 2].map(k => lerp(lerp(c00[k], c10[k], ax), lerp(c01[k], c11[k], ax), ay));
}

// 贴图光栅化 = 三角光栅化 + 内置透视校正 UV 采样 shader（可被 opts.shader 覆盖做光照等）
export function rasterizeTextured(fb, mesh, tex, mvp, opts = {}) {
  const filter = opts.filter ?? 'nearest';
  return rasterizeTriangles(fb, mesh, mvp, {
    ...opts,
    shader: opts.shader ?? (attrs => sampleTexture(tex, attrs.uv[0], attrs.uv[1], filter)),
  });
}

// ---------- 5. 深度排序广告牌（画家算法） ----------
// items: [{pos:[x,y,z], size(世界单位边长), color?[r,g,b] | tex?, alpha=1}]；viewProj 须标准透视阵
// 视深取 clip w；sort='back-to-front'（远先画，tie-break 原序保确定性）|'none'；depthTest 默认关（排序已保证遮挡顺序，混合不需要深度）
// 屏幕半边长像素 = size*focalY*fb.h/(4*clipW)，focalY=viewProj[5]（行主序 [1][1]=1/tan(fovY/2)）；viewport 同三角形：只裁剪不缩放
export function drawBillboards(fb, items, viewProj, opts = {}) {
  const { depthTest = false, sort = 'back-to-front', viewport, filter = 'nearest' } = opts;
  if (!Array.isArray(items)) throw new Error('drawBillboards: items 须数组');
  if (!viewProj || viewProj.length < 16 || ![...viewProj].slice(0, 16).every(Number.isFinite))
    throw new Error('drawBillboards: viewProj 须有限 16 元');
  if (viewport && !['x', 'y', 'w', 'h'].every(k =>
    viewport[k] === undefined || Number.isFinite(viewport[k])))
    throw new Error('drawBillboards: viewport 须有限');
  const focal = viewProj[5];
  if (!(focal > 0)) throw new Error('drawBillboards: viewProj[5] 须为正焦距（标准透视阵 [1][1]）');
  const vp = clampViewport(fb, viewport);
  const list = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it || !(it.size > 0) || !Number.isFinite(it.size))
      throw new Error(`drawBillboards: 第 ${i} 项 size 须有限正数`);
    if (!it.pos || ![it.pos[0], it.pos[1], it.pos[2]].every(Number.isFinite))
      throw new Error(`drawBillboards: 第 ${i} 项 pos 须有限`);
    if (it.color && ![it.color[0], it.color[1], it.color[2]].every(Number.isFinite))
      throw new Error(`drawBillboards: 第 ${i} 项 color 须有限`);
    if (it.alpha !== undefined && !Number.isFinite(it.alpha))
      throw new Error(`drawBillboards: 第 ${i} 项 alpha 须有限`);
    const c = xform4(viewProj, it.pos);
    if (!(c[3] > 0)) continue;
    const z = c[2] / c[3];
    if (z < -1 || z > 1) continue; // 中心在近/远平面外整只丢弃（与三角形 z 裁剪同口径）
    list.push({ i, it, cw: c[3], x: c[0] / c[3], y: c[1] / c[3], z });
  }
  if (sort === 'back-to-front') list.sort((a, b) => (b.cw - a.cw) || (a.i - b.i));
  else if (sort !== 'none') throw new Error(`drawBillboards: 未知排序 '${sort}'`);
  const color = fb.color, W = fb.w;
  for (const b of list) {
    const half = b.it.size * focal * fb.h / (4 * b.cw);
    const cx = (b.x * 0.5 + 0.5) * W, cy = (0.5 - b.y * 0.5) * fb.h;
    const x0 = Math.max(vp.x, Math.floor(cx - half)), x1 = Math.min(vp.x + vp.w - 1, Math.ceil(cx + half));
    const y0 = Math.max(vp.y, Math.floor(cy - half)), y1 = Math.min(vp.y + vp.h - 1, Math.ceil(cy + half));
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      // 像素中心须在方形内(同三角形像素中心约定):旧版只按包围盒涂抹,
      // half=10 时涂 21x21=441 像素,41 个中心在方形外(A线解析对照实测)
      if (Math.abs(px + 0.5 - cx) > half || Math.abs(py + 0.5 - cy) > half) continue;
      const pi = py * W + px;
      if (depthTest && b.z >= fb.depth[pi]) continue;
      const rgb = b.it.tex
        ? sampleTexture(b.it.tex, (px + 0.5 - (cx - half)) / (2 * half), (py + 0.5 - (cy - half)) / (2 * half), filter)
        : (b.it.color ?? [1, 1, 1]);
      const a = clamp01(b.it.alpha ?? 1), o = pi * 4; // alpha>1 旧版外推混合出 [0,1] 外颜色
      color[o] += (rgb[0] - color[o]) * a;
      color[o + 1] += (rgb[1] - color[o + 1]) * a;
      color[o + 2] += (rgb[2] - color[o + 2]) * a;
      color[o + 3] = Math.max(color[o + 3], a);
    }
  }
  return fb;
}

// ---------- 6. 雾（线性 RGB 域混合） ----------
// linear: f=clamp((depth-start)/(end-start))；exp: f=1-exp(-density*depth)；out=mix(color,fogColor,f)
// depth 语义由调用方定（推荐眼深或 1/w；NDC z 非线性于眼深，直接用会近密远疏）
export function fogBlend(color, depth, { color: fog = [1, 1, 1], start = 0, end = 1, type = 'linear', density = 1 } = {}) {
  if (!color || !fog || ![color[0], color[1], color[2], fog[0], fog[1], fog[2], depth]
    .every(Number.isFinite)) throw new Error('fogBlend: color/depth 须有限');
  let f;
  if (type === 'exp') {
    if (!(density > 0) || !Number.isFinite(density)) throw new Error('fogBlend: exp 雾需 density 有限正数');
    f = 1 - Math.exp(-density * depth);
  } else if (type === 'linear') {
    if (![start, end].every(Number.isFinite) || !(end > start))
      throw new Error('fogBlend: 线性雾需 end>start 有限');
    f = (depth - start) / (end - start);
  } else throw new Error(`fogBlend: 未知 type '${type}'`);
  f = clamp01(f);
  return [lerp(color[0], fog[0], f), lerp(color[1], fog[1], f), lerp(color[2], fog[2], f)];
}

// ---------- 7. 覆盖统计 ----------
// coveredPixels = depth<1 的像素数（far 恰在 NDC z=1 的退化像素计入未覆盖，见文件头局限）；meanDepth 只对已覆盖像素平均
export function stats(fb) {
  let covered = 0, sum = 0;
  const d = fb.depth;
  for (let i = 0; i < d.length; i++) if (d[i] < 1) { covered++; sum += d[i]; }
  return { coveredPixels: covered, meanDepth: covered ? sum / covered : 0 };
}
