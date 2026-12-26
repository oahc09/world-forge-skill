// detail/filament-mastery3 @exact
// Filament 未读部分第三轮吸收：backend 契约 / 容差树判图 / 后期链序 / 变体预算 / 属性推导。
// 来源 google/filament (Apache-2.0) 只读原理原创实现，未复制代码。规格 spec/filament-mastery3-mechanisms.md

// 1. 带代际句柄：身份同步发放，实体后建；释放后旧句柄误用当场报错。
export function makeHandlePool(genBits = 4) {
  const maxGen = (1 << genBits) - 1;
  let nextId = 1; const live = new Map(); const gens = new Map(); const free = [];
  return {
    alloc() { const id = free.length ? free.pop() : nextId++; const gen = gens.get(id) ?? 0; live.set(id, gen); return { id, gen }; },
    release(h) { this.check(h); live.delete(h.id); const g = (gens.get(h.id) ?? 0) + 1; gens.set(h.id, g > maxGen ? 0 : g); free.push(h.id); },
    check(h) { if (!h || live.get(h.id) !== h.gen) throw new Error(`stale handle id=${h?.id} gen=${h?.gen}`); return true; },
    get size() { return live.size; },
  };
}

// 2. 异步完成恰好一次：成功/取消/失败只报一次，取消有名 CANCELED。
export function makeOnceCompletion() {
  let settled = null;
  return {
    settle(kind) { if (settled) return false; if (!['ok','canceled','error'].includes(kind)) throw new Error('bad kind '+kind); settled = kind; return true; },
    get state() { return settled ?? 'pending'; },
  };
}

// 3. 容差树判图：逐像素差 + 失败占比上限；mask 救过的单独计数，不静默放行。
export function toleranceTree(a, b, { maxAbs = 5, maxFailFrac = 0.001, mask = null } = {}) {
  if (a.length !== b.length || !a.length) throw new Error('size mismatch');
  let fail = 0, masked = 0, maxSeen = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]); if (d > maxSeen) maxSeen = d;
    if (d > maxAbs) { if (mask && mask[i]) masked++; else fail++; }
  }
  const frac = fail / a.length;
  return { pass: frac <= maxFailFrac, failFrac: frac, masked, maxSeen };
}

// 4. 后期链序审计：SSAO/SSR 是光照输入在 color 前；TAA 线性域在 tonemap 前；
// bloom 只产图、合成在 colorGrading；FXAA 在 grading 后；upscale 最后。
const ORDER = ['shadow','structure','ssao','ssr','color','motion','taa','dof','bloom','colorGrading','fxaa','upscale'];
export function postChainAudit(chain) {
  const idx = chain.map(s => { const i = ORDER.indexOf(s); if (i < 0) throw new Error('unknown pass '+s); return i; });
  for (let i = 1; i < idx.length; i++) if (idx[i] <= idx[i-1]) return { pass: false, at: chain[i] };
  return { pass: true };
}

// 5. 变体预算代数：总程序数 = 变体 × 平台 × API × 功能级，生成前算账超预算报错。
export function variantBudget({ variantBits, platforms = 1, apis = 1, featureLevels = 1, budget }) {
  const variants = 2 ** variantBits;
  const total = variants * platforms * apis * featureLevels;
  return { variants, total, pass: total <= budget };
}

// 6. 属性写入推导：只生成作者真写了的字段对应的瓣，没写的整份不生成。
export function deriveLobes(writtenFields, fieldToLobe) {
  const lobes = new Set();
  for (const f of writtenFields) { const l = fieldToLobe[f]; if (!l) throw new Error('unknown field '+f); lobes.add(l); }
  return [...lobes].sort();
}
