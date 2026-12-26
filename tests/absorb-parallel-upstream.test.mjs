import {test} from 'node:test';import assert from 'node:assert';
import {upstreamDeltaAudit,actorGaitAudit,visualBriefAudit,cutMassAudit,
 pivotSwingDrift,blockedStationAudit}
 from '../adapters/threejs/detail/absorb-parallel-upstream.js';

test('identical HEAD is proven noop (wobble-fx/cozywater/matsynth case)',()=>{
 const r=upstreamDeltaAudit({repo:'dxu/wobble-fx',oldSha:'2b83681',newSha:'2b83681',
  ahead:0,changedFiles:0,filesRead:0,totalFiles:192});
 assert.equal(r.verdict,'noop-proven')});
test('ahead but unread is blocked, never absorbed',()=>{
 const r=upstreamDeltaAudit({repo:'x/y',oldSha:'a',newSha:'b',ahead:5,
  changedFiles:66,filesRead:0,totalFiles:144});
 assert.equal(r.verdict,'blocked-unread')});
test('partial read reports unread remainder (op-nova case)',()=>{
 const r=upstreamDeltaAudit({repo:'ZSeven-W/op-nova',oldSha:'7113613',newSha:'363f74a',
  ahead:5,changedFiles:66,filesRead:3,totalFiles:144});
 assert.equal(r.verdict,'delta-partially-read');assert.equal(r.unread,63)});
test('sha moved with ahead=0 forces re-baseline; missing denominator throws',()=>{
 assert.throws(()=>upstreamDeltaAudit({repo:'x',oldSha:'a',newSha:'b',ahead:0,
  changedFiles:1,filesRead:1,totalFiles:10}));
 assert.throws(()=>upstreamDeltaAudit({repo:'x',oldSha:'a',newSha:'a',ahead:0,
  changedFiles:0,filesRead:0,totalFiles:0}))});

test('treadmill runner declaring ground speed does not slide',()=>{
 const frames=[{id:'hero',x:0,z:0,yaw:0,fire:false},
  {id:'hero',x:0.4,z:0,yaw:0,dt:0.1,groundSpeed:0,cadenceSpeed:4,fire:true},
  {id:'hero',x:0.4,z:0,yaw:0,dt:0.1,groundSpeed:4,cadenceSpeed:4,fire:true}];
 const r=actorGaitAudit(frames);
 assert.equal(r.ok,true);assert.equal(r.shots,1)}); // held fire = one shot
test('undeclared treadmill scroll is caught as sliding feet',()=>{
 const frames=[{id:'h',x:0,z:0,yaw:0},{id:'h',x:0,z:0,yaw:0,dt:0.1,cadenceSpeed:4}];
 assert.equal(actorGaitAudit(frames).slideFrames,1)});
test('aim yaw independent of travel; missing id rejected',()=>{
 const frames=[{id:'h',x:0,z:0,yaw:1.57},{id:'h',x:1,z:0,yaw:1.57,dt:0.25,cadenceSpeed:4}];
 assert.equal(actorGaitAudit(frames).ok,true);
 assert.throws(()=>actorGaitAudit([{x:0,z:0,yaw:0},{id:'h',x:0,z:0,yaw:0,dt:1}]))});

test('visual brief: <=4 ordered keyframes, originals never sent',()=>{
 const r=visualBriefAudit({stills:2,clips:[{keyframeTimes:[0,1.5,3,4.5]}]});
 assert.equal(r.keyframes,4);
 assert.throws(()=>visualBriefAudit({clips:[{keyframeTimes:[0,1,2,3,4]}]}));
 assert.throws(()=>visualBriefAudit({clips:[{keyframeTimes:[2,1]}]}));
 assert.throws(()=>visualBriefAudit({clips:[],sendsOriginalVideo:true}))});

test('cut mass: same field weighed, conservation + imbalance',()=>{
 const grid=new Array(100).fill(1); // 10x10 uniform
 const mid=cutMassAudit(grid,10,10,{nx:1,ny:0,d:5});
 assert.equal(mid.total,100);assert.equal(mid.imbalance,0);assert.ok(mid.conserved);
 const off=cutMassAudit(grid,10,10,{nx:1,ny:0,d:2});
 assert.equal(off.left,20);assert.equal(off.right,80);
 assert.ok(Math.abs(off.imbalance-0.6)<1e-12);
 // dense filling on one side: mass imbalance != area imbalance
 const g2=new Array(100).fill(1);for(let y=0;y<10;y++)g2[y*10]=11;
 const r=cutMassAudit(g2,10,10,{nx:1,ny:0,d:5});
 assert.equal(r.left,150);assert.equal(r.right,50)});

test('pivot swing: correct pivot fixed, centre rotation drifts',()=>{
 const r=pivotSwingDrift({x:3,y:0},{x:0,y:0},Math.PI/2);
 assert.equal(r.correctDrift,0);assert.ok(r.centreRotationDrift>4);
 const c=pivotSwingDrift({x:0,y:0},{x:0,y:0},1);
 assert.equal(c.centreRotationDrift,0)});

test('blocked station: hypothesis does not upgrade (lagoon llms case)',()=>{
 const r=blockedStationAudit({name:'lagoon',tierBefore:1,newEvidence:['secondhand'],
  hypotheses:['per-toy llms.txt may exist like garden/pearl']});
 assert.equal(r.tierAfter,1);assert.equal(r.blocked,true);
 assert.equal(r.hypothesesPending,1)});
test('blocked station: runtime evidence upgrades; identity unresolved caps',()=>{
 const up=blockedStationAudit({name:'night-pool',tierBefore:1,newEvidence:['runtime']});
 assert.equal(up.tierAfter,2);assert.equal(up.blocked,false);
 const cap=blockedStationAudit({name:'strata-waterfall',tierBefore:1,
  newEvidence:['runtime','loadedCode'],targetIdentityUnresolved:true});
 assert.equal(cap.tierAfter,0);assert.equal(cap.blocked,true)});
