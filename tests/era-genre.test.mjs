import{test}from'node:test';import assert from'node:assert';
import{checkpointEra,eraGenreCell,nestedMaterial,livingCityAudit,overcheckAudit}from'../adapters/threejs/detail/era-genre.js';
test('checkpoint monotonic',()=>{assert.ok(checkpointEra(4,5).polyBudget>checkpointEra(0,5).polyBudget)});
test('era genre',()=>{assert.equal(eraGenreCell('1980','racer',['1980'],['racer']).seed,0)});
test('nested deterministic',()=>{assert.equal(nestedMaterial(3,['a','b']),nestedMaterial(3,['a','b']))});
test('living city',()=>{assert.equal(livingCityAudit(['agents']).pass,false)});
test('overcheck',()=>{assert.equal(overcheckAudit({fullSuiteRuns:2}).pass,false);assert.equal(overcheckAudit({fullSuiteRuns:1}).pass,true)});
