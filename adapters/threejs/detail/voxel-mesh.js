// detail/voxel-mesh @bound PARTIAL
// 体素世界纯核: occupancy 集合、暴露面计数、贪心合并矩形
// (同类型共面相邻面并成大 quad)、逐顶点 AO 等级、chunk
// 预算审计。零依赖, 引擎无关 (输出 quad 账, 宿主建几何)。
// 2026-12-22 吸收 Opus 5.6 六仓索引的机制思想后原创实现
// (flowith-ai 名单 CC0, 作品归作者; 体素题材多例仅视频层
// 证据): 只读未运行外部代码。规格 spec/opus56-6repos-mechanisms.md。
// 参数卫生: 域外/非有限抛错明错, 不静默钳制。

const int3 = (c, n) => {
  if (!c || typeof c !== 'object') throw new TypeError(`voxel-mesh: ${n} must be object`);
  for (const k of ['x', 'y', 'z'])
    if (!Number.isInteger(c[k])) throw new RangeError(`voxel-mesh: ${n}.${k} must be integer, got ${c[k]}`);
  return c;
};
const key = (x, y, z) => `${x},${y},${z}`;

// cells: [{x,y,z,type?}] -> Map key->type。重复格抛错不静默覆盖。
export function voxelSet(cells) {
  if (!Array.isArray(cells)) throw new TypeError('voxel-mesh: cells must be array');
  const map = new Map();
  cells.forEach((c, i) => {
    int3(c, `cells${i}`);
    const k = key(c.x, c.y, c.z);
    if (map.has(k)) throw new RangeError(`voxel-mesh: duplicate cell ${k}`);
    map.set(k, c.type ?? 'solid');
  });
  return map;
}

const DIRS = [
  { axis: 'x', dir: 1, d: [1, 0, 0] }, { axis: 'x', dir: -1, d: [-1, 0, 0] },
  { axis: 'y', dir: 1, d: [0, 1, 0] }, { axis: 'y', dir: -1, d: [0, -1, 0] },
  { axis: 'z', dir: 1, d: [0, 0, 1] }, { axis: 'z', dir: -1, d: [0, 0, -1] },
];

// 暴露面: 邻格为空 (或异类型且 countTypeBoundary) 的面。
// 同类型相邻面互消, 是体素网格化的第一笔账。
export function exposedFaces(cells) {
  const map = voxelSet(cells);
  const faces = [];
  for (const c of cells) {
    const type = c.type ?? 'solid';
    for (const { axis, dir, d } of DIRS) {
      const nk = key(c.x + d[0], c.y + d[1], c.z + d[2]);
      if (!map.has(nk)) faces.push({ x: c.x, y: c.y, z: c.z, axis, dir, type });
    }
  }
  return faces;
}

// 贪心合并: 按 (axis,dir,plane,type) 分组, 平面内 2D 贪心
// 长方形合并。quad: {axis,dir,plane,u,v,w,h,type}, u/v 为
// 平面内另两轴坐标。合并只并同类型, 类型边界不跨。
export function greedyQuads(cells) {
  const faces = exposedFaces(cells);
  const groups = new Map();
  const axes = ['x', 'y', 'z'];
  for (const f of faces) {
    const plane = f[f.axis] + (f.dir > 0 ? 1 : 0);
    const [ua, va] = axes.filter(a => a !== f.axis);
    const gk = `${f.axis}|${f.dir}|${plane}|${f.type}`;
    if (!groups.has(gk)) groups.set(gk, { axis: f.axis, dir: f.dir, plane, type: f.type, cells: new Map() });
    groups.get(gk).cells.set(`${f[ua]},${f[va]}`, { u: f[ua], v: f[va] });
  }
  const quads = [];
  for (const g of groups.values()) {
    const open = new Map(g.cells);
    const sorted = [...open.values()].sort((a, b) => a.v - b.v || a.u - b.u);
    for (const start of sorted) {
      if (!open.has(`${start.u},${start.v}`)) continue;
      let w = 0;
      while (open.has(`${start.u + w},${start.v}`)) w++;
      let h = 1, grow = true;
      while (grow) {
        for (let du = 0; du < w; du++)
          if (!open.has(`${start.u + du},${start.v + h}`)) { grow = false; break; }
        if (grow) h++;
      }
      for (let dv = 0; dv < h; dv++)
        for (let du = 0; du < w; du++) open.delete(`${start.u + du},${start.v + dv}`);
      quads.push({ axis: g.axis, dir: g.dir, plane: g.plane, u: start.u, v: start.v, w, h, type: g.type });
    }
  }
  return { quads, faceCount: faces.length, quadCount: quads.length,
    mergeRatio: faces.length ? quads.length / faces.length : 1 };
}

// 逐顶点 AO 等级 (经典三邻格): 两侧皆占=0 全暗; 否则
// 3-(side1+side2+corner)。返回 0..3, 宿主映射亮度。
export function vertexAO(side1, side2, corner) {
  for (const [v, n] of [[side1, 'side1'], [side2, 'side2'], [corner, 'corner']])
    if (typeof v !== 'boolean') throw new TypeError(`voxel-mesh: ${n} must be boolean`);
  if (side1 && side2) return 0;
  return 3 - (side1 + side2 + corner);
}

// chunk 预算审计: quad 数/顶点数 (4/quad) 对预算, 超支明报
// 差额; 合并率太低提示类型碎片化或地形噪声过碎。
export function chunkBudgetAudit(cells, { maxQuads } = {}) {
  if (!Number.isInteger(maxQuads) || maxQuads <= 0)
    throw new RangeError('voxel-mesh: maxQuads must be positive integer');
  const { quads, faceCount, quadCount, mergeRatio } = greedyQuads(cells);
  return {
    pass: quadCount <= maxQuads,
    faceCount, quadCount, vertexCount: quadCount * 4, mergeRatio,
    overBy: Math.max(0, quadCount - maxQuads),
    quads,
  };
}
