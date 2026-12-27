import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../adapters/threejs/detail/plane-to-pbr.js';

test('五图契约:diffuse是原图,prompt只管mask', () => {
  const maps = { diffuse: 1, depth: 1, normal: 1, roughness: 1, mask: 1 };
  assert.equal(p.mapSetAudit({ maps, diffuseSource: 'original-image', promptScope: ['mask'] }).pass, true);
  assert.equal(p.mapSetAudit({ maps, diffuseSource: 'generated' }).pass, false);
  assert.equal(p.mapSetAudit({ maps: { diffuse: 1 }, diffuseSource: 'original-image' }).pass, false);
  assert.equal(p.mapSetAudit({ maps, diffuseSource: 'original-image', promptScope: ['mask', 'normal'] }).pass, false);
});

test('mask粗糙覆盖:窗区向0.082混合', () => {
  assert.equal(p.maskRoughnessBlend(0.9, 0), 0.9);
  assert.ok(Math.abs(p.maskRoughnessBlend(0.9, 1) - 0.082) < 1e-9);
  assert.ok(Math.abs(p.maskRoughnessBlend(0.9, 0.5) - 0.491) < 1e-9);
  assert.throws(() => p.maskRoughnessBlend(1.2, 0));
});

test('位移预算:6+1级128格,强度未标定报警', () => {
  const r = p.displacementBudgetAudit({ subdivLevels: [6, 1], textureSize: 512, strength: 1.0, planeWidth: 2 });
  assert.equal(r.cells, 128); assert.equal(r.quads, 16384);
  assert.equal(r.pass, false); // strength 是平面宽50%,未标定
  assert.equal(p.displacementBudgetAudit({ subdivLevels: [6, 1], textureSize: 512, strength: 0.1, planeWidth: 2 }).pass, true);
  assert.equal(p.displacementBudgetAudit({ subdivLevels: [10], textureSize: 256, strength: 0.1 }).pass, false);
  assert.equal(p.displacementBudgetAudit({ subdivLevels: [2], textureSize: 1024, strength: 0.1 }).pass, false);
});

test('平面宽高比守恒,scale未应用要声明', () => {
  assert.equal(p.planeAspectAudit({ imageW: 1600, imageH: 900, planeW: 2, planeH: 2 / (1600 / 900), scaleApplied: true }).pass, true);
  assert.equal(p.planeAspectAudit({ imageW: 1600, imageH: 900, planeW: 2, planeH: 2 }).pass, false);
  assert.equal(p.planeAspectAudit({ imageW: 1600, imageH: 900, planeW: 2, planeH: 1.125 }).pass, false);
});

test('色彩空间:diffuse sRGB,其余线性', () => {
  assert.equal(p.colorspaceAudit({ diffuse: 'srgb', normal: 'linear', roughness: 'linear', depth: 'linear', mask: 'linear' }).pass, true);
  assert.equal(p.colorspaceAudit({ diffuse: 'srgb', normal: 'srgb' }).pass, false);
  assert.equal(p.colorspaceAudit({ diffuse: 'linear' }).pass, false);
});

test('远程任务契约:按名解析/终态/超时/命名输出/权限声明', () => {
  const ok = { resolveByName: true, terminalStates: ['completed', 'failed'], timeoutSec: 120, outputNamed: true, permissionsDeclared: true };
  assert.equal(p.remoteJobAudit(ok).pass, true);
  assert.equal(p.remoteJobAudit({ ...ok, outputNamed: false }).pass, false);
  assert.equal(p.remoteJobAudit({ ...ok, resolveByName: false }).pass, false);
});

test('异步任务:单飞/可取消/进度诚实/主线程碰宿主', () => {
  const ok = { singleFlight: true, cancellable: true, progressHonest: true, hostDataMainThreadOnly: true };
  assert.equal(p.asyncJobAudit(ok).pass, true);
  assert.equal(p.asyncJobAudit({ ...ok, progressHonest: false }).pass, false);
  assert.equal(p.asyncJobAudit({ ...ok, cancellable: false }).pass, false);
});

test('槽位映射:ao不串mask,死槽明报,重复首个胜', () => {
  const wired = ['diffuse', 'normal', 'roughness', 'depth', 'mask'];
  const r = p.slotMappingAudit(['albedo.png', 'normal.png', 'roughness.png', 'depth.png', 'mask.png'], { wiredSlots: wired });
  assert.equal(r.pass, true);
  const bad = p.slotMappingAudit(['diffuse.png', 'ao.png', 'metallic.png', 'diffuse_v2.png'], { wiredSlots: wired });
  assert.equal(bad.pass, false);
  assert.ok(bad.issues.some(i => i.includes('ao')));
  assert.ok(bad.issues.some(i => i.includes('dead slot: metallic')));
  assert.ok(bad.issues.some(i => i.includes('duplicate diffuse')));
});

test('功能开关:关时不注册,注销镜像实际注册', () => {
  const pro = ['login', 'platform'];
  assert.equal(p.featureFlagAudit({ registeredWhenOff: ['hf'], registeredWhenOn: ['hf', ...pro], unregisteredAfterFlip: ['hf'], proClasses: pro }).pass, true);
  assert.equal(p.featureFlagAudit({ registeredWhenOff: ['hf', 'login'], registeredWhenOn: ['hf', ...pro], unregisteredAfterFlip: ['hf'], proClasses: pro }).pass, false);
  assert.equal(p.featureFlagAudit({ registeredWhenOff: ['hf'], registeredWhenOn: ['hf', ...pro], unregisteredAfterFlip: ['hf', 'login'], proClasses: pro }).pass, false);
});
