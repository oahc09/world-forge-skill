import {test} from 'node:test';import assert from 'node:assert';
import {validateBattle,battleStart,battleStep,battleThreat,solveBattle,
 draftGate,dispatchPlan,dispatchFailure,queuePlan,exportClosure,
 importAudit,perfCompare} from '../adapters/threejs/detail/op-nova.js';
const R={hp:110,turns:18,skills:[
 {name:'a',damage:16,guard:0,heal:0,energy:1},
 {name:'b',damage:5,guard:22,heal:5,energy:1},
 {name:'c',damage:48,guard:0,heal:0,energy:-3}],waves:[
 {name:'w1',hp:50,pattern:[9,18,12],rage:4},
 {name:'w2',hp:75,pattern:[14,26,7],rage:5},
 {name:'w3',hp:105,pattern:[16,32,10],rage:6}]};
test('example battle solvable, solution replays to win',()=>{
 const s=solveBattle(R);assert.equal(s.solvable,true);
 let st=battleStart(R);
 for(const a of s.solution)st=battleStep(R,st,a-1);
 assert.equal(st.outcome,1);assert.ok(s.states>100)});
test('kill cancels retaliation',()=>{
 const st={turn:1,wave:0,hp:50,enemy:10,energy:2,beat:0};
 const n=battleStep(R,st,0);assert.equal(n.hp,50);assert.equal(n.wave,1)});
test('rage only at half health, threat cycles pattern',()=>{
 assert.equal(battleThreat(R,{wave:0,enemy:50,beat:1}),18);
 assert.equal(battleThreat(R,{wave:0,enemy:25,beat:1}),22)});
test('energy gate and cap',()=>{
 assert.throws(()=>battleStep(R,{turn:1,wave:0,hp:9,enemy:50,energy:2,beat:0},2));
 const n=battleStep(R,{turn:1,wave:0,hp:9,enemy:50,energy:5,beat:0},0);
 assert.equal(n.energy,5)});
test('unsolvable verdict not error',()=>{
 const hard={...R,hp:10,waves:[{name:'x',hp:999,pattern:[300],rage:0}]};
 assert.equal(solveBattle(hard).solvable,false)});
test('validation rejects no-damage / all-cost skills',()=>{
 assert.throws(()=>validateBattle({...R,skills:R.skills.map(s=>({...s,damage:0}))}));
 assert.throws(()=>validateBattle({...R,skills:R.skills.map(s=>({...s,energy:-1}))}))});
test('draft gate: unapplied packages as asset browser, moved base blocks',()=>{
 assert.equal(draftGate({draftValid:true,draftBaseHash:'h',currentHash:'h',applied:false}).packagedAs,'asset-browser');
 assert.equal(draftGate({draftValid:true,draftBaseHash:'h',currentHash:'x',applied:true}).canApply,false);
 assert.equal(draftGate({draftValid:false,draftBaseHash:'h',currentHash:'h',applied:true}).canApply,false)});
const T=(id,o={})=>({id,installed:true,enabled:true,loggedIn:true,inputMatch:true,...o});
test('dispatch priority, auto-fill, eligibility skip',()=>{
 const p=dispatchPlan({priority:[T('a',{loggedIn:false}),T('b')],auto:true,pool:[T('b'),T('c')]});
 assert.deepEqual(p.candidates.map(t=>t.id),['b','c']);
 assert.equal(dispatchPlan({priority:[],auto:false}).stop,true);
 assert.equal(dispatchPlan({priority:[T('a'),T('b')],retry:false}).candidates.length,1)});
test('dispatch failure classes',()=>{
 assert.equal(dispatchFailure('format'),'try-next');
 assert.equal(dispatchFailure('timeout'),'stop');
 assert.equal(dispatchFailure('incompatible'),'skip')});
test('queue waves, battle merge after, no auto apply',()=>{
 const q=queuePlan([
  {id:'i1',kind:'image',selected:true,status:'todo'},
  {id:'m1',kind:'model',selected:true,status:'todo'},
  {id:'i2',kind:'image',selected:true,status:'done'},
  {id:'bt',kind:'battle',selected:true,status:'todo'},
  {id:'f1',kind:'image',selected:false,status:'failed'}],{workers:2});
 assert.deepEqual(q.waves,[['i1','m1']]);assert.deepEqual(q.mergeAfter,['bt']);
 assert.equal(q.autoApply,false);assert.deepEqual(q.retryable,['f1'])});
test('export closure dedups, excludes unreferenced, budget headroom',()=>{
 const e=exportClosure({referenced:[{id:'a',hash:'h1',bytes:100},{id:'a2',hash:'h1',bytes:100},{id:'b',hash:'h2',bytes:50}],
  all:[{id:'a',hash:'h1'},{id:'z',hash:'h9'}],budgetBytes:1000,reserveBytes:200});
 assert.equal(e.bytes,150);assert.equal(e.excluded,1);assert.equal(e.fits,true);
 assert.equal(e.headroom,650)});
test('import audit caps and loss declaration',()=>{
 const a=importAudit({bytes:70*1024*1024,triangles:10,keeps:{texture:false,pbr:false,skeleton:false}});
 assert.equal(a.ok,false);assert.deepEqual(a.lost,['texture','pbr','skeleton']);
 assert.match(a.declare,/lost/)});
test('perf compare requires same trajectory',()=>{
 assert.equal(perfCompare({trajectory:'t',quality:'q',drawMs:1,readbackMs:1,encodeMs:1},
  {trajectory:'u',quality:'q',drawMs:1,readbackMs:1,encodeMs:1}).valid,false);
 const c=perfCompare({trajectory:'t',quality:'q',drawMs:10,readbackMs:2,encodeMs:3},
  {trajectory:'t',quality:'q',drawMs:8,readbackMs:2,encodeMs:5});
 assert.equal(c.total,0);assert.equal(c.draw,-2)});
