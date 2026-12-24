// detail/fabric-contact @bound PARTIAL — see spec/silk-shade-mechanisms.md
// Worn-fabric contact/tear/wetness accounts (original implementation).
const bad=(m)=>{throw new RangeError(m)};
function fin(x,n){if(!Number.isFinite(x))bad(n+' must be finite');return x}
// Local contact: only the normal height changes; tangential travel l
// widens the allowed clearance up to a cap. Idempotent by construction.
// NOTE: local only — a folded surface (y=|x|) is a known counterexample
// to global non-penetration; scene probes are still required.
export function contactProject(h,l,cap=0.002,slope=0.08){
  fin(h,'h');fin(l,'l');fin(cap,'cap');fin(slope,'slope');
  if(l<0||cap<0||slope<0)bad('domain');
  return Math.max(h,Math.min(cap,slope*l));
}
export function contactAudit(before,after){
  // tangential components must be untouched, normal must reach clearance
  if(before.length!==after.length||!before.length)bad('samples');
  let maxTangentialDrift=0,minHeight=Infinity;
  before.forEach((b,i)=>{const a=after[i];
    maxTangentialDrift=Math.max(maxTangentialDrift,Math.abs(a.l-b.l));
    minHeight=Math.min(minHeight,a.h)});
  return{maxTangentialDrift,minHeight,
    ok:maxTangentialDrift===0&&minHeight>=0};
}
// Tear needs BOTH relative displacement and hand travel past their
// limits; either one below its limit means no tear (not "slower tear").
export function tearGate(relDisp,travel,relLimit,travelLimit){
  [relDisp,travel,relLimit,travelLimit].forEach((v,i)=>fin(v,'v'+i));
  if(relLimit<=0||travelLimit<=0)bad('limits');
  const rel=relDisp/relLimit,tr=travel/travelLimit;
  return{tear:rel>=1&&tr>=1,relRatio:rel,travelRatio:tr,
    limiting:rel<tr?'relative-displacement':'hand-travel'};
}
// Deterministic tear profile: same seed+strength+angle => same rows.
// Strength 0 still shows the minimum opening (preview of torn state);
// whether a tear triggers at all is tearGate's job, kept separate.
export function tearProfile(seed,strength,angleDeg,rows=16){
  if(!Number.isInteger(seed))bad('seed');
  fin(strength,'strength');fin(angleDeg,'angle');
  if(strength<0||strength>1)bad('strength domain');
  if(!Number.isInteger(rows)||rows<2)bad('rows');
  let s=(seed>>>0)||1;
  const rnd=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296};
  const drift=Math.tan(angleDeg*Math.PI/180);
  const out=[];
  for(let i=0;i<rows;i++){
    const v=i/(rows-1);                 // 0 top .. 1 bottom
    const belly=Math.sin(Math.PI*Math.min(1,Math.max(0,v)));
    const half=Math.max(0.0005,(0.004+0.05*strength)*belly*(0.7+0.6*rnd()));
    const centre=drift*(v-0.5)*0.1+(rnd()-0.5)*0.01;
    out.push({v,left:centre-half,right:centre+half,width:2*half});
  }
  return{rows:out,maxWidth:Math.max(...out.map(r=>r.width)),
    topOffset:out[0].left+out[0].width/2};
}
// Material coordinate <-> worn coordinate affine pair. CPU and GPU must
// share one formula; round-trip is the check that they still agree.
export function materialToWorn(m,scale,offset){
  fin(m,'m');fin(scale,'scale');fin(offset,'offset');
  if(scale===0)bad('scale');
  return m*scale+offset;
}
export function wornToMaterial(w,scale,offset){
  fin(w,'w');fin(scale,'scale');fin(offset,'offset');
  if(scale===0)bad('scale');
  return (w-offset)/scale;
}
// Fixed-step budget: a long held frame computes at most maxSteps and
// keeps only a sub-step remainder (no spiral of death, no time debt).
export function stepBudget(frameMs,stepMs,maxSteps){
  fin(frameMs,'frameMs');fin(stepMs,'stepMs');
  if(frameMs<0||stepMs<=0||!Number.isInteger(maxSteps)||maxSteps<1)bad('domain');
  const wanted=Math.floor(frameMs/stepMs);
  const steps=Math.min(wanted,maxSteps);
  const remainder=steps<wanted?Math.min(frameMs-steps*stepMs,stepMs*0.999)
                             :frameMs-steps*stepMs;
  return{steps,remainderMs:remainder,droppedMs:Math.max(0,frameMs-steps*stepMs-remainder)};
}
// Held-still cache: zero input velocity + displacement unchanged =>
// next step has identical input, reuse is exact. Any change breaks it.
export function heldStillReusable(velocities,prevDisp,nextDisp){
  if(velocities.length!==prevDisp.length||prevDisp.length!==nextDisp.length)bad('length');
  const still=velocities.every(v=>fin(v,'v')===0);
  const same=prevDisp.every((d,i)=>d===nextDisp[i]);
  return{reuse:still&&same,still,same};
}
// Surface wetness: droplets bound to fabric UV (not screen), left/right
// phase-offset; sub-pixel droplets fade first, water film stays.
export function wetnessShade({coverage,dye,roughness,pixelSize,side}){
  [coverage,dye,roughness,pixelSize].forEach((v,i)=>fin(v,'v'+i));
  if(coverage<0||coverage>1||dye<0||dye>1||roughness<0||roughness>1||pixelSize<=0)bad('domain');
  if(side!=='L'&&side!=='R')bad('side');
  const absorb=coverage*(0.35+0.65*dye);          // dark fabric drinks more
  const diffuseScale=1-0.25*absorb;               // slight darkening only
  const film=absorb*(1-roughness);                // smooth fabric films more
  const dropFade=Math.min(1,pixelSize/1.5);       // <1.5px droplets fade out
  return{diffuseScale,filmWeight:film,dropFade,
    phaseOffset:side==='L'?0:0.37,               // legs never sync
    slideCm:17+4*coverage};                      // one slide ~17-21cm in fabric space
}
