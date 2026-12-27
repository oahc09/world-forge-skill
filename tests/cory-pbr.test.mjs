import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../adapters/threejs/detail/cory-pbr.js';

test('recipe 未知 form 报错/id 开关声明/seed 顺序冻结', () => {
  assert.equal(c.recipeAudit({ form: 'hex', knownForms: ['hex'], seedOrderFrozen: true }).pass, true);
  assert.equal(c.recipeAudit({ form: 'nope', knownForms: ['hex'], seedOrderFrozen: true }).pass, false);
  assert.equal(c.recipeAudit({ form: 'hex', knownForms: ['hex'], idSwitches: [{ declared: false }], seedOrderFrozen: true }).pass, false);
});
test('语义遮罩三张齐且通道共用', () => {
  assert.equal(c.semanticMaskAudit({ masks: ['trim', 'inset', 'band'], channels: [{ name: 'albedo', usesSharedMasks: true }] }).pass, true);
  assert.equal(c.semanticMaskAudit({ masks: ['trim'], channels: [] }).pass, false);
});
test('损失场分带阈值递增四通道齐', () => {
  const bands = [
    { name: 'paint', threshold: 0, channels: ['albedo', 'height', 'metal', 'rough'] },
    { name: 'bare', threshold: 1, channels: ['albedo', 'height', 'metal', 'rough'] },
  ];
  assert.equal(c.lossFieldAudit({ bands }).pass, true);
  assert.equal(c.lossFieldAudit({ bands: [bands[1], bands[0]] }).pass, false);
});
test('法线增益脱钩须声明', () => {
  assert.equal(c.normalGainAudit({ gain: 5, rmsSlope: 0.02, decoupledDeclared: true }).pass, true);
  assert.equal(c.normalGainAudit({ gain: 5, rmsSlope: 0.02 }).pass, false);
});
test('高度契约重定基/截断/settings 带深度', () => {
  assert.equal(c.heightContractAudit({ rebasedToMidpoint: true, clippingDeclared: true, settingsCarryDepth: true }).pass, true);
  assert.equal(c.heightContractAudit({}).pass, false);
});
test('外观统计偏移先于 clamp/accent 门槛/新鲜度哈希', () => {
  assert.equal(c.appearanceStatsAudit({ offsetBeforeClamp: true, accentThreshold: 0.05, freshnessHash: true }).pass, true);
  assert.equal(c.appearanceStatsAudit({ offsetBeforeClamp: true }).pass, false);
});
test('agent 目录静态/接入契约/12 短名单/拼图配对', () => {
  assert.equal(c.agentCatalogAudit({ staticOnly: true, detailHasInputContract: true, collectionSize: 12, sheetPaired: true }).pass, true);
  assert.equal(c.agentCatalogAudit({ staticOnly: true, detailHasInputContract: true, collectionSize: 20, sheetPaired: true }).pass, false);
});
test('ZIP 随机读须验 PNG 魔数', () => {
  assert.equal(c.rangePackAudit({ stored: true, offsetsIndexed: true, pngMagicChecked: true, lengthChecked: true }).pass, true);
  assert.equal(c.rangePackAudit({ stored: true, offsetsIndexed: true, lengthChecked: true }).pass, false);
});
test('导出烘焙一次防重复应用', () => {
  assert.equal(c.exportBakeAudit({ bakedOnce: true, settingsWarnNoReapply: true, normalConventionDeclared: true }).pass, true);
  assert.equal(c.exportBakeAudit({ bakedOnce: true }).pass, false);
});
