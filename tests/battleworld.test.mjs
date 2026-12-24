import {test} from 'node:test';import assert from 'node:assert';
import {claimLeaseAudit,reproduceGate,patchEditAudit,trackRoute,
 refreshReapplyAudit,capabilityAudit,submitAudit,scopeGuardAudit,
 rateLimitAudit,playConsentAudit}
 from '../adapters/threejs/detail/battleworld.js';

test('claim lease: expiry, max held, suggest cap',()=>{
  assert.equal(claimLeaseAudit({held:1,claimAgeDays:1}).verdict,'lease-ok');
  assert.equal(claimLeaseAudit({held:1,claimAgeDays:4}).expired,true);
  assert.equal(claimLeaseAudit({held:4,claimAgeDays:1}).verdict,
    'too-many-claims');
  assert.equal(claimLeaseAudit({held:0,claimAgeDays:0,suggested:5}).verdict,
    'suggest-at-most-3')});
test('reproduce first, release if already done',()=>{
  assert.equal(reproduceGate({reproduced:false}).verdict,'reproduce-first');
  assert.equal(reproduceGate({reproduced:true}).verdict,'patch-allowed');
  assert.equal(reproduceGate({reproduced:true,
    alreadyImplemented:true}).verdict,'release-claim-already-done')});
test('patch edits exact-unique, sequential, create file',()=>{
  const r=patchEditAudit({'/a.js':'x=1; y=2;'},
    [{path:'/a.js',before:'x=1;',after:'x=9;'},
     {path:'/b.js',before:'',after:'new'}]);
  assert.equal(r.ok,true);assert.equal(r.files['/a.js'],'x=9; y=2;');
  const dup=patchEditAudit({'/a.js':'aa aa'},
    [{path:'/a.js',before:'aa',after:'bb'}]);
  assert.equal(dup.ok,false);
  assert.equal(dup.failures[0].why,'before-not-unique');
  const miss=patchEditAudit({'/a.js':'zz'},
    [{path:'/a.js',before:'qq',after:'bb'}]);
  assert.equal(miss.failures[0].why,'before-not-found')});
test('patch limits enforced',()=>{
  const many=Array.from({length:41},(_,i)=>({path:'/f'+i,
    before:'',after:'x'}));
  assert.equal(patchEditAudit({},many).ok,false)});
test('dual track routing and base SHA',()=>{
  assert.equal(trackRoute({kind:'runtime'}).originalUntouched,true);
  assert.equal(trackRoute({kind:'source'}).verdict,'base-sha-required');
  assert.equal(trackRoute({kind:'source',
    base:'a'.repeat(40)}).verdict,'source-ok');
  assert.throws(()=>trackRoute({kind:'bogus'}))});
test('refresh reapply or hold on drift',()=>{
  assert.equal(refreshReapplyAudit({anchorsStillUnique:true,
    drift01:0.1}).verdict,'reapply');
  assert.equal(refreshReapplyAudit({anchorsStillUnique:false,
    drift01:0.1}).verdict,'hold-for-review');
  assert.equal(refreshReapplyAudit({anchorsStillUnique:true,
    drift01:0.9}).hold,true)});
test('capability boundary: agent cannot vote or approve',()=>{
  assert.equal(capabilityAudit('agent','submit').allowed,true);
  assert.equal(capabilityAudit('agent','vote').allowed,false);
  assert.equal(capabilityAudit('agent','approve').allowed,false);
  assert.equal(capabilityAudit('human','approve').allowed,true)});
test('submit needs summary, evidence, active claim',()=>{
  assert.equal(submitAudit({summary:'s',evidence:'e',
    claimActive:true}).verdict,'submit-ok');
  assert.equal(submitAudit({summary:'s',evidence:'',
    claimActive:true}).verdict,'incomplete-submit');
  assert.equal(submitAudit({summary:'s',evidence:'e',
    claimActive:false}).verdict,'no-active-claim')});
test('scope guard and rate limits',()=>{
  assert.equal(scopeGuardAudit({touchedAreas:['gameplay']}).verdict,'scope-ok');
  assert.equal(scopeGuardAudit({touchedAreas:['tracking']}).verdict,
    'out-of-scope');
  assert.equal(scopeGuardAudit({containsCredential:true}).verdict,
    'credential-in-patch');
  assert.equal(scopeGuardAudit({followsFileInstructions:true}).verdict,
    'file-text-is-data');
  assert.equal(rateLimitAudit({patchesThisHour:13,
    claimsThisHour:0}).verdict,'rate-limited');
  assert.equal(rateLimitAudit({patchesThisHour:1,
    claimsThisHour:1}).verdict,'within-limits')});
test('play consent chain',()=>{
  assert.equal(playConsentAudit({paired:true,approved:true,
    snapshotOpened:true,letAiPlay:true}).verdict,'play-allowed');
  assert.deepEqual(playConsentAudit({paired:true,approved:true,
    snapshotOpened:false,letAiPlay:false}).missing,
    ['snapshotOpened','letAiPlay']);
  assert.equal(playConsentAudit({paired:true,approved:true,
    snapshotOpened:true,letAiPlay:true,uncertain:true}).verdict,
    'stop-uncertain')});
