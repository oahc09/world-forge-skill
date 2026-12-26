import {test} from 'node:test'; import assert from 'node:assert/strict';
import {tearThreshold,tensionAudit,tearAudit,repairAudit,gestureAudit,reboundAudit,paramIsolationAudit,envSwitchAudit,sandboxFeedbackAudit,panelAudit} from '../adapters/threejs/detail/filament-lab.js';
test('阈值单调解析',()=>{assert.ok(tearThreshold({elasticity:.8,denier:20})>tearThreshold({elasticity:.2,denier:20}));assert.ok(tearThreshold({elasticity:.5,denier:40})>tearThreshold({elasticity:.5,denier:10}));});
test('张力同源',()=>{assert.equal(tensionAudit([{stretch:1,gauge:.2,sound:.1},{stretch:1.5,gauge:.7,sound:.6}]).pass,true);assert.equal(tensionAudit([{stretch:1,gauge:.7,sound:.6},{stretch:1.5,gauge:.2,sound:.1}]).pass,false);});
test('破口阈值双向',()=>{const p={elasticity:.65,denier:20};assert.equal(tearAudit({...p,stretch:1.1,torn:false}).pass,true);assert.equal(tearAudit({...p,stretch:3,torn:true}).pass,true);assert.equal(tearAudit({...p,stretch:1.1,torn:true}).pass,false);assert.equal(tearAudit({...p,stretch:3,torn:false}).pass,false);});
test('复原清账',()=>{assert.equal(repairAudit({tearsBefore:3,tearsAfter:0,tensionAfter:0,hashBefore:'a',hashAfter:'a'}).pass,true);assert.equal(repairAudit({tearsBefore:3,tearsAfter:1,tensionAfter:0,hashBefore:'a',hashAfter:'b'}).pass,false);});
test('手势消歧与回弹',()=>{assert.equal(gestureAudit({pinchFabric:true,orbitCamera:false}).pass,true);assert.equal(gestureAudit({pinchFabric:true,orbitCamera:true}).pass,false);assert.equal(reboundAudit({elasticity:.9,residual:.05}).pass,true);assert.equal(reboundAudit({elasticity:.9,residual:.4}).pass,false);});
test('参数隔离环境分账',()=>{assert.equal(paramIsolationAudit({before:{tears:2,tension:.5},after:{tears:2,tension:.5}}).pass,true);assert.equal(paramIsolationAudit({before:{tears:2,tension:.5},after:{tears:0,tension:0}}).pass,false);assert.equal(envSwitchAudit({wind:true,delta:{sway:1}}).pass,true);assert.equal(envSwitchAudit({wind:true,delta:{brightness:1}}).pass,false);});
test('沙盒反馈两通道',()=>{assert.equal(sandboxFeedbackAudit([{stretch:1,gauge:0,sound:0,tears:0},{stretch:2,gauge:1,sound:1,tears:1}]).pass,true);assert.equal(sandboxFeedbackAudit([{stretch:1,gauge:1,sound:1,tears:1},{stretch:2,gauge:0,sound:0,tears:0}]).pass,false);});

// 边界单测 (变异存活修复): 锁阈值解析值, 系数 1.2 改大 3 倍必须测出 (只测单调测不出)。
test('破口阈值解析值与贴门双向',()=>{
 assert.ok(Math.abs(tearThreshold({elasticity:1,denier:40})-2.2)<1e-9);
 assert.ok(Math.abs(tearThreshold({elasticity:1,denier:20})-1.6)<1e-9);
 assert.ok(Math.abs(tearThreshold({elasticity:.5,denier:40})-1.6)<1e-9);
 assert.ok(Math.abs(tearThreshold({elasticity:0,denier:40})-1)<1e-9);
 const p={elasticity:1,denier:40};
 assert.equal(tearAudit({...p,stretch:2.19,torn:false}).pass,true);
 assert.equal(tearAudit({...p,stretch:2.19,torn:true}).pass,false);
 assert.equal(tearAudit({...p,stretch:2.2,torn:true}).pass,true);
 assert.equal(tearAudit({...p,stretch:2.2,torn:false}).pass,false);});

test('browser evidence panel',()=>{assert.equal(panelAudit({colors:12,deniers:[5,8,10,15,20,30,50,80,120],textures:8,skirts:4,shoes:5}).pass,true);assert.equal(panelAudit({colors:11}).pass,false)});
