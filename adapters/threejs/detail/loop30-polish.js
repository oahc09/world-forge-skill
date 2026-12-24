// detail/loop30-polish @approx PARTIAL — see spec/loop30-polish-mechanisms.md
// 30-round targeted polish loop (2026-12-24, atlas10 frames): each round
// one named mechanism, dose search on train half, keep only on measured
// gain else rollback. Score = statistical closeness to declared target
// (original), NOT independent visual quality. Evidence PARTIAL.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};

// Ordered round targets. Order matters: global dose first, regional and
// histogram last; redundant mechanisms (global tint after WB-G, denoise
// after sharpen) measured no-gain and were replaced, not forced.
export const LOOP30_TARGETS=[
 'exposure-mean','black-area','white-area','contrast-std','saturation',
 'wb-r','wb-g','wb-b','midtone-gamma','shadow-curve','highlight-sat',
 'vibrance','split-tone-shadow','sharpen-edge','edge-saturation',
 'big-color-contrast','vignette','center-saturation','top-gradient',
 'bottom-gradient','left-temp','right-gradient','color-temp',
 'midtone-saturation','highlight-saturation','shadow-saturation',
 'micro-texture-sat','grain-flat-break','bloom','histogram-partial'];
export const DOSE_LADDER=[1,0.6,0.35,0.18,0.08,0.04,0.02];

// Closeness distance over declared-target statistics. Weights tuned on
// atlas10; same-scene paired use only, never cross-scene absolute grade.
export function closenessDistance(f,t){
  const keys=['lum','std','sat','dark','bright','edge','corner','center',
    'top','bot','left','right','mid'];
  for(const k of keys){fin(f?.[k],'f.'+k);fin(t?.[k],'t.'+k)}
  if(!Array.isArray(f.mean)||f.mean.length!==3||
     !Array.isArray(t.mean)||t.mean.length!==3)bad('mean');
  const meanD=f.mean.reduce((s,v,i)=>s+Math.abs(v-t.mean[i]),0)/3;
  const histD=(a,b)=>{if(!Array.isArray(a)||!Array.isArray(b)||
    a.length!==b.length)bad('hist');
    return a.reduce((s,v,i)=>s+Math.abs(v-b[i]),0)/2};
  return 2.2*meanD+1.6*Math.abs(f.lum-t.lum)+1.2*Math.abs(f.std-t.std)
    +1.4*Math.abs(f.sat-t.sat)+Math.abs(f.dark-t.dark)
    +Math.abs(f.bright-t.bright)+2*Math.abs(f.edge-t.edge)
    +0.9*histD(f.lh,t.lh)+0.9*histD(f.hh,t.hh)
    +0.5*Math.abs(f.corner-t.corner)+0.5*Math.abs(f.center-t.center)
    +0.4*Math.abs(f.top-t.top)+0.4*Math.abs(f.bot-t.bot)
    +0.3*Math.abs(f.left-t.left)+0.3*Math.abs(f.right-t.right)
    +0.6*Math.abs(f.mid-t.mid)}
export function closenessScore(f,t){
  return 100*Math.exp(-0.9*closenessDistance(f,t))}

// Keep/rollback decision: gain must be measured on train aggregate;
// per-case floor guard stops metric gaming (racing case: portrait
// original black bars dragged frame dark while aggregate rose).
export function roundDecision({baseTrain,candTrain,perCaseDelta=[],
    minGain=1e-4,maxCaseDrop=2}={}){
  fin(baseTrain,'baseTrain');fin(candTrain,'candTrain');
  fin(minGain,'minGain');fin(maxCaseDrop,'maxCaseDrop');
  const gain=candTrain-baseTrain;
  const worst=perCaseDelta.length?Math.min(...perCaseDelta):0;
  const keep=gain>minGain&&worst>=-maxCaseDrop;
  return{keep,gain,worstCaseDelta:worst,
    verdict:keep?'keep':(gain<=minGain?'rollback-no-gain'
      :'rollback-case-floor')}}

// Dose search: evaluate ladder, return best; caller applies roundDecision.
export function pickDose(evaluate,ladder=DOSE_LADDER){
  if(typeof evaluate!=='function')bad('evaluate');
  let best=null;
  for(const dose of ladder){fin(dose,'dose');
    const s=evaluate(dose);fin(s,'score');
    if(!best||s>best.score)best={dose,score:s}}
  return best}

// Loop audit over round records: monotonic train, held-out reported
// separately (dips allowed but counted), rollback rounds named.
export function loopAudit(rounds){
  if(!Array.isArray(rounds)||rounds.length<2)bad('rounds');
  let monotonic=true,heldDips=0,kept=0;
  for(let i=1;i<rounds.length;i++){
    fin(rounds[i].train,'train');fin(rounds[i].held,'held');
    if(rounds[i].kept){kept++;
      if(rounds[i].train<=rounds[i-1].train)monotonic=false}
    if(rounds[i].held<rounds[i-1].held)heldDips++}
  return{rounds:rounds.length-1,kept,rollbacks:rounds.length-1-kept,
    trainMonotonic:monotonic,heldDips,
    trainGain:rounds.at(-1).train-rounds[0].train,
    heldGain:rounds.at(-1).held-rounds[0].held,
    allGain:rounds.at(-1).all-rounds[0].all}}
