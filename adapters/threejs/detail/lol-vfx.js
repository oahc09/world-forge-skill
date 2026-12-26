// detail/lol-vfx @approx PARTIAL — see spec/lol-vfx-mechanisms.md
// Original gameplay-readability audits distilled from the LoL VFX
// style guide reader (read-only text 2026-12-24; guide © Riot,
// no text/art/palette values copied, demos not verified).
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const CH=['valueRange','saturation','opacity','edgeSharpness','size','motion'];

// 1. Primary carries gameplay info, secondary only theme. Separation
// must hold across several channels, not colour alone.
export function primarySecondaryAudit(primary={},secondary={},
  {margin=0.08,minChannels=3}={}){
  let wins=0,losses=0;const per={};
  for(const c of CH){const p=fin(primary[c]??0,c),s=fin(secondary[c]??0,c);
    per[c]=p-s;if(p-s>margin)wins++;else if(s-p>margin)losses++}
  return{wins,losses,per,verdict:wins>=minChannels&&losses===0?'ok':
    losses>0?'fail-secondary-competes':'fail-weak-separation'}}
// 2. Visual extent must equal gameplay hitbox; AoE hint ground-projected.
export function hitboxAlignment({visual,gameplay,tolerance=0.1,
  aoe=false,groundProjected=false}={}){
  fin(visual,'visual');fin(gameplay,'gameplay');
  if(visual<=0||gameplay<=0)bad('extent');
  const ratio=visual/gameplay;
  const aligned=Math.abs(ratio-1)<=tolerance;
  return{ratio,aligned,verdict:!aligned?(ratio<1?'fail-visual-understates':
    'fail-visual-overstates'):aoe&&!groundProjected?'fail-hint-not-grounded':'ok'}}
// 3. Prominence must grow with gameplay importance tier (0 ambient ..
// 5 ultimate). Composite of size/valueRange/saturation/opacity.
export function prominence(e={}){
  return CH.slice(0,3).concat('size')
    .reduce((a,c)=>a+fin(e[c]??0,c),0)/4}
export function importanceAudit(effects=[]){
  if(effects.length<2)bad('effects');
  const rows=effects.map(e=>({tier:fin(e.tier,'tier'),p:prominence(e)}))
    .sort((a,b)=>a.tier-b.tier);
  let inversions=0;
  for(let i=1;i<rows.length;i++)
    if(rows[i].tier>rows[i-1].tier&&rows[i].p<=rows[i-1].p)inversions++;
  return{rows,inversions,verdict:inversions?'fail-tier-inversion':'ok'}}
// 4. Value/saturation budget bands: scene dark/desat, character mid,
// vfx widest span, ui bright/saturated. Extremes 0/1 confuse layers.
export function valueSatBudget({vfx={},character={},scene={},ui={}}={}){
  const span=o=>fin(o.max,'max')-fin(o.min,'min');
  const vSpan=span(vfx),cSpan=span(character);
  const extreme=vfx.min<=0||vfx.max>=1;
  const sceneDarker=fin(scene.max,'scene.max')<=fin(character.max,'char.max');
  return{vSpan,cSpan,extreme,sceneDarker,
    verdict:extreme?'fail-extreme-value':vSpan<=cSpan?'fail-span-not-wider':
      !sceneDarker?'fail-scene-not-suppressed':'ok'}}
// 5. Complementary hues: one side must demote (low sat + low opacity),
// otherwise both fight for dominance regardless of value difference.
export function complementaryAudit(a={},b={}){
  const dh=Math.abs(fin(a.hue,'a.hue')-fin(b.hue,'b.hue'))%360;
  const complementary=Math.abs(dh-180)<=30;
  const loud=o=>fin(o.saturation,'sat')>=0.6&&fin(o.opacity,'op')>=0.6;
  const fight=complementary&&loud(a)&&loud(b);
  return{hueGap:dh,complementary,
    verdict:fight?'fail-complementary-fight':'ok'}}
// 6. Timing: anticipation + dissipation mandatory, dissipation decays
// monotonically, residue within budget, peak marks the gameplay moment.
export function timingAudit({anticipation=0,dissipation=0,residue=0,
  residueBudget=0.5,dissipationSamples=[],peakTime,eventTime,
  peakTolerance=0.05,speedSamples=[]}={}){
  fin(anticipation,'anticipation');fin(dissipation,'dissipation');
  fin(residue,'residue');
  const decays=dissipationSamples.every((v,i)=>
    i===0||v<=dissipationSamples[i-1]+1e-9);
  const peakAligned=peakTime===undefined||eventTime===undefined?null:
    Math.abs(fin(peakTime,'peak')-fin(eventTime,'event'))<=peakTolerance;
  let linear=null;
  if(speedSamples.length>2){const m=speedSamples.reduce((a,b)=>a+b,0)/
    speedSamples.length;const sd=Math.sqrt(speedSamples.reduce(
    (a,b)=>a+(b-m)**2,0)/speedSamples.length);
    linear=m>0&&sd/m<0.05}
  const verdict=anticipation<=0?'fail-no-anticipation':
    dissipation<=0?'fail-no-dissipation':!decays?'fail-dissipation-not-decaying':
    residue>residueBudget?'fail-residue-over-budget':
    peakAligned===false?'fail-peak-misses-event':
    linear?'warn-linear-speed':'ok';
  return{decays,peakAligned,linear,verdict}}
// 7. Shape noise: detail density vs silhouette clarity; fast particles
// need directional streak aligned with velocity.
export function shapeNoiseAudit({detailDensity=0,silhouetteClarity=1,
  speed=0,streakAngle,streakLength=0,velocityAngle=0}={}){
  fin(detailDensity,'detail');fin(silhouetteClarity,'clarity');
  fin(speed,'speed');
  let streakAligned=null;
  if(speed>0){if(streakLength<=0)streakAligned=false;
    else{let d=Math.abs(fin(streakAngle,'streak')-
      fin(velocityAngle,'velocity'))%180;
      streakAligned=Math.min(d,180-d)<=15}}
  const verdict=detailDensity>0.7&&silhouetteClarity<0.6?
    'fail-detail-noise':streakAligned===false?'fail-no-directional-streak':'ok';
  return{streakAligned,verdict}}
// 8. Full-guide re-read 2026-12-25: value pushed to the magic centre,
// glow/illumination conveys motion+direction+duration, manual dark
// backdrop is a rationed focus trick (overuse fights teamfight peers).
export function illuminationAudit({centerValue=0,edgeValue=0,glow=0,
  darkBackdrops=0,backdropBudget=1}={}){
  fin(centerValue,'center');fin(edgeValue,'edge');fin(glow,'glow');
  fin(darkBackdrops,'backdrops');
  const verdict=centerValue<=edgeValue?'fail-no-value-centre':
    glow<=0?'fail-no-illumination':
    darkBackdrops>backdropBudget?'fail-dark-backdrop-overuse':'ok';
  return{centerLead:centerValue-edgeValue,verdict}}
// 9. Theme palettes codified (names only, no palette values copied);
// ally/enemy indicators keep fixed hue families; champion VFX span
// wider than its model in value and saturation.
export const VFX_THEMES=['void','poison','heal','frost','gunpowder',
  'arcane','shadow-isle','nature','celestial','wind','hextech','water'];
export function themePaletteAudit({theme,indicator,vfxSpan=0,modelSpan=0}={}){
  fin(vfxSpan,'vfxSpan');fin(modelSpan,'modelSpan');
  const known=VFX_THEMES.includes(theme);
  const indOk=indicator===undefined||indicator==='ally-blue'||
    indicator==='enemy-red';
  const verdict=!known?'fail-unknown-theme':!indOk?'fail-indicator-hue':
    vfxSpan<=modelSpan?'fail-vfx-span-not-wider-than-model':'ok';
  return{known,verdict}}
// 10. Hand-painted concise detail, soft+sharp mix; photographic or
// superfluous detail reads as noise.
export function handPaintedAudit({photoTexture=false,softShare=0,
  sharpShare=0,detailDensity=0}={}){
  fin(softShare,'soft');fin(sharpShare,'sharp');fin(detailDensity,'detail');
  const verdict=photoTexture?'fail-photo-texture':
    softShare<=0||sharpShare<=0?'fail-no-soft-sharp-mix':
    detailDensity>0.7?'fail-superfluous-detail':'ok';
  return{verdict}}
// 11. Visual timer: charge indicator communicates range AND remaining
// time, progress monotonic; fading energy must move at least one of
// value/hue/saturation/opacity/size.
export function visualTimerAudit({progress=[],showsRange=false,
  showsTime=false,fadeChannels={}}={}){
  const mono=progress.every((v,i)=>i===0||v>=progress[i-1]-1e-9);
  const moved=Object.values(fadeChannels).filter(v=>fin(v,'fade')>0).length;
  const verdict=!showsRange||!showsTime?'fail-timer-incomplete':
    !mono?'fail-timer-not-monotonic':
    moved===0?'fail-fade-no-channel-moves':'ok';
  return{mono,moved,verdict}}
// 12. Accurate movement (gravity/wind influence sign) and linger:
// high peak opacity plus long linger dominates the same space.
export function movementLingerAudit({influence=0,expectedSign=1,
  peakOpacity=0,linger=0,lingerBudget=0.5}={}){
  fin(influence,'influence');fin(peakOpacity,'peakOpacity');fin(linger,'linger');
  const signOk=influence===0||Math.sign(influence)===Math.sign(expectedSign);
  const verdict=!signOk?'fail-influence-wrong-direction':
    peakOpacity>=0.8&&linger>lingerBudget?'fail-linger-dominates':'ok';
  return{signOk,verdict}}
