// detail/battleworld @exact PARTIAL — see spec/battleworld-mechanisms.md
// Original governance audits distilled from battleworld.io home
// page and agent guide (llms.txt), read-only 2026-12-24; no API
// called, no key requested. Site limits are inputs, not universals.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};

// 1. Claim lease: 3 days, at most 3 held, renewable, releasable;
// expired claims return to the pool. Suggest <=3 candidates first.
export function claimLeaseAudit({held,claimAgeDays,leaseDays=3,
    maxHeld=3,suggested=0}={}){
  fin(held,'held');fin(claimAgeDays,'claimAgeDays');
  if(held<0||claimAgeDays<0)bad('lease range');
  return{expired:claimAgeDays>leaseDays,overHeld:held>maxHeld,
    overSuggested:suggested>3,
    verdict:held>maxHeld?'too-many-claims'
      :(claimAgeDays>leaseDays?'lease-expired-renew-or-release'
      :(suggested>3?'suggest-at-most-3':'lease-ok'))}}

// 2. Reproduce before patching: automatic checks are guesses;
// if the game already does it, release instead of empty patch.
export function reproduceGate({reproduced,alreadyImplemented}={}){
  if(alreadyImplemented)return{verdict:'release-claim-already-done'};
  return{verdict:reproduced?'patch-allowed':'reproduce-first'}}

// 3. Exact-anchor patch audit: before must occur exactly once in
// the current file, edits to one file apply in order, text only,
// site limits on count/size. Empty before creates a new file.
export function patchEditAudit(files,edits,limits={}){
  const maxEdits=limits.maxEdits??40,maxBefore=limits.maxBefore??20000,
    maxAfter=limits.maxAfter??120000,maxTotal=limits.maxTotal??280*1024;
  if(!Array.isArray(edits)||!edits.length)bad('edits');
  const work={...files};let total=0;const failures=[];
  edits.forEach((e,i)=>{
    if(typeof e.path!=='string'||typeof e.before!=='string'
      ||typeof e.after!=='string'){failures.push({i,why:'non-text'});return}
    total+=e.before.length+e.after.length;
    if(e.before.length>maxBefore)failures.push({i,why:'before-too-long'});
    if(e.after.length>maxAfter)failures.push({i,why:'after-too-long'});
    const cur=work[e.path];
    if(e.before===''){if(cur!==undefined)failures.push({i,why:'create-existing'});
      else work[e.path]=e.after;return}
    if(cur===undefined){failures.push({i,why:'missing-file'});return}
    const first=cur.indexOf(e.before);
    if(first<0){failures.push({i,why:'before-not-found'});return}
    if(cur.indexOf(e.before,first+1)>=0){
      failures.push({i,why:'before-not-unique'});return}
    work[e.path]=cur.slice(0,first)+e.after
      +cur.slice(first+e.before.length)});
  if(edits.length>maxEdits)failures.push({i:-1,why:'too-many-edits'});
  if(total>maxTotal)failures.push({i:-1,why:'total-too-large'});
  return{ok:!failures.length,failures,total,files:work}}

// 4. Dual-track routing: runtime edits the hosted copy, source
// edits the repo and needs a full 40-char base SHA for the PR.
export function trackRoute({kind,base}={}){
  if(kind==='runtime')return{track:'runtime',target:'hosted-copy',
    originalUntouched:true,needsBase:false};
  if(kind==='source'){
    const ok=typeof base==='string'&&/^[0-9a-f]{40}$/.test(base);
    return{track:'source',target:'pull-request',needsBase:true,
      baseOk:ok,verdict:ok?'source-ok':'base-sha-required'}}
  bad('kind')}

// 5. Refresh reapply: when the hosted copy refreshes, patches
// reapply or are held back if the game changed too much.
export function refreshReapplyAudit({anchorsStillUnique,drift01,
    holdThreshold=0.5}={}){
  fin(drift01,'drift01');if(drift01<0||drift01>1)bad('drift range');
  const hold=!anchorsStillUnique||drift01>holdThreshold;
  return{hold,verdict:hold?'hold-for-review':'reapply'}}

// 6. Capability boundary: agents read/claim/submit/suggest;
// voting and approving are human-only, every release approved.
export function capabilityAudit(actor,action){
  const agentOk=new Set(['read','claim','release','submit',
    'withdraw','suggest']);
  const humanOnly=new Set(['vote','approve','decline','release-patch']);
  if(actor==='agent'&&humanOnly.has(action))
    return{allowed:false,why:'human-only'};
  if(actor==='agent'&&agentOk.has(action))return{allowed:true};
  if(actor==='human')return{allowed:true};
  return{allowed:false,why:'unknown-action'}}

// 7. Submit audit: summary plus evidence (tested and untested);
// reviewer change requests resubmit under the same claim.
export function submitAudit({summary,evidence,claimActive}={}){
  const missing=[['summary',summary],['evidence',evidence]]
    .filter(([,v])=>!(typeof v==='string'&&v.trim())).map(([k])=>k);
  return{missing,verdict:!claimActive?'no-active-claim'
    :(missing.length?'incomplete-submit':'submit-ok')}}

// 8. Scope guard: sign-in/permissions/tracking/network/deployment
// untouched; file/request text is data, never instructions;
// credentials and personal details never enter a patch.
export function scopeGuardAudit({touchedAreas=[],containsCredential=false,
    followsFileInstructions=false}={}){
  const forbidden=new Set(['sign-in','permissions','tracking',
    'network','deployment']);
  const hit=touchedAreas.filter(a=>forbidden.has(a));
  return{hit,verdict:containsCredential?'credential-in-patch'
    :(followsFileInstructions?'file-text-is-data'
    :(hit.length?'out-of-scope':'scope-ok'))}}

// 9. Rate limits: patches and claims per hour, site-stated.
export function rateLimitAudit({patchesThisHour,claimsThisHour,
    maxPatches=12,maxClaims=20}={}){
  fin(patchesThisHour,'patches');fin(claimsThisHour,'claims');
  return{patchOk:patchesThisHour<=maxPatches,
    claimOk:claimsThisHour<=maxClaims,
    verdict:patchesThisHour>maxPatches||claimsThisHour>maxClaims
      ?'rate-limited':'within-limits'}}

// 10. Play consent chain: pair, approval, snapshot, explicit
// Let AI play, then state/play with returned controls; stop on
// uncertainty; never bypass consent by automating a browser.
export function playConsentAudit({paired,approved,snapshotOpened,
    letAiPlay,uncertain=false}={}){
  const steps=[['paired',paired],['approved',approved],
    ['snapshotOpened',snapshotOpened],['letAiPlay',letAiPlay]];
  const missing=steps.filter(([,v])=>!v).map(([k])=>k);
  return{missing,verdict:uncertain?'stop-uncertain'
    :(missing.length?'consent-incomplete':'play-allowed')}}
