// vfx-stage 纯核单测: 概念案差异 / 布局不变量 / 确定性
// node tests/vfx-stage.test.mjs
import { VFX_STAGE_CONCEPTS, stagePalette, stageLayout }
  from '../adapters/threejs/systems/vfx-stage.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  cond ? pass++ : (fail++, console.log('FAIL', name, extra));
};

ok('three concepts', VFX_STAGE_CONCEPTS.length === 3
  && VFX_STAGE_CONCEPTS.includes('temple')
  && VFX_STAGE_CONCEPTS.includes('obsidian')
  && VFX_STAGE_CONCEPTS.includes('moss'));

// 概念案真不同: 天空/石材/雾色两两不同 (结构/材质/光色至少三维)
const pals = VFX_STAGE_CONCEPTS.map((c) => stagePalette(c));
for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
  const a = pals[i], b = pals[j];
  const diff = [JSON.stringify(a.skyTop) !== JSON.stringify(b.skyTop),
    JSON.stringify(a.stone) !== JSON.stringify(b.stone),
    a.fog !== b.fog,
    JSON.stringify(a.ridge) !== JSON.stringify(b.ridge)].filter(Boolean).length;
  ok(`concept ${i}/${j} differ >=3 dims`, diff >= 3, `diff=${diff}`);
}
// 暗舞台纪律: 默认胜案 temple 石材/远山线性色值压暗 (防洗白/色块)
const temple = stagePalette('temple');
ok('temple stone dark', Math.max(...temple.stone) <= 0.22);
// ridge = 顶点色乘子 (顶点色线性 ~0.1): 远层乘子大=淡雾, 近层小=暗
ok('temple ridge multiplier bounded',
  temple.ridge.every((r) => Math.max(...r) <= 1.2));
ok('ridge aerial order far lighter than near',
  temple.ridge[0][2] > temple.ridge[1][2]
  && temple.ridge[1][2] > temple.ridge[2][2]);
// 未知概念回退 temple 不崩
ok('unknown concept fallback', stagePalette('nope') === temple
  || JSON.stringify(stagePalette('nope')) === JSON.stringify(temple));

// 布局不变量: 柱不进主体半径 2.2; 前景框景在相机侧 z>2; 确定性
for (const c of VFX_STAGE_CONCEPTS) {
  const l1 = stageLayout(c), l2 = stageLayout(c);
  ok(`${c} layout deterministic`, JSON.stringify(l1) === JSON.stringify(l2));
  ok(`${c} pillars clear of subject`,
    l1.pillars.every((p) => Math.hypot(p[0], p[1]) >= 2.2));
  ok(`${c} foreground framing camera-side`,
    l1.foreground.every((p) => p[1] > 2));
  ok(`${c} has broken pillar`, l1.pillars.some((p) => p[2] < 3));
  ok(`${c} plinth height sane`, l1.plinthTopY > 0.3 && l1.plinthTopY < 1);
}

console.log(`vfx-stage: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
