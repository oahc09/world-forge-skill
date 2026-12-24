// detail/nanolize @approx PARTIAL — see spec/nanolize-mechanisms.md
// NVlabs/nanolize (Apache-2.0, read-only docs) + rally divider page:
// firewall roles, knockout-validated frozen checks, exact-files pass
// binding, product=video visual/exact/tolerance acceptance, hidden
// space values, synced divider mesh/final comparison. Original code.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};

// 1. Firewall: author never sees tests/history; test designer never
// sees new code; controller sees neither source nor tests; verifier
// is plain code. Host read original => never author.
export function firewallAudit(roles){
 const need={controller:['source','tests'],author:['tests','history'],
  testDesigner:['newCode']};
 for(const[r,forbidden]of Object.entries(need)){
  const seen=roles?.[r]?.seen;if(!Array.isArray(seen))bad(r+'.seen');
  for(const f of forbidden)if(seen.includes(f))
   return{pass:false,verdict:'firewall-breach',role:r,saw:f};}
 if(roles.verifier?.isModel)return{pass:false,verdict:'verifier-is-model'};
 if(roles.author?.isHost)return{pass:false,verdict:'host-as-author'};
 if(!roles.author?.freshContext)return{pass:false,verdict:'author-not-fresh'};
 return{pass:true,verdict:'firewall-ok'};}

// 2. A check is a criterion only if stable on original AND notices
// its capability knocked out. Unstable/original-failing => invalid.
export function checkValidity({runsOnOriginal,knockoutNoticed,publicBehavior}){
 if(!Array.isArray(runsOnOriginal)||runsOnOriginal.length<2)bad('runs>=2');
 if(!publicBehavior)return{valid:false,verdict:'internal-only'};
 if(!runsOnOriginal.every(r=>r==='pass'))
  return{valid:false,verdict:'unstable-or-failing-on-original'};
 if(!knockoutNoticed)return{valid:false,verdict:'knockout-unnoticed'};
 return{valid:true,verdict:'frozen-criterion'};}

// 3. Outcome accounting: unrun/inconclusive is a gap never a pass;
// timeout where original passed is failure; removed scope excluded.
export function outcomeAccount(rows){
 let pass=0,regression=0,gap=0,out=0;
 for(const r of rows){switch(r){
  case'pass':pass++;break;case'regression':case'timeout':regression++;break;
  case'unrun':case'inconclusive':gap++;break;case'out-of-scope':out++;break;
  default:bad('outcome '+r);}}
 const denom=pass+regression+gap;
 return{pass,regression,gap,outOfScope:out,denom,
  deliverable:denom>0&&regression===0&&gap===0,
  verdict:gap>0?'gaps-visible':regression>0?'repair':'all-frozen-pass'};}

// 4. Pass binds to exact tested files: any later edit (even shrink)
// voids it; partial check run never counts for delivery; sentinel
// hidden cases misreported => run rejected.
export function deliveryGate({testedHash,currentHash,checksRun,checksTotal,
 sentinelOk=true}){
 fin(checksRun,'run');fin(checksTotal,'total');
 if(!sentinelOk)return{pass:false,verdict:'sentinel-rejected'};
 if(testedHash!==currentHash)return{pass:false,verdict:'edited-after-test'};
 if(checksRun<checksTotal)return{pass:false,verdict:'partial-run'};
 return{pass:true,verdict:'exact-files-deliverable'};}

// 5. Repair stops: bounded rounds, no-progress streak, restore
// fewest-failure version and re-verify in full, failures listed.
export function repairDecision({rounds,noProgressStreak,failures,
 maxRounds=6,maxStreak=3}){
 fin(rounds,'rounds');fin(failures,'failures');
 if(failures===0)return{stop:true,verdict:'all-pass-deliver'};
 if(rounds>=maxRounds)return{stop:true,verdict:'round-limit-restore-best'};
 if(noProgressStreak>=maxStreak)
  return{stop:true,verdict:'no-progress-restore-best'};
 return{stop:false,verdict:'repair-again'};}

// 6. Functionality before compression: scope fixed at submit, size
// target advisory; missed size never drops a capability; repair may
// grow code; once checks pass, stop shrinking.
export function scopeGate({scopeFixed,sizeTargetMet,capabilitiesDropped,
 allChecksPass,stillShrinking}){
 if(!scopeFixed)return{pass:false,verdict:'scope-moved'};
 if(capabilitiesDropped>0&&!sizeTargetMet)
  return{pass:false,verdict:'dropped-for-size'};
 if(allChecksPass&&stillShrinking)
  return{pass:false,verdict:'shrinking-after-pass'};
 return{pass:true,verdict:sizeTargetMet?'nano-delivered':
  'delivered-size-advisory-missed'};}

// 7. product=video acceptance mode selection: visual only if frames
// reach encoder as pictures and no space block; nondeterministic
// original => tolerance from its own jitter (3 renders).
export function acceptMode({requested='visual',framesAsPictures=true,
 hasSpace=false,deterministic=true}){
 if(requested==='exact')return{mode:'exact',reason:'requested'};
 if(!deterministic)return{mode:'tolerance',reason:'original-jitter'};
 if(!framesAsPictures)return{mode:'exact',reason:'no-picture-files'};
 if(hasSpace)return{mode:'exact',reason:'space-block'};
 return{mode:'visual',reason:'looks-same-bounds'};}

// Tolerance verdict: structure/timing/stable-frame diffs never
// tolerated; jitter-only excess gets one re-render, both out =>
// different. Pass probability note: outside half the time still
// passes 3/4 — declare it, do not hide.
export function toleranceVerdict({structuralDiff=false,stableFrameDiff=false,
 jitterMax,candidateDiff,secondDiff=null}){
 fin(jitterMax,'jitter');fin(candidateDiff,'diff');
 if(structuralDiff||stableFrameDiff)
  return{pass:false,verdict:'structural-never-tolerated',renders:1};
 if(candidateDiff<=jitterMax)return{pass:true,verdict:'within-jitter',renders:1};
 if(secondDiff===null)return{pass:false,verdict:'re-render-once',renders:1};
 fin(secondDiff,'second');
 return secondDiff<=jitterMax?{pass:true,verdict:'within-jitter',renders:2}
  :{pass:false,verdict:'different',renders:2};}

// 8. Hidden space: values no author sees; need >=8 undeclared values
// (4 per sample if more), samples 2..4, outputs name {value}.
export function spaceAudit({declared,totalValues,samples=2,outputsNameValue}){
 fin(declared,'declared');fin(totalValues,'total');fin(samples,'samples');
 const hidden=totalValues-declared;
 const need=Math.max(8,4*samples);
 if(samples<2||samples>4)return{pass:false,verdict:'samples-range'};
 if(hidden<need)return{pass:false,verdict:'hidden-pool-too-small',hidden,need};
 if(samples>1&&!outputsNameValue)
  return{pass:false,verdict:'outputs-must-name-value'};
 return{pass:true,verdict:'hidden-space-ok',hidden};}

// 9. Trace need-set: scope = files render actually read; unread
// files excluded but listed by directory; fallback all tracked.
export function needSet({tracked,read,traceAvailable=true}){
 if(!Array.isArray(tracked)||!Array.isArray(read))bad('arrays');
 if(!traceAvailable)return{keep:[...tracked],excluded:[],
  verdict:'trace-unavailable-all-tracked'};
 const readSet=new Set(read);
 const keep=tracked.filter(f=>readSet.has(f));
 const excluded=tracked.filter(f=>!readSet.has(f));
 const byDir={};for(const f of excluded){
  const d=f.includes('/')?f.slice(0,f.lastIndexOf('/')):'.';
  byDir[d]=(byDir[d]||0)+1;}
 return{keep,excluded,excludedByDir:byDir,verdict:'trace-need-set'};}

// 10. Synced divider comparison (rally page): both versions same t,
// divider clips mesh vs final of same frame; drift beyond half a
// frame invalidates the comparison, not just looks off.
export function dividerSync({tA,tB,fps,divider,meshSameFrame=true}){
 fin(tA,'tA');fin(tB,'tB');fin(fps,'fps');fin(divider,'divider');
 if(fps<=0)bad('fps>0');if(divider<0||divider>1)bad('divider 0..1');
 const driftFrames=Math.abs(tA-tB)*fps;
 if(driftFrames>0.5)return{pass:false,verdict:'versions-out-of-sync',
  driftFrames};
 if(!meshSameFrame)return{pass:false,verdict:'mesh-not-same-frame',
  driftFrames};
 return{pass:true,verdict:'synced-divider-ok',driftFrames,
  meshShare:divider,finalShare:1-divider};}

// 11. Nano lean order: skip unrequested, reuse project, built-ins,
// installed, then minimal new; never cut types/licenses/trust-boundary
// checks (coding) or picture/sound quality & brief items (video).
export const REUSE_ORDER=['skip-unrequested','reuse-project','built-in',
 'installed-package','minimal-new'];
export function leanAudit({chosen,available,cut=[]}){
 const ci=REUSE_ORDER.indexOf(chosen);if(ci<0)bad('chosen');
 for(const a of available){const ai=REUSE_ORDER.indexOf(a);
  if(ai>=0&&ai<ci)return{pass:false,verdict:'skipped-cheaper-reuse',a};}
 const never=['types','license','trust-boundary-check',
  'picture-quality','sound-quality','brief-item'];
 for(const c of cut)if(never.includes(c))
  return{pass:false,verdict:'never-cut',c};
 return{pass:true,verdict:'lean-ok'};}
