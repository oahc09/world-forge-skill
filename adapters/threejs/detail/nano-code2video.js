// detail/nano-code2video @approx PARTIAL — see spec/nano-code2video-mechanisms.md
// NVlabs/nanolize nano-code2video (Apache-2.0, read-only deep dive,
// 1159 files tiered read): ballot receipts, identical-pair skip,
// judge calibration, finding ledger, planned-QC explanation,
// protected values, waiting!=failure, spare-question proof,
// cost scaling, cold-read brief contract, off-identical, deep-dive
// denominator rule. Original code; thresholds author-calibrated.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};

// 0. Deep-dive rule: denominator first, every directory read in
// tiers, unread declared with reason; surface read never reported
// as absorption.
export function deepDiveAudit({totalFiles,tiers,skipped=[]}){
 if(!(totalFiles>0))bad('totalFiles');
 let accounted=0;for(const t of tiers){if(!(t.files>=0))bad('tier.files');
  if(!['full','targeted','scan','unread'].includes(t.level))bad('level');
  accounted+=t.files;}
 if(accounted!==totalFiles)return{pass:false,verdict:'denominator-mismatch',
  accounted,totalFiles};
 for(const s of skipped)if(!s.reason)return{pass:false,
  verdict:'skip-without-reason',s};
 const full=tiers.filter(t=>t.level==='full')
  .reduce((a,t)=>a+t.files,0);
 return{pass:true,verdict:'deep-dive-accounted',fullShare:full/totalFiles,
  claimFullRead:full===totalFiles};}

// 1. Ballot counts only with receipt proving images seen; wording
// never voids. Near-identical pair is not asked (tie, incumbent
// stays); control twins recorded, never decide.
export function ballotAudit({meanDiff,maxDiff,receiptMatch,answerMatch,
 control=false}){
 fin(meanDiff,'meanDiff');fin(maxDiff,'maxDiff');
 if(meanDiff<0.10&&maxDiff<=2)return{ask:false,verdict:'identical-tie',
  countsAsAnswered:true,countsAsSide:false};
 if(!receiptMatch||!answerMatch)return{ask:true,verdict:'ballot-void',
  countsAsAnswered:false};
 if(control)return{ask:true,verdict:'control-recorded',decides:false};
 return{ask:true,verdict:'ballot-counts',countsAsAnswered:true,
  countsAsSide:true};}

// 2. Judge family must ace photo/render calibration (>=3+3) or is
// disabled whole; verdict needs all qualified families, absence
// is disagreement.
export function judgeCalibration(families){
 for(const f of families){if(f.photos<3||f.renders<3)
   return{pass:false,verdict:'calibration-too-small',family:f.name};
  if(f.errors>0)return{pass:false,verdict:'family-disabled',
   family:f.name};}
 const votes=families.map(f=>f.vote);
 if(votes.some(v=>v==null))return{pass:false,verdict:'unseen-absence'};
 if(new Set(votes).size>1)return{pass:false,verdict:'unseen-disagree'};
 return{pass:true,verdict:'calibrated-unanimous',vote:votes[0]};}

// 3. Not-observed is a first-class state: not pass/fail/tie, never
// a basis for decision.
export function lookedState({seen,total}){
 if(!(total>0)||seen<0||seen>total)bad('coverage');
 if(seen===0)return{state:'not-observed',decidable:false};
 if(seen<total)return{state:'partial',decidable:false,
  coverage:seen/total};
 return{state:'complete',decidable:true,coverage:1};}

// 4. Finding ledger: no open at scene end; late findings are left;
// unreadable ledger refuses write (never empty-overwrite).
export const FINDING_STATES=['open','note','repair','dismissed',
 'explained','left'];
export function findingLedger(findings,{sceneEnded=false,
 ledgerReadable=true}={}){
 if(!ledgerReadable)return{pass:false,verdict:'ledger-unreadable-refuse'};
 for(const f of findings){if(!FINDING_STATES.includes(f.state))
   bad('state');
  if(f.state==='dismissed'&&!f.reason)return{pass:false,
   verdict:'dismissed-without-reason',id:f.id};
  if(sceneEnded&&f.state==='open')return{pass:false,
   verdict:'open-at-scene-end',id:f.id};}
 return{pass:true,verdict:'ledger-closed'};}
// Repair regression must clear judge noise: >=2 fewer passes AND
// >=2 more rejects; unanswered never constitutes regression.
export function closureDrop({passBefore,passAfter,rejectBefore,
 rejectAfter,elementGone=false}){
 if(elementGone)return{regression:true,verdict:'element-gone'};
 const dp=passBefore-passAfter,dr=rejectAfter-rejectBefore;
 return{regression:dp>=2&&dr>=2,dp,dr,
  verdict:dp>=2&&dr>=2?'regression-beyond-noise':'within-judge-noise'};}

// 5. Planned moment explains one finding per kind; data-log events
// explain nothing; cut explains sound change, not disappearance.
export function qcExplain(findings,planned){
 const used=new Set();const out=[];
 for(const f of findings){let explained=false;
  for(let i=0;i<planned.length;i++){const p=planned[i];
   if(p.source==='data')continue;
   if(p.shows!==f.kind)continue;
   if(Math.abs(p.frame-f.frame)>(p.slack??2))continue;
   const key=i+':'+f.kind;if(used.has(key))continue;
   if(f.kind==='silence'&&p.shows==='cut')continue;
   used.add(key);explained=true;break;}
  out.push({id:f.id,explained});}
 return out;}

// 6. Protected values unlock only via first-line machine token;
// body text never unlocks. Keep guard: both count and area below
// 0.8 (round2) / 0.9 (fix) rejects.
export function protectedAudit({noteFirstLine,changed,protectedGroups}){
 const m=/^unlock:\s*(.+)$/.exec(noteFirstLine||'');
 const unlocked=m?m[1].split(',').map(s=>s.trim()):[];
 for(const c of changed)if(protectedGroups.includes(c)
   &&!unlocked.includes(c))return{pass:false,
   verdict:'protected-changed',group:c};
 return{pass:true,verdict:'protected-ok',unlocked};}
export function keepGuard({countRatio,areaRatio,kind='round2'}){
 const floor=kind==='fix'?0.9:0.8;
 const reject=kind==='fix'?countRatio<floor
  :(countRatio<floor&&areaRatio<floor);
 return{keep:!reject,floor,
  verdict:reject?'emptied-reject':'keep-ok'};}

// 7. Waiting is not failure: exit 2 blocked (resumable, wait not
// timed), 1 failed, 78 wrong version writes nothing.
export function waitingState({exitCode,blocked,resumed=false}){
 if(exitCode===78)return{state:'wrong-version',writes:false};
 if(exitCode===2){if(!blocked?.stage||!blocked?.reason
   ||!blocked?.recovery?.length)bad('blocked fields');
  return{state:'waiting',failed:false,waitCounts:false,
   since:blocked.since,recovery:blocked.recovery};}
 if(exitCode===1)return{state:'failed',failed:true};
 if(exitCode===0)return{state:resumed?'resumed-done':'done'};
 bad('exitCode');}

// 8. Spare question only with exhaustive proof no answer changes
// the outcome; silent seats and identical ties never make a quorum.
export function spareAudit({outcomesByAnswer,asked,answered,
 identicalTies=0}){
 const outcomes=new Set(Object.values(outcomesByAnswer));
 const moot=outcomes.size===1;
 if(moot)return{ask:false,verdict:'moot-proven',outcome:[...outcomes][0]};
 if(asked>0&&answered===0)return{ask:true,verdict:'no-ballot-wait',
  identicalTies};
 return{ask:true,verdict:'must-ask'};}
// Election order: density gate first unless frame_first declared.
export function electionGate({moreVotes,detailVotes,totalVotes,
 frameFirst=false,authors}){
 if(authors<2)return{verdict:'not-an-election'};
 if(frameFirst)return{verdict:'frame-first-detail-tiebreak'};
 if(totalVotes>=4&&moreVotes/totalVotes>=0.7
  &&detailVotes/totalVotes>=0.7)return{verdict:'density-gate-wins'};
 return{verdict:'fallthrough-frame-views-motion'};}

// 9. Estimate scales by grows-with factor; unmeasured steps are
// allowance, declared; kept+void must equal total usage.
export function estimateScale(roles){
 let total=0;const lines=[];
 for(const r of roles){fin(r.base,'base');fin(r.factor,'factor');
  const v=r.base*r.factor;total+=v;
  lines.push({role:r.role,value:v,growsWith:r.growsWith,
   measured:r.measured!==false});}
 return{total,lines,
  unmeasured:lines.filter(l=>!l.measured).map(l=>l.role),
  verdict:'decision-number-not-prediction'};}
export function usageAccount({kept,voided,total}){
 if(kept+voided!==total)return{pass:false,verdict:'usage-mismatch'};
 return{pass:true,verdict:'usage-split',voidShare:total?voided/total:0};}

// 10. Brief contract: moving things per shot scale each owned,
// disorder classes counted; every picture part has an owner.
export function briefAudit({scale,moves,disorderClasses,owners,
 parts}){
 const need={wide:5,mid:4,close:3}[scale];if(!need)bad('scale');
 if(moves.length<need)return{pass:false,verdict:'too-still',need};
 if(moves.some(m=>!m.owner||!m.visible))return{pass:false,
  verdict:'move-unowned-or-invisible'};
 if(disorderClasses<8)return{pass:false,verdict:'disorder-too-thin'};
 for(const p of parts)if(!owners.includes(p))return{pass:false,
  verdict:'part-unowned',part:p};
 return{pass:true,verdict:'brief-contract-ok'};}

// 11. Off must be byte-identical; exemptions named exactly;
// release allowlist narrow with reason, unused entries named.
export function offIdentical({onHash,offHash,baselineHash}){
 return{pass:offHash===baselineHash,
  verdict:offHash===baselineHash?'off-byte-identical':'off-leaks',
  changedWhenOn:onHash!==baselineHash};}
export function acceptOff({missing,accepted}){
 for(const a of accepted)if(!missing.includes(a))
  return{pass:false,verdict:'exemption-unknown-name',name:a};
 const unaccepted=missing.filter(m=>!accepted.includes(m));
 return{pass:unaccepted.length===0,unaccepted,
  verdict:unaccepted.length?'check-off-unaccepted':'exemptions-named'};}
export function releaseAllow(entries,usedIds){
 for(const e of entries){if(!e.reason)return{pass:false,
   verdict:'allow-without-reason',id:e.id};
  if(!e.match&&!e.sha256&&!e.maxSize)return{pass:false,
   verdict:'allow-too-wide',id:e.id};}
 return{pass:true,verdict:'allow-narrow',
  unused:entries.filter(e=>!usedIds.includes(e.id)).map(e=>e.id)};}
