// detail/prism-forge @approx PARTIAL — see spec/prism-forge-mechanisms.md
// Glassware assembly accounts (original): drink volume<->fill height on a
// revolved profile, tilted free surface, Beer-Lambert tint at thickness,
// caustic concentration estimate, curved-surface label wrap distortion,
// dependency-bake audit. Source is a product intro article; counts and
// price are vendor claims, no code or assets absorbed.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

// 1. Revolved profile: points [{y,r}] ascending y, inner radius.
// Volume by frustum sum; fill height for a target volume by bisection
// (volume is monotone in height, so the inverse is exact to tolerance).
export function profileVolume(profile,height){
  if(!Array.isArray(profile)||profile.length<2)bad('profile');
  fin(height,'height');
  let v=0;
  for(let i=0;i<profile.length-1;i++){
    const a=profile[i],b=profile[i+1];
    if(b.y<=a.y||a.r<0||b.r<0)bad('profile order');
    if(height<=a.y)break;
    const top=Math.min(height,b.y),t=(top-a.y)/(b.y-a.y);
    const rTop=a.r+(b.r-a.r)*t,h=top-a.y;
    v+=Math.PI*h*(a.r*a.r+a.r*rTop+rTop*rTop)/3}
  return v}
export function fillHeight(profile,volume){
  fin(volume,'volume');if(volume<0)bad('volume');
  const yMax=profile[profile.length-1].y;
  const cap=profileVolume(profile,yMax);
  if(volume>cap)return{height:yMax,overflow:volume-cap,capacity:cap};
  let lo=profile[0].y,hi=yMax;
  for(let i=0;i<60;i++){const mid=(lo+hi)/2;
    if(profileVolume(profile,mid)<volume)lo=mid;else hi=mid}
  return{height:(lo+hi)/2,overflow:0,capacity:cap}}

// 2. Tilted glass: free surface stays world-horizontal, so in glass
// space it is a plane; spill when the plane at the low rim reaches the
// rim height. Surface offset at radius r toward tilt: r*tan(angle).
export function tiltSurface({rimHeight,rimRadius,fill,angleDeg}){
  [rimHeight,rimRadius,fill,angleDeg].forEach((x,i)=>fin(x,'arg'+i));
  if(rimRadius<=0)bad('rimRadius');
  const rise=rimRadius*Math.tan(Math.abs(angleDeg)*Math.PI/180);
  return{lowSide:fill+rise,highSide:fill-rise,
    spills:fill+rise>rimHeight,
    margin:rimHeight-(fill+rise),
    maxAngleDeg:fill>=rimHeight?0:
      Math.atan((rimHeight-fill)/rimRadius)*180/Math.PI}}

// 3. Beer-Lambert tint: transmittance per channel exp(-sigma*d).
// A preset is only comparable at a stated thickness; audit flags
// presets declared without one (colour alone is not a material).
export function beerLambert(sigma,thickness){
  if(!Array.isArray(sigma)||sigma.length!==3)bad('sigma');
  fin(thickness,'thickness');if(thickness<0)bad('thickness');
  return sigma.map(s=>{fin(s,'sigma');if(s<0)bad('sigma');
    return Math.exp(-s*thickness)})}
export function auditMaterialPreset(p){
  const issues=[];
  if(!(p.ior>1&&p.ior<2.5))issues.push('ior out of physical band');
  if(!Array.isArray(p.sigma))issues.push('no absorption sigma');
  if(!(p.referenceThickness>0))
    issues.push('no reference thickness: tint not comparable');
  if(p.roughness===undefined)issues.push('no roughness');
  return{ok:issues.length===0,issues}}

// 4. Caustic concentration estimate (fake-caustic budget): light
// through the vessel concentrates by area ratio aperture/focus patch,
// attenuated by transmission and tint; realtime fake and path-traced
// must declare which, brightness alone proves nothing.
export function causticEstimate({apertureArea,focusArea,transmission,
  tint=[1,1,1],mode}){
  [apertureArea,focusArea,transmission].forEach((x,i)=>fin(x,'arg'+i));
  if(apertureArea<=0||focusArea<=0)bad('areas');
  if(mode!=='fake'&&mode!=='traced')bad('mode must be declared');
  const gain=apertureArea/focusArea*clamp(transmission,0,1);
  return{gain,rgb:tint.map(c=>gain*c),mode,
    concentrated:gain>1}}

// 5. Label on a surface of revolution: wrap angle from arc length at
// local radius; distortion = radius ratio across the label band.
// Text/SVG decals must pre-warp or accept the measured stretch.
export function labelWrap({radiusTop,radiusBottom,labelWidth,labelHeight,
  profileSlope=0}){
  [radiusTop,radiusBottom,labelWidth,labelHeight].forEach(
    (x,i)=>fin(x,'arg'+i));
  if(radiusTop<=0||radiusBottom<=0||labelWidth<=0)bad('label dims');
  const rMid=(radiusTop+radiusBottom)/2;
  const distortion=Math.max(radiusTop,radiusBottom)/
    Math.min(radiusTop,radiusBottom);
  return{wrapAngleDeg:labelWidth/rMid*180/Math.PI,distortion,
    needsPrewarp:distortion>1.05,
    slantHeight:labelHeight*Math.sqrt(1+profileSlope*profileSlope)}}

// 6. Dependency-bake audit: a scene that must render without the
// addon/generator needs every procedural node either baked to plain
// geometry/material or declared as a runtime dependency. Silent
// dependence is the failure, not dependence itself.
export function auditDependencyBake(nodes){
  const unbaked=nodes.filter(n=>n.procedural&&!n.baked&&!n.declared)
    .map(n=>n.id);
  const declared=nodes.filter(n=>n.procedural&&!n.baked&&n.declared)
    .map(n=>n.id);
  return{portable:unbaked.length===0,unbaked,declared,
    baked:nodes.filter(n=>n.procedural&&n.baked).length}}
