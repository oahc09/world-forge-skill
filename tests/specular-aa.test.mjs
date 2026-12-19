// specular-aa.test.mjs — 纯函数真值 + 注入字符串断言。运行: node tests/specular-aa.test.mjs
import {
  specularAAAlpha, specularAARoughness, normalVarianceFromGradients,
  injectSpecularAA, applySpecularAA, SPECULAR_AA_DEFAULTS,
} from '../adapters/threejs/systems/specular-aa.js';
import { specularAAAlpha as kernelAlpha } from '../adapters/threejs/detail/render-kernels.js';

let passed = 0, failed = 0;
const ok = (c, name, d = '') => { if (c) { passed++; console.log(`  PASS ${name} ${d}`); } else { failed++; console.log(`  FAIL ${name} ${d}`); } };
const near = (a, b, t) => Math.abs(a - b) <= t;

console.log('== 公式与 kernel 一致');
for (const [a, v] of [[0.01, 0], [0.1, 0.04], [0.5, 0.2], [1, 10], [0.0225, 0.03]])
  ok(specularAAAlpha(a, v) === kernelAlpha(a, v), `alpha(${a},${v}) 与 render-kernels 逐值一致`, `=${specularAAAlpha(a, v).toFixed(4)}`);
ok(near(specularAAAlpha(0.1, 0.04), Math.sqrt(0.01 + 0.04), 1e-12), 'alpha\'=sqrt(alpha²+σ²) 解析式');
ok(specularAAAlpha(0.1, 100) === Math.sqrt(0.01 + 0.25), 'cap=0.25 封顶防全场毛玻璃');

console.log('== 粗糙度域不变量');
ok(specularAARoughness(0.3, 0) === 0.3, 'σ²=0 恒等');
ok(specularAARoughness(0.3, 0.5, { k: 0 }) === 0.3, 'k=0 恒等(bypass 等价)');
let mono = true, prev = -1;
for (const v of [0, 0.001, 0.01, 0.05, 0.2, 1, 10]) {
  const r = specularAARoughness(0.15, v);
  if (r < prev || r > 1) mono = false;
  prev = r;
}
ok(mono, 'r\' 随 σ² 单调不减且 ≤1', `r'(σ²=10)=${prev.toFixed(3)}`);
ok(specularAARoughness(0.9, 0.01) - 0.9 < specularAARoughness(0.1, 0.01) - 0.1,
  '低粗糙修正相对更强(闪烁源在低粗糙)');
console.log(`  [check] r=0.15, σ²=0.04, k=${SPECULAR_AA_DEFAULTS.k} -> r'=${specularAARoughness(0.15, 0.04).toFixed(3)}`);

console.log('== 方差估计');
ok(normalVarianceFromGradients([0, 0, 0], [0, 0, 0]) === 0, '零梯度方差零');
ok(near(normalVarianceFromGradients([0.3, 0.4, 0], [0, 0, 0.5]), 0.25 + 0.25, 1e-12), '|dNdx|²+|dNdy|² 解析值');

console.log('== shader 注入');
const fakeShader = () => ({
  uniforms: {},
  vertexShader: 'void main(){}',
  fragmentShader: 'void main() {\n#include <roughnessmap_fragment>\n#include <normal_fragment_begin>\n#include <normal_fragment_maps>\n#include <lights_physical_fragment>\n}',
});
{
  const s = fakeShader();
  const r = injectSpecularAA(s, { k: 0.5, cap: 0.25 });
  ok(r.injected, '注入成功');
  ok(s.fragmentShader.includes('uWfSpecAA') && s.uniforms.uWfSpecAA.value[0] === 0.5, 'uniform 声明+赋值');
  ok(s.fragmentShader.includes('dFdx( normal )') && s.fragmentShader.includes('roughnessFactor = min( sqrt( wfAlpha2 ), 1.0 )'),
    '关键段: 扰动法线导数 + roughnessFactor 修正');
  const iMaps = s.fragmentShader.indexOf('normal_fragment_maps');
  const iInj = s.fragmentShader.indexOf('wfSigma2');
  const iLights = s.fragmentShader.indexOf('lights_physical_fragment');
  ok(iMaps < iInj && iInj < iLights, '注入位置在 normal maps 之后、lights 之前');
  const r2 = injectSpecularAA(s);
  ok(!r2.injected, '重复注入被拒(不叠两层)');
  const s2 = { uniforms: {}, fragmentShader: 'void main(){}' };
  ok(!injectSpecularAA(s2).injected, '无锚点不注入且如实报告');
}

console.log('== 材质串联与 bypass');
{
  let prevCalled = 0;
  const mat = {
    onBeforeCompile: (shader) => { prevCalled++; shader.fragmentShader = shader.fragmentShader.replace('PREV', 'PREV_DONE'); },
    customProgramCacheKey: () => 'prevkey',
    needsUpdate: false,
  };
  const h = applySpecularAA(mat, { k: 0.5 });
  const s = fakeShader(); s.fragmentShader = 'PREV\n' + s.fragmentShader;
  mat.onBeforeCompile(s, null);
  ok(prevCalled === 1 && s.fragmentShader.includes('PREV_DONE'), '旧 onBeforeCompile 先跑(串联)');
  ok(s.fragmentShader.includes('wfSpecularAA'), '本件后注入');
  ok(mat.customProgramCacheKey().startsWith('prevkey|wfSpecularAA'), 'cacheKey 串联+参数区分', mat.customProgramCacheKey());
  h.setEnabled(false);
  const s3 = fakeShader();
  mat.onBeforeCompile(s3, null);
  ok(!s3.fragmentShader.includes('wfSpecularAA'), 'bypass: 关闭后不注入');
  ok(mat.customProgramCacheKey() === 'prevkey', 'bypass: cacheKey 恢复');
  h.setEnabled(true);
  const s4 = fakeShader();
  mat.onBeforeCompile(s4, null);
  ok(s4.fragmentShader.includes('wfSpecularAA'), '重新启用再注入');
  const mat2 = { onBeforeCompile: undefined, customProgramCacheKey: undefined };
  const h2 = applySpecularAA(mat2, { enabled: false });
  ok(!h2.enabled && mat2.onBeforeCompile === undefined, 'enabled=false 初始不注入');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
