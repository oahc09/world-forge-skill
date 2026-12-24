// detail/gem-shaping @bound PARTIAL — see spec/gem-shaping-mechanisms.md
// Target-shape gem shaping accounts (original). Distinct from gem-polish
// surface-state field: here material is removed toward a template and
// over-cut is irreversible geometric loss.
const bad=(m)=>{throw new RangeError(m)};
function fin(x,n){if(!Number.isFinite(x))bad(n+' must be finite');return x}
// samples: {sd, area}; sd>0 excess material outside target (under-cut,
// still removable), sd<0 material missing inside target (over-cut, lost)
export function templateFit(samples){
  if(!Array.isArray(samples)||!samples.length)bad('samples');
  let under=0,over=0,area=0,maxExcess=0,maxLoss=0;
  for(const s of samples){fin(s.sd,'sd');fin(s.area,'area');if(s.area<0)bad('area');
    area+=s.area;
    if(s.sd>0){under+=s.sd*s.area;maxExcess=Math.max(maxExcess,s.sd)}
    else{over+=-s.sd*s.area;maxLoss=Math.max(maxLoss,-s.sd)}}
  if(area<=0)bad('area sum');
  const meanAbs=(under+over)/area;
  return{underVolume:under,overVolume:over,maxExcess,maxLoss,meanAbs,
    // over-cut weighs double: it cannot be put back
    fitScore:Math.max(0,1-(under+2*over)/area),
    done:maxExcess<=1e-6&&maxLoss<=1e-6};
}
export function guideLineClass(viewDot,edgeOn){
  fin(viewDot,'dot');if(viewDot<-1||viewDot>1)bad('dot domain');
  if(edgeOn)return'silhouette';            // thick line: outline
  return viewDot>=0?'front':'back';        // thin line / dotted line
}
const TOOLS={disc:{rate:1,footprint:1},precision:{rate:0.25,footprint:0.15},
  buffLarge:{rate:0.4,footprint:0.8},buffSmall:{rate:0.3,footprint:0.25},
  cloth:{rate:0.1,footprint:0.5}};
export function cutRate(tool,pressure,featureRadius){
  const t=TOOLS[tool];if(!t)bad('unknown tool '+tool);
  fin(pressure,'pressure');fin(featureRadius,'feature');
  if(pressure<0||featureRadius<=0)bad('domain');
  // footprint much larger than the feature wastes/overshoots; matched is best
  const match=Math.exp(-Math.abs(Math.log(t.footprint/featureRadius)));
  return{rate:t.rate*pressure*match,match,overshootRisk:t.footprint>featureRadius*2};
}
export function scratchStage(scratches,strokeAngleDeg){
  if(!Array.isArray(scratches))bad('scratches');fin(strokeAngleDeg,'stroke');
  if(!scratches.length)return{meanDepth:0,crossFactor:0,readyForCloth:false};
  let d=0,c=0;
  for(const s of scratches){fin(s.angleDeg,'angle');fin(s.depth,'depth');if(s.depth<0)bad('depth');
    d+=s.depth;c+=Math.abs(Math.sin((strokeAngleDeg-s.angleDeg)*Math.PI/180))}
  const meanDepth=d/scratches.length,crossFactor=c/scratches.length;
  // fine scratch lines appearing = buff stage done; cloth must cross them
  return{meanDepth,crossFactor,readyForCloth:meanDepth>0&&meanDepth<=0.05,
    clothEffective:crossFactor>=0.7};
}
