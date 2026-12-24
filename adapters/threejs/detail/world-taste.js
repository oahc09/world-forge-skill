// detail/world-taste @approx PARTIAL — see spec/world-taste-mechanisms.md
// Taste-process accounts (original): dials, per-camera references,
// fixed-camera check flags, slop audit, two-round rule, ship proof.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp01=x=>Math.min(1,Math.max(0,x));

// Three user-facing dials 1..10 with defaults; plain words move them,
// every system re-reads them. Mapping is monotonic budget guidance,
// not a quality claim: density buys instances, life buys movers,
// realism buys material/light fidelity spend.
export function dials({realism=6,density=7,life=6}={}){
  for(const [n,v] of Object.entries({realism,density,life}))
    if(!Number.isInteger(v)||v<1||v>10)bad(n+' dial 1..10');
  return {realism,density,life,
    instanceScale:0.35+0.13*density, moverScale:0.2+0.16*life,
    materialTier:realism<=3?'flat':realism<=7?'stylized-pbr':'photo-pbr',
    postAllowed:realism>=4?['tonemap','bloom-lights','fog']:['tonemap','fog']};
}
// One art direction per world; a day/night cycle is one direction
// per phase, never a blend. Night-only needs a day counterpart
// unless the brief itself is night (declared). Signature detail and
// the kills-it list are mandatory fields, numbers are start points.
export function directionAudit(dirs,{nightBrief=false}={}){
  if(!Array.isArray(dirs)||!dirs.length)bad('dirs');
  const issues=[];
  const phases=new Set();
  for(const d of dirs){
    if(!d.name||!d.signature||!d.killsIt?.length)issues.push('incomplete:'+(d.name||'?'));
    if(phases.has(d.phase))issues.push('blend:'+d.phase);
    phases.add(d.phase);
    for(const k of ['sunElev','exposure'])if(d[k]!=null)fin(d[k],k);
  }
  if([...phases].every(p=>p==='night')&&!nightBrief)issues.push('night-only-no-day');
  return {ok:!issues.length,issues};
}
// References are per camera, not one mood board: 2-3 real images per
// planned shot, credited, licensed, never shipped; observations
// carry numbers (sampled colour / ratio / proportion) as targets.
export function refPlanAudit(cameras,refs){
  if(!cameras?.length)bad('cameras');
  const issues=[];
  for(const cam of cameras){
    const mine=refs.filter(r=>r.camera===cam);
    if(mine.length<2||mine.length>3)issues.push(`refs:${cam}=${mine.length}`);
    for(const r of mine){
      if(!r.credit||!r.license||!r.source)issues.push('credit:'+cam);
      if(r.ship)issues.push('ref-ships:'+cam);
      if(!r.observations?.some(o=>/\d/.test(o)))issues.push('no-numeric-observation:'+cam);
    }
  }
  return {ok:!issues.length,issues,total:refs.length};
}
// Fixed-camera check plan: hero/wide/ground/away (+motion when
// anything moves), hud hidden, slow-motion strip wired only when a
// time scale exists, each run a fresh folder (never overwrite).
export function checkPlan({moves=false,hasTimeScale=false}={}){
  const cameras=['hero','wide','ground','away',...(moves?['motion']:[])];
  return {cameras,hud:0,slowmo:moves&&hasTimeScale?0.25:null,
    freshRunFolder:true,refsBelowShots:true,
    proof:['contact-sheet','hero-vs-ref',...(moves?['slowmo-strip']:[]),'remaining-diffs']};
}
// Metric flags split must-fix (broken render) from look-at (taste
// risk). Numbers catch broken; eyes catch slop — a clean report
// never certifies taste.
export function checkFlags(m){
  const hard=[],warn=[];
  if(m.blank||m.noCanvas||m.crashed)hard.push('broken-render');
  if(m.cameraSwitchFailed)hard.push('stale-camera-shot');
  if(m.flatBottomThird)hard.push('camera-under-terrain-or-no-ground');
  if(m.resolutionRatio!=null&&m.resolutionRatio<0.99)warn.push('below-display-resolution');
  if(m.greenHueSpread!=null&&m.greenHueSpread<0.02&&m.foliageShare>0.15)warn.push('one-uniform-green');
  if(m.saturation!=null&&m.refSaturation!=null&&Math.abs(m.saturation-m.refSaturation)>0.18)warn.push('saturation-off-reference');
  if(m.contrast!=null&&m.contrast<0.08)warn.push('flat-lighting');
  if(m.blownShare>0.05)warn.push('blown-whites');
  if(m.crushedShare>0.25)warn.push('crushed-blacks');
  if(m.slowmoDelta!=null&&m.slowmoDelta<1e-4)warn.push('slowmo-frozen-or-unwired');
  if(m.fps!=null&&!m.softwareRenderer&&m.fps<30)warn.push('low-fps-real-gpu');
  return {hard,warn,verdict:hard.length?'must-fix':warn.length?'look-at':'no-auto-flags-judge-by-eye'};
}
// Slop list as a named audit: any hit = system not done. Categories
// stay separate; a light hit is not averaged away by clean motion.
export const SLOP={
  light:['flat-even-light','grey-black-shadows','godrays-ignore-sun','bloom-non-lights','ambient-wash-fix'],
  color:['one-green','saturation-everywhere','no-aerial-perspective','ground-mismatch-growth'],
  surface:['visible-texture-repeat','plastic-water','black-trunks-alpha','uniform-roughness'],
  placement:['floating-or-sunk','grid-spacing','uniform-scale','empty-foreground','grass-underwater-hard-edge'],
  motion:['foot-slide','rider-sticker','frozen-or-synced-sway','slowmo-falls-apart'],
  frame:['camera-too-high-far','hud-in-shot','low-res-jagged']};
export function slopAudit(hits){
  const byCat={};let total=0;
  for(const [cat,list] of Object.entries(SLOP)){
    byCat[cat]=list.filter(h=>hits.includes(h));total+=byCat[cat].length;
  }
  const unknown=hits.filter(h=>!Object.values(SLOP).flat().includes(h));
  return {done:total===0&&!unknown.length,total,byCat,unknown};
}
// Two fix rounds per system, then change approach — a third tweak
// round on the same technique is budget burn, declared as such.
export function roundDecision({rounds,failing}){
  if(!Number.isInteger(rounds)||rounds<0)bad('rounds');
  if(!failing)return 'done';
  return rounds>=2?'change-approach':'fix-biggest-difference';
}
// Motion accounts: planted foot speed must match body speed
// (speed = stride x cycles/s), rider parented to hips/spine not
// root, idle never frozen, slope alignment partial (~half).
export function motionAudit({speed,stride,cyclesPerSec,riderParent,idleAmp,slopeAlign}){
  fin(speed,'speed');fin(stride,'stride');fin(cyclesPerSec,'cycles');
  const expected=stride*cyclesPerSec;
  const slide=speed===0?0:Math.abs(speed-expected)/Math.max(speed,expected);
  const issues=[];
  if(slide>0.1)issues.push('foot-slide');
  if(riderParent&&!['hips','spine','saddle'].includes(riderParent))issues.push('rider-sticker');
  if(idleAmp!=null&&idleAmp<=0)issues.push('frozen-idle');
  if(slopeAlign!=null&&(slopeAlign<0.3||slopeAlign>0.8))issues.push('slope-align-not-partial');
  return {ok:!issues.length,issues,slide,expectedSpeed:expected};
}
// Ship proof: contact sheet clean, hero next to reference, slowmo
// strip if it moves, remaining differences named with reasons,
// recording opens on hero within the first second, hud/cam params
// built in from the start.
export function shipProof(p){
  const missing=[];
  if(!p.contactSheetClean)missing.push('contact-sheet');
  if(!p.heroVsRef)missing.push('hero-vs-ref');
  if(p.moves&&!p.slowmoStrip)missing.push('slowmo-strip');
  if(!p.remainingDiffs)missing.push('remaining-diffs');
  if(!(p.heroAtSec<=1))missing.push('hero-not-first-second');
  if(!p.hudParam||!p.camParam)missing.push('hud-cam-params-not-built-in');
  return {ok:!missing.length,missing};
}
export {clamp01};
