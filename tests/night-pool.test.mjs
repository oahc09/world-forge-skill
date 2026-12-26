import {test} from 'node:test'; import assert from 'node:assert/strict';
import {nightBudgetAudit,underwaterLampAudit,stillWaterAudit,poolGeometryAudit,reflectionCausticAudit,loadingAudit,nightHueAudit,sceneInteractionAudit} from '../adapters/threejs/detail/night-pool.js';
test('夜档预算',()=>{assert.equal(nightBudgetAudit({mean:.2,brightestZone:'water',subjectReadable:true}).pass,true);assert.equal(nightBudgetAudit({mean:.6,brightestZone:'ui',subjectReadable:true}).pass,false);});
test('水下灯单源',()=>{assert.equal(underwaterLampAudit({lampOn:true,wallGlow:.5,surfaceSpot:.8,caustic:.3}).pass,true);assert.equal(underwaterLampAudit({lampOn:false,wallGlow:.5,surfaceSpot:0,caustic:0}).pass,false);});
test('静水回落',()=>{assert.equal(stillWaterAudit({input:false,amplitude:.02}).pass,true);assert.equal(stillWaterAudit({input:false,amplitude:.5}).pass,false);assert.equal(stillWaterAudit({input:true,amplitude:.1}).pass,true);});
test('池沿唇高',()=>{assert.equal(poolGeometryAudit({waterY:0,deckY:.15}).pass,true);assert.equal(poolGeometryAudit({waterY:0,deckY:0}).pass,false);});
test('反射焦散分账',()=>{assert.equal(reflectionCausticAudit({before:{reflection:.5,caustic:.5},after:{reflection:.8,caustic:.2}}).pass,true);assert.equal(reflectionCausticAudit({before:{reflection:.5,caustic:.5},after:{reflection:.8,caustic:.8}}).pass,false);});
test('加载契约',()=>{assert.equal(loadingAudit({state:'loading',message:'Loading scene'}).pass,true);assert.equal(loadingAudit({state:'loading'}).pass,false);assert.equal(loadingAudit({state:'failed'}).pass,false);});
test('夜色层次',()=>{assert.equal(nightHueAudit({hues:['teal','warm','moon'],blackLevel:.02}).pass,true);assert.equal(nightHueAudit({hues:['blue','blue'],blackLevel:0}).pass,false);});

// 边界单测 (2026-12-25 变异存活修复): 坏样本一次只坏一个条件, 贴门样本锁阈值数值;
// 亮度上限 0.35 若被改大 3 倍, mean=0.36 样本必须能测出。
test('夜档亮度门边界: 0.35 过 / 0.36 不过 (单条件)',()=>{
 assert.equal(nightBudgetAudit({mean:.35,brightestZone:'water',subjectReadable:true}).pass,true);
 assert.equal(nightBudgetAudit({mean:.36,brightestZone:'water',subjectReadable:true}).pass,false);
 assert.equal(nightBudgetAudit({mean:.2,brightestZone:'ui',subjectReadable:true}).pass,false);
 assert.equal(nightBudgetAudit({mean:.2,brightestZone:'water',subjectReadable:false}).pass,false);});

test('browser evidence interactions',()=>{assert.equal(sceneInteractionAudit({dragWater:1,clickFlower:1,brushSkirt:1,keys:['prev','next','pause','hide','sound']}).pass,true);assert.equal(sceneInteractionAudit({}).pass,false)});
