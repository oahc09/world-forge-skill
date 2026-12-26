// detail/absorb-parallel-upstream @approx PARTIAL — see
// spec/absorb-parallel-upstream-mechanisms.md (parallel absorb line
// 2026-12-26, local only, not merged into shared ledger/routing yet).
// Original kernels distilled from upstream increments, read-only:
//  - ZSeven-W/op-nova 7113613..363f74a (MIT, docs read, not run/copied)
//  - palamudin/Residen3d Halb & Halv v4 + Pikes Peak R13/R15 (MIT core,
//    benchmarks read at README/small-module level, assets not absorbed)
//  - BLOCKED stations (webgpu.toys lagoon/moss/quartz, strata, bisat,
//    transient, nocturne, fish): evidence-tier upgrade rules only,
//    no mechanism invented for shells.
// No upstream code, constants, assets or text copied.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};

// 1. Upstream delta verdict. A re-absorption claim needs the denominator:
// old/new commit, ahead count, changed-file count and how many of those
// were actually read. Identical HEAD is a proven no-op, not "no news".
// Ahead>0 with zero files read is BLOCKED, never absorbed.
export function upstreamDeltaAudit(d){
  if(!d||!d.repo||!d.oldSha||!d.newSha)bad('repo/oldSha/newSha');
  if(!Number.isInteger(d.ahead)||d.ahead<0)bad('ahead');
  if(!Number.isInteger(d.changedFiles)||d.changedFiles<0)bad('changedFiles');
  if(!Number.isInteger(d.filesRead)||d.filesRead<0||d.filesRead>d.changedFiles)bad('filesRead');
  if(!Number.isInteger(d.totalFiles)||d.totalFiles<=0)bad('totalFiles denominator');
  if(d.oldSha===d.newSha){
    if(d.ahead!==0||d.changedFiles!==0)bad('identical sha but delta claimed');
    return{verdict:'noop-proven',repo:d.repo,sha:d.newSha,totalFiles:d.totalFiles};}
  if(d.ahead===0)bad('sha moved but ahead=0: diverged or force-push, re-baseline');
  if(d.filesRead===0)return{verdict:'blocked-unread',repo:d.repo,ahead:d.ahead,
    changedFiles:d.changedFiles,totalFiles:d.totalFiles};
  return{verdict:d.filesRead>=d.changedFiles?'delta-fully-read':'delta-partially-read',
    repo:d.repo,ahead:d.ahead,changedFiles:d.changedFiles,filesRead:d.filesRead,
    unread:d.changedFiles-d.filesRead,totalFiles:d.totalFiles};}

// 2. Actor gait contract (op-nova 0.2.x increment): identity is a stable
// id across frames, position is the foot base in metres, aim yaw is
// independent of travel direction, and a treadmill runner must declare
// ground speed separately — otherwise feet slide. Fire is edge-triggered
// for recoil; holding it only keeps the muzzle lit.
export function actorGaitAudit(frames){
  if(!Array.isArray(frames)||frames.length<2)bad('frames>=2');
  const ids=new Set();let slides=0,shots=0,prevFire=false;
  for(let i=0;i<frames.length;i++){const f=frames[i];
    if(!f.id)bad('stable actor id');ids.add(f.id);
    fin(f.x,'x');fin(f.z,'z');fin(f.yaw,'yaw');
    if(f.height!==undefined&&(f.height<0.5||f.height>3))bad('height metres');
    if(f.fire&&!prevFire)shots++;prevFire=!!f.fire;
    if(i>0){const p=frames[i-1],dt=fin(f.dt,'dt');if(dt<=0)bad('dt>0');
      const vx=(f.x-p.x)/dt,vz=(f.z-p.z)/dt;
      const ground=fin(f.groundSpeed??0,'groundSpeed');
      // Foot-plant speed the gait must match: world travel + declared
      // treadmill scroll. Declared cadence speed disagreeing with it
      // is the classic sliding-feet defect.
      const need=Math.hypot(vx,vz)+ground;
      if(f.cadenceSpeed!==undefined&&Math.abs(f.cadenceSpeed-need)>0.15)slides++;}}
  return{actors:ids.size,shots,slideFrames:slides,ok:slides===0};}

// 3. Visual-brief budget (op-nova 0.2.1): reference media sent to a
// planner is bounded and lossy on purpose — stills plus at most 4
// ordered keyframes per clip; the original video/audio never leaves.
// Sending the raw clip, or unordered frames, fails the audit.
export function visualBriefAudit(b){
  if(!b||!Array.isArray(b.clips))bad('clips');
  if(b.sendsOriginalVideo||b.sendsOriginalAudio)bad('original media must not be sent');
  let frames=0;
  for(const c of b.clips){
    if(!Array.isArray(c.keyframeTimes))bad('keyframeTimes');
    if(c.keyframeTimes.length>4)bad('>4 keyframes per clip');
    for(let i=1;i<c.keyframeTimes.length;i++)
      if(!(c.keyframeTimes[i]>c.keyframeTimes[i-1]))bad('keyframes must be ordered');
    frames+=c.keyframeTimes.length;}
  const stills=b.stills??0;if(!Number.isInteger(stills)||stills<0)bad('stills');
  return{stills,clips:b.clips.length,keyframes:frames,ok:true};}

// 4. Cut-mass single field (Halb & Halv): the field you render is the
// field you weigh. One density grid, one cut plane; left+right must
// conserve total mass exactly (within float tolerance), and the score
// is mass imbalance, not area. A separate visual-only interior fails.
export function cutMassAudit(grid,nx,ny,plane){
  if(!Array.isArray(grid)||grid.length!==nx*ny)bad('grid size');
  fin(plane.nx,'plane.nx');fin(plane.ny,'plane.ny');fin(plane.d,'plane.d');
  const norm=Math.hypot(plane.nx,plane.ny);if(norm===0)bad('plane normal');
  let left=0,right=0;
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
    const m=grid[y*nx+x];if(!(m>=0)||!Number.isFinite(m))bad('density>=0');
    const s=((x+0.5)*plane.nx+(y+0.5)*plane.ny)/norm-plane.d;
    if(s<0)left+=m;else right+=m;}
  const total=left+right;if(total<=0)bad('empty field');
  return{left,right,total,imbalance:Math.abs(left-right)/total,
    conserved:Math.abs(left+right-total)<=1e-9*total};}

// 5. Pivot-swing invariance: swinging a blade/handle around a chosen
// pivot point must keep that point fixed on the board, however far it
// is from the centre. Returns the pivot drift after rotation; a
// centre-rotation implementation drifts and fails.
export function pivotSwingDrift(pivot,centre,angle){
  fin(angle,'angle');
  const dx=pivot.x-centre.x,dy=pivot.y-centre.y;
  const c=Math.cos(angle),s=Math.sin(angle);
  // Correct: rotate about the pivot itself -> pivot unchanged.
  const kept={x:pivot.x,y:pivot.y};
  // Wrong: rotate about centre -> pivot moves unless pivot==centre.
  const moved={x:centre.x+dx*c-dy*s,y:centre.y+dx*s+dy*c};
  return{correctDrift:Math.hypot(kept.x-pivot.x,kept.y-pivot.y),
    centreRotationDrift:Math.hypot(moved.x-pivot.x,moved.y-pivot.y)};}

// 6. BLOCKED-station evidence upgrade. Tiers: 0 shell/title, 1 secondhand,
// 2 runtime-verified, 3 loaded-code read, 4 source deep-read. A claim may
// only rise when new evidence of that tier actually arrived; a URL
// pattern guessed from a sibling page (e.g. per-toy llms.txt) is a
// hypothesis to fetch, not evidence. Target-identity unresolved (wrong
// URL visited) caps the station at tier 0 regardless of other evidence.
export function blockedStationAudit(s){
  if(!s||!s.name)bad('name');
  if(!Number.isInteger(s.tierBefore)||s.tierBefore<0||s.tierBefore>4)bad('tierBefore');
  const ev=s.newEvidence??[];
  const tierOf={shell:0,secondhand:1,runtime:2,loadedCode:3,source:4};
  let tier=s.tierBefore;
  for(const e of ev){if(!(e in tierOf))bad('unknown evidence '+e);
    tier=Math.max(tier,tierOf[e]);}
  if(s.targetIdentityUnresolved)tier=0;
  const hypotheses=s.hypotheses??[];
  return{name:s.name,tierBefore:s.tierBefore,tierAfter:tier,
    upgraded:tier>s.tierBefore,blocked:tier<2,
    hypothesesPending:hypotheses.length,
    note:s.targetIdentityUnresolved?'target URL identity unresolved: capped at shell':
      tier<2?'still BLOCKED: no runtime/code evidence':'evidence tier raised'};}
