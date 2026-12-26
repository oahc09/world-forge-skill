import{test}from'node:test';import assert from'node:assert/strict';
import{deepDiveAudit,ballotAudit,judgeCalibration,lookedState,
 findingLedger,closureDrop,qcExplain,protectedAudit,keepGuard,
 waitingState,spareAudit,electionGate,estimateScale,usageAccount,
 briefAudit,offIdentical,acceptOff,releaseAllow}
 from'../adapters/threejs/detail/nano-code2video.js';
test('deep dive denominator tiers, no surface claim',()=>{
 const a=deepDiveAudit({totalFiles:1159,tiers:[
  {level:'full',files:86},{level:'targeted',files:58},
  {level:'scan',files:956},{level:'unread',files:59}],
  skipped:[{what:'binaries',reason:'binary fixtures'}]});
 assert.equal(a.pass,true);assert.equal(a.claimFullRead,false);
 assert.equal(deepDiveAudit({totalFiles:10,tiers:[
  {level:'full',files:3}]}).verdict,'denominator-mismatch');
 assert.equal(deepDiveAudit({totalFiles:1,tiers:[
  {level:'scan',files:1}],skipped:[{what:'x'}]}).pass,false)});
test('ballot receipt + identical skip + control',()=>{
 assert.equal(ballotAudit({meanDiff:0.05,maxDiff:2,
  receiptMatch:false,answerMatch:false}).verdict,'identical-tie');
 assert.equal(ballotAudit({meanDiff:5,maxDiff:40,receiptMatch:false,
  answerMatch:true}).verdict,'ballot-void');
 assert.equal(ballotAudit({meanDiff:5,maxDiff:40,receiptMatch:true,
  answerMatch:true,control:true}).decides,false);
 assert.equal(ballotAudit({meanDiff:5,maxDiff:40,receiptMatch:true,
  answerMatch:true}).countsAsSide,true)});
test('judge calibration all-or-disabled, absence unseen',()=>{
 const ok={name:'a',photos:3,renders:3,errors:0,vote:'photo'};
 assert.equal(judgeCalibration([ok,{...ok,name:'b'}]).pass,true);
 assert.equal(judgeCalibration([{...ok,errors:1}]).verdict,
  'family-disabled');
 assert.equal(judgeCalibration([{...ok,vote:null}]).verdict,
  'unseen-absence');
 assert.equal(judgeCalibration([{...ok,photos:2}]).pass,false)});
test('not-observed decidable never',()=>{
 assert.equal(lookedState({seen:0,total:9}).decidable,false);
 assert.equal(lookedState({seen:4,total:9}).state,'partial');
 assert.equal(lookedState({seen:9,total:9}).decidable,true)});
test('finding ledger closure + drop noise',()=>{
 assert.equal(findingLedger([{id:1,state:'open'}],
  {sceneEnded:true}).pass,false);
 assert.equal(findingLedger([{id:1,state:'left'}],
  {sceneEnded:true}).pass,true);
 assert.equal(findingLedger([],{ledgerReadable:false}).pass,false);
 assert.equal(closureDrop({passBefore:6,passAfter:5,rejectBefore:0,
  rejectAfter:1}).regression,false);
 assert.equal(closureDrop({passBefore:6,passAfter:4,rejectBefore:0,
  rejectAfter:2}).regression,true);
 assert.equal(closureDrop({passBefore:6,passAfter:6,rejectBefore:0,
  rejectAfter:0,elementGone:true}).regression,true)});
test('qc planned explains one, data explains none',()=>{
 const out=qcExplain(
  [{id:'a',kind:'flash',frame:100},{id:'b',kind:'flash',frame:101},
   {id:'c',kind:'pop',frame:50}],
  [{shows:'flash',frame:100,source:'plan'},
   {shows:'pop',frame:50,source:'data'}]);
 assert.deepEqual(out.map(o=>o.explained),[true,false,false])});
test('protected first-line unlock only, keep guard',()=>{
 assert.equal(protectedAudit({noteFirstLine:'unlock: camera',
  changed:['camera'],protectedGroups:['camera','shutter']}).pass,true);
 assert.equal(protectedAudit({noteFirstLine:'please move camera',
  changed:['camera'],protectedGroups:['camera']}).pass,false);
 assert.equal(keepGuard({countRatio:0.7,areaRatio:1}).keep,true);
 assert.equal(keepGuard({countRatio:0.7,areaRatio:0.7}).keep,false);
 assert.equal(keepGuard({countRatio:0.85,areaRatio:1,kind:'fix'})
  .keep,false)});
test('waiting is not failure',()=>{
 const w=waitingState({exitCode:2,blocked:{stage:'4-shots',
  reason:'no ballot',since:'t0',recovery:['resume']}});
 assert.equal(w.failed,false);assert.equal(w.waitCounts,false);
 assert.equal(waitingState({exitCode:78}).writes,false);
 assert.equal(waitingState({exitCode:1}).failed,true)});
test('spare proof + election gate order',()=>{
 assert.equal(spareAudit({outcomesByAnswer:{a:'x',b:'x'},
  asked:0,answered:0}).verdict,'moot-proven');
 assert.equal(spareAudit({outcomesByAnswer:{a:'x',b:'y'},
  asked:3,answered:0,identicalTies:2}).verdict,'no-ballot-wait');
 assert.equal(electionGate({moreVotes:3,detailVotes:3,totalVotes:4,
  authors:2}).verdict,'density-gate-wins');
 assert.equal(electionGate({moreVotes:4,detailVotes:4,totalVotes:4,
  authors:1}).verdict,'not-an-election');
 assert.equal(electionGate({moreVotes:0,detailVotes:0,totalVotes:4,
  authors:2,frameFirst:true}).verdict,
  'frame-first-detail-tiebreak')});
test('estimate scaling + usage split',()=>{
 const e=estimateScale([{role:'builder',base:10,factor:3,
  growsWith:'packages'},{role:'new',base:5,factor:1,
  growsWith:'fixed',measured:false}]);
 assert.equal(e.total,35);assert.deepEqual(e.unmeasured,['new']);
 assert.equal(usageAccount({kept:80,voided:20,total:100}).pass,true);
 assert.equal(usageAccount({kept:80,voided:10,total:100}).pass,false)});
test('brief contract moves/disorder/owners',()=>{
 const moves=Array.from({length:5},(_,i)=>({owner:'p'+i,
  visible:true}));
 assert.equal(briefAudit({scale:'wide',moves,disorderClasses:8,
  owners:['fg','hero','sky'],parts:['fg','hero','sky']}).pass,true);
 assert.equal(briefAudit({scale:'wide',moves:moves.slice(0,3),
  disorderClasses:8,owners:[],parts:[]}).verdict,'too-still');
 assert.equal(briefAudit({scale:'close',moves:moves.slice(0,3),
  disorderClasses:9,owners:['hero'],parts:['hero','sky']}).verdict,
  'part-unowned')});
test('off identical, accept_off named, release allow narrow',()=>{
 assert.equal(offIdentical({onHash:'a',offHash:'b',
  baselineHash:'b'}).pass,true);
 assert.equal(offIdentical({onHash:'a',offHash:'a',
  baselineHash:'b'}).pass,false);
 assert.equal(acceptOff({missing:['qc'],accepted:['qc']}).pass,true);
 assert.equal(acceptOff({missing:['qc'],accepted:['qcc']}).pass,false);
 assert.equal(releaseAllow([{id:'x',reason:'doc',match:'a.*'}],
  []).unused.length,1);
 assert.equal(releaseAllow([{id:'x',match:'a'}],[]).pass,false);
 assert.equal(releaseAllow([{id:'x',reason:'r'}],[]).pass,false)});
