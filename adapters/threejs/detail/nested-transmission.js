// detail/nested-transmission @bound PARTIAL — see spec/terrarium-mechanisms.md
// Nested transmissive cell array assembly accounts (original).
// Optics live in transparent-media; this is the array-level ledger:
// variant assignment, back-to-front order, overdraw, soft/hard contrast.
const bad=(m)=>{throw new RangeError(m)};
function fin(x,n){if(!Number.isFinite(x))bad(n+' must be finite');return x}
export function variantAssign(count,variants,seed=1){
  if(!Number.isInteger(count)||count<0)bad('count');
  if(!Number.isInteger(variants)||variants<1)bad('variants');
  fin(seed,'seed');
  let s=(seed>>>0)||1;const rnd=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296};
  const bag=[];for(let i=0;i<count;i++)bag.push(i%variants);
  for(let i=bag.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]]}
  return bag; // balanced: per-variant counts differ by at most 1
}
export function shellBlurRadius(thickness,roughness,viewDistance){
  fin(thickness,'thickness');fin(roughness,'roughness');fin(viewDistance,'viewDistance');
  if(thickness<0||roughness<0||roughness>1||viewDistance<=0)bad('domain');
  // blur grows with roughness and thickness, shrinks with distance (angular)
  return Math.atan(roughness*thickness/viewDistance);
}
export function transmissionOrder(cells,maxOverdraw=Infinity){
  if(!Array.isArray(cells))bad('cells');
  cells.forEach((c,i)=>{fin(c.depth,'depth');fin(c.area,'area');if(c.area<0)bad('area');c.index??=i});
  const sorted=[...cells].sort((a,b)=>b.depth-a.depth||a.index-b.index);
  const overdraw=sorted.reduce((s,c)=>s+c.area,0);
  return{order:sorted.map(c=>c.index),overdraw,
    withinBudget:overdraw<=maxOverdraw,
    // nested transmissive cells cannot see each other through the shell:
    // render contents first, shells in one back-to-front pass
    passes:['contents','shells-back-to-front','frames']};
}
export function softHardContrast(frameLum,shellLum,contentLum){
  [frameLum,shellLum,contentLum].forEach((v,i)=>{fin(v,'lum'+i);if(v<0||v>1)bad('lum domain')});
  const frameEdge=Math.abs(frameLum-shellLum);       // hard outline must read
  const contentSoft=1-Math.abs(contentLum-shellLum); // content melts into shell
  return{frameEdge,contentSoft,score:frameEdge*contentSoft,
    frameReads:frameEdge>=0.25,contentSoftened:contentSoft>=0.6};
}
