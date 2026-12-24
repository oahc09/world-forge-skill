// detail/any-hair @approx PARTIAL — see spec/any-hair-mechanisms.md
// Polygon hair shell -> groom conversion accounts (original): guide/child
// binding allocation, scalp rooting penetration pre-clearance, child offset
// along parallel-transported frames, gather-collar convergence, hair-card
// budget/atlas audit, XPBD guide-bake attributes, export deviation audit.
// Source baitouwuya/any-hair (Apache-2.0, read-only README/release notes);
// counts/speeds are author claims, no code or assets absorbed.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

// 1. Guide->child binding: children allocated to master guides in
// proportion to guide weight (scalp area / lock mass), integer counts
// summing EXACTLY to total via largest remainder. A guide with weight 0
// gets 0 children (dead guide declared, not silently fed).
export function allocateChildren(weights,total){
  if(!Array.isArray(weights)||!weights.length)bad('weights');
  if(!Number.isInteger(total)||total<0)bad('total');
  weights.forEach(w=>{fin(w,'w');if(w<0)bad('w<0')});
  const sum=weights.reduce((a,b)=>a+b,0);if(sum<=0)bad('sum');
  const raw=weights.map(w=>total*w/sum);
  const base=raw.map(Math.floor);
  let left=total-base.reduce((a,b)=>a+b,0);
  const order=raw.map((r,i)=>[r-base[i],i]).sort((a,b)=>b[0]-a[0]||a[1]-b[1]);
  for(let k=0;k<left;k++)base[order[k%order.length][1]]++;
  return base}

// 2. Scalp rooting pre-clearance: signed distance d to head surface
// (negative = inside). Root must sit at clearance c>=0 outside; inside
// roots are pushed along the surface normal BEFORE strand growth, so
// penetration is fixed at the root, not bent away downstream.
export function clearRoot({point,normal,signedDist,clearance=0.001}){
  if(!Array.isArray(point)||point.length!==3)bad('point');
  if(!Array.isArray(normal)||normal.length!==3)bad('normal');
  fin(signedDist,'d');fin(clearance,'c');if(clearance<0)bad('c<0');
  const nl=Math.hypot(...normal);if(nl===0)bad('normal0');
  const push=Math.max(0,clearance-signedDist);
  return{point:point.map((p,i)=>p+normal[i]/nl*push),
    pushed:push,wasInside:signedDist<0}}

// 3. Child strand offset: child = guide(u) + frame(u) * offset, offset
// scaled by clump profile: tight at root, spread mid, converge at tip
// (taper). Parallel transport keeps frame twist minimal; here the
// profile is the account: scale(u)=sin(pi*u^0.8)^p shaped, root 0.
export function clumpScale(u,{spread=1,rootTight=0.15,tipTaper=0.35}={}){
  fin(u,'u');if(u<0||u>1)bad('u range');
  [spread,rootTight,tipTaper].forEach((x,i)=>fin(x,'p'+i));
  const body=Math.sin(Math.PI*Math.pow(u,0.8));
  const root=rootTight+(1-rootTight)*clamp(u/0.15,0,1);
  const tip=1-(1-tipTaper)*clamp((u-0.8)/0.2,0,1);
  return spread*body*root*tip}
export function childPoint(guidePt,frameN,frameB,offset,u,opts){
  const s=clumpScale(u,opts);
  return guidePt.map((g,i)=>g+(frameN[i]*offset[0]+frameB[i]*offset[1])*s)}

// 4. Gather collar (ponytail/twintail throat): strands converge to the
// collar center as u approaches tieU, radius shrinks to collarRadius,
// then release below the tie. Convergence is a smoothstep window, not
// a kink: derivative zero at both window ends.
export function gatherBlend(u,{tieU=0.35,window=0.18}={}){
  fin(u,'u');fin(tieU,'tieU');fin(window,'window');
  if(window<=0)bad('window');
  const t=clamp(1-Math.abs(u-tieU)/window,0,1);
  return t*t*(3-2*t)}
export function gatherPoint(point,collarCenter,u,opts={}){
  const b=gatherBlend(u,opts),keep=opts.collarKeep??0.12;
  fin(keep,'keep');if(keep<0||keep>1)bad('keep range');
  const k=1-b*(1-keep);
  return point.map((p,i)=>collarCenter[i]+(p-collarCenter[i])*k)}

// 5. Hair cards budget audit: triangle budget tier must cover cards x
// tris/card; atlas texel density (px per meter of card width) below
// floor reads blurry at hero distance; crown pinhole: scalp coverage
// fraction from above must meet floor or a backing cap is required.
export function cardBudget({cards,trisPerCard,budget,atlasPx,cardWidthM,
  minTexelPerM=512,crownCoverage,minCoverage=0.92}){
  [cards,trisPerCard,budget,atlasPx,cardWidthM,crownCoverage]
    .forEach((x,i)=>fin(x,'arg'+i));
  if(cards<0||trisPerCard<=0||cardWidthM<=0)bad('card args');
  const tris=cards*trisPerCard,texel=atlasPx/cardWidthM;
  const fails=[];
  if(tris>budget)fails.push('tri-budget');
  if(texel<minTexelPerM)fails.push('atlas-density');
  if(crownCoverage<minCoverage)fails.push('crown-pinhole');
  return{tris,texelPerM:texel,pass:fails.length===0,fails,
    needsBackingCap:crownCoverage<minCoverage}}

// 6. XPBD guide-bake attributes: pinned root prefix (first pinCount
// points fixed), surface-hold releases smoothly by arc length (not by
// point index, so resampling does not change physics), curvature
// retention in [0,1] scales rest-shape spring. Audit a bake record.
export function surfaceHold(arcLen,{holdLen=0.02,releaseLen=0.05}={}){
  fin(arcLen,'arc');fin(holdLen,'hold');fin(releaseLen,'rel');
  if(arcLen<0||holdLen<0||releaseLen<=0)bad('hold args');
  if(arcLen<=holdLen)return 1;
  const t=clamp((arcLen-holdLen)/releaseLen,0,1);
  return 1-t*t*(3-2*t)}
export function bakeAudit({pointsPerGuide,pinnedRoots,curvatureRetention,
  guides}){
  [pointsPerGuide,pinnedRoots,curvatureRetention,guides]
    .forEach((x,i)=>fin(x,'arg'+i));
  const fails=[];
  if(pointsPerGuide<4)fails.push('too-few-points');
  if(pinnedRoots<1||pinnedRoots>=pointsPerGuide)fails.push('pin-prefix');
  if(curvatureRetention<0||curvatureRetention>1)fails.push('curvature');
  if(guides<=0)fails.push('no-guides');
  return{pass:fails.length===0,fails,
    particles:guides*pointsPerGuide,
    freeParticles:guides*(pointsPerGuide-pinnedRoots)}}

// 7. Export deviation audit: groom exported as cubic Bezier segments;
// claimed tolerance (e.g. 5um) is only as good as sampled deviation
// between source polyline and exported curve. Report max, not mean:
// one kinked strand is visible even if the average is fine.
export function deviationAudit(samples,tolerance){
  if(!Array.isArray(samples)||!samples.length)bad('samples');
  fin(tolerance,'tol');if(tolerance<=0)bad('tol<=0');
  samples.forEach(s=>{fin(s,'s');if(s<0)bad('s<0')});
  const max=Math.max(...samples);
  const mean=samples.reduce((a,b)=>a+b,0)/samples.length;
  return{max,mean,pass:max<=tolerance,
    overCount:samples.filter(s=>s>tolerance).length}}

// 8. Parting/whorl flow: root direction field around a whorl center:
// direction = radial rotated by swirl angle that decays with distance;
// parting line = sign flip of lateral component across the line.
// Audit: roots near whorl must not point into the scalp (dot with
// scalp normal > floor) or strands start buried.
export function whorlDirection({dx,dy,swirl=0.9,decay=0.05}){
  fin(dx,'dx');fin(dy,'dy');fin(swirl,'swirl');fin(decay,'decay');
  const r=Math.hypot(dx,dy);if(r===0)bad('whorl center');
  const a=Math.atan2(dy,dx)+swirl*Math.exp(-r/decay);
  return[Math.cos(a),Math.sin(a)]}
export function rootLiftAudit(dots,floor=0.15){
  if(!Array.isArray(dots)||!dots.length)bad('dots');
  fin(floor,'floor');
  dots.forEach(d=>fin(d,'dot'));
  const buried=dots.filter(d=>d<floor).length;
  return{buried,fraction:buried/dots.length,pass:buried===0}}
