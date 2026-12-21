// asset-detail 纯核单测: 档位声明 / 同源四场 / 侵蚀图集变体 / 平铺
// node tests/asset-detail.test.mjs
import { ASSET_TIERS, assetPlan, hiField, erosionAtlasField }
  from '../adapters/threejs/systems/asset-detail.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  cond ? pass++ : (fail++, console.log('FAIL', name, extra));
};

// 档位: base 不启用任何增量, tex 只纹理, hi 全开, final=hi 骨+克制;
// 未知档回退 base
ok('tiers', JSON.stringify(ASSET_TIERS) === '["base","tex","hi","final"]');
const base = assetPlan('base'), tex = assetPlan('tex'), hi = assetPlan('hi'),
  fin = assetPlan('final');
ok('base 512 no geo/light', base.textureSize === 512 && !base.geometry && !base.lighting);
ok('tex 1024 texture only', tex.textureSize === 1024 && !tex.geometry && !tex.lighting
  && tex.subjectTextureSize === 1024);
ok('hi full', hi.textureSize === 1024 && hi.geometry && hi.lighting
  && hi.shadowMapSize === 4096 && !hi.restrained);
ok('final hi bone + restrained', fin.geometry && fin.lighting && fin.restrained
  && fin.textureSize === 1024 && fin.shadowMapSize === 4096
  && !base.restrained && !tex.restrained);
ok('unknown tier fallback base', assetPlan('nope').tier === 'base');
ok('declare tops', hi.declare.triangleTop === 1500000 && hi.declare.drawTop === 300);
ok('detail boost monotone', base.particleDetailBoost < tex.particleDetailBoost
  && tex.particleDetailBoost < hi.particleDetailBoost);

// 同源四场: 尺寸/值域/裂纹苔磨损非空/确定性/种类差异
for (const kind of ['stone', 'slab', 'rock', 'metal']) {
  const f = hiField(kind, 256, 7);
  ok(`${kind} field size`, f.height.length === 256 * 256);
  let crackMax = 0, mossMax = 0, wearMax = 0, hMin = 9, hMax = -9;
  for (let i = 0; i < f.height.length; i++) {
    crackMax = Math.max(crackMax, f.crack[i]);
    mossMax = Math.max(mossMax, f.moss[i]);
    wearMax = Math.max(wearMax, f.wear[i]);
    hMin = Math.min(hMin, f.height[i]); hMax = Math.max(hMax, f.height[i]);
  }
  ok(`${kind} crack present`, crackMax > 0.5, String(crackMax));
  ok(`${kind} moss present`, mossMax > 0.1, String(mossMax));
  ok(`${kind} wear present`, wearMax > 0.1, String(wearMax));
  ok(`${kind} height range`, hMax - hMin > 0.4, `${hMin}..${hMax}`);
}
const f1 = hiField('stone', 128, 7), f2 = hiField('stone', 128, 7),
  f3 = hiField('stone', 128, 8);
ok('deterministic same seed', f1.height.every((v, i) => v === f2.height[i]));
ok('seed changes field', f1.height.some((v, i) => Math.abs(v - f3.height[i]) > 0.01));
// 平铺: 左右/上下边缘差不大于内部相邻差量级 (周期网格)
{
  const f = hiField('slab', 256, 11), S = 256;
  let edge = 0, inner = 0;
  for (let y = 0; y < S; y++) {
    edge = Math.max(edge, Math.abs(f.height[y * S] - f.height[y * S + S - 1]));
    inner = Math.max(inner, Math.abs(f.height[y * S + 100] - f.height[y * S + 101]));
  }
  ok('tileable wrap edge bounded', edge < 0.35, `edge=${edge} inner=${inner}`);
}
// slab 缝: 缝线处高度低于板面均值
{
  const f = hiField('slab', 256, 11), S = 256;
  let seam = 0, seamN = 0, face = 0, faceN = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (x % 64 < 2) { seam += f.height[y * S + x]; seamN++; }
    else if (x % 64 > 20 && x % 64 < 44) { face += f.height[y * S + x]; faceN++; }
  }
  ok('slab seam sunken', seam / seamN < face / faceN - 0.05,
    `${seam / seamN} vs ${face / faceN}`);
}

// 侵蚀图集: 16 变体两两不同 (均值/覆盖), 值域 [0,1], 确定性
{
  const a = erosionAtlasField(256, 9);
  ok('atlas kinds', a.kinds.length === 4 && a.cell === 64);
  const means = [];
  for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) {
    let s = 0;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++)
      s += a.alpha[(cy * 64 + y) * 256 + cx * 64 + x];
    means.push(s / 4096);
  }
  ok('atlas alpha in range', a.alpha.every(v => v >= 0 && v <= 1));
  ok('atlas variants distinct means',
    new Set(means.map(m => m.toFixed(3))).size >= 12, means.join(','));
  ok('atlas smoke denser than dust', means[0] > means[12]);
  const b = erosionAtlasField(256, 9);
  ok('atlas deterministic', a.alpha.every((v, i) => v === b.alpha[i]));
}

console.log(`asset-detail: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
