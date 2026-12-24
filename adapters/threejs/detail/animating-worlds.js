// detail/animating-worlds @approx PARTIAL — see spec/animating-worlds-mechanisms.md
// Editable-world animation accounts (original): element edit ledger with
// keep preservation, force choreography with emergent events, two-time
// temporal mesh, optical camera functions, scale-bridging pullback,
// two-surface medium refraction, fiber-type response, detachment tumble,
// edit-locality audit, film->game world reuse. No code copied; scale
// numbers in the source article are official self-report, not constants.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

// 1. Editable elements: each element independently editable, keep-flagged
// elements must survive an edit byte-identical (hash compare).
export function hashElement(el){const s=JSON.stringify(el);let h=2166136261;
  for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}
  return h>>>0}
export function applyElementEdit(world,targetId,patch){
  if(!world||typeof world!=='object')bad('world');
  if(!(targetId in world))bad('target missing');
  const before={},after={};
  for(const k of Object.keys(world))before[k]=hashElement(world[k]);
  const next={...world,[targetId]:{...world[targetId],...patch}};
  for(const k of Object.keys(next))after[k]=hashElement(next[k]);
  const changed=Object.keys(next).filter(k=>before[k]!==after[k]);
  const keepViolated=changed.filter(k=>k!==targetId&&world[k].keep);
  return{world:next,changed,keepViolated,local:changed.every(k=>k===targetId)}}

// 2. Force choreography: director schedules forces, simulation decides
// poses; the catch event time emerges, it is not keyframed.
export function choreographedJourney({from,to,forces,dt=1/240,maxT=30,mass=1}){
  fin(mass,'mass');if(mass<=0)bad('mass');if(dt<=0)bad('dt');
  let p=[...from],v=[0,0,0],t=0;
  const target=[...to];
  while(t<maxT){
    let f=[0,0,0];
    for(const seg of forces){if(t>=seg.t0&&t<seg.t1)
      for(let i=0;i<3;i++)f[i]+=seg.force[i]}
    for(let i=0;i<3;i++){v[i]+=f[i]/mass*dt;p[i]+=v[i]*dt}
    t+=dt;
    const d=Math.hypot(p[0]-target[0],p[1]-target[1],p[2]-target[2]);
    if(d<0.05)return{caught:true,tCatch:t,position:p,velocity:v};
  }
  return{caught:false,tCatch:null,position:p,velocity:v}}

// 3. Two-time temporal mesh: sample cloth at two times, renderer morphs
// positions and normals; normals renormalized, never lerped raw.
export function temporalMeshSample(p,q,n,m,u){
  fin(u,'u');const a=clamp(u,0,1),pos=[],nor=[];
  if(p.length!==q.length||n.length!==m.length||p.length!==n.length)bad('length');
  for(let i=0;i<p.length;i+=3){
    for(let k=0;k<3;k++)pos.push(p[i+k]+(q[i+k]-p[i+k])*a);
    let x=n[i]+(m[i]-n[i])*a,y=n[i+1]+(m[i+1]-n[i+1])*a,z=n[i+2]+(m[i+2]-n[i+2])*a;
    const l=Math.hypot(x,y,z)||1;nor.push(x/l,y/l,z/l)}
  return{positions:pos,normals:nor}}

// 4. Optical camera as composed time functions: boom/head/zoom ->
// eye, focal, aperture=focal/5 style ratio, reciprocal focus, breathing.
export function opticalCamera({boom,headAz,headEl,zoomMm,focusDist,breathing=0}){
  fin(zoomMm,'zoom');fin(focusDist,'focus');
  if(zoomMm<=0||focusDist<=0)bad('optics positive');
  const az=headAz*Math.PI/180,el=headEl*Math.PI/180;
  const eye=[boom*Math.cos(el)*Math.sin(az),boom*Math.sin(el),boom*Math.cos(el)*Math.cos(az)];
  const lens=zoomMm*(1+breathing);
  return{eye,lensMm:lens,apertureMm:lens/5,fStop:5,focusReciprocal:1/focusDist,
    focalNormalized:lens/36}}

// 5. Scale-bridging pullback: dew drop to cloud city is log-scale,
// linear interpolation spends all time at the large end.
export function scalePullback(d0,d1,u){
  if(d0<=0||d1<=0)bad('distance positive');fin(u,'u');
  return Math.exp(Math.log(d0)+(Math.log(d1)-Math.log(d0))*clamp(u,0,1))}

// 6. Medium material: light bends at both surfaces (Snell twice);
// parallel slab exits parallel but displaced. TIR reported, not hidden.
export function twoSurfaceRefraction(thetaDeg,n1,n2){
  fin(thetaDeg,'theta');if(n1<=0||n2<=0)bad('index');
  const th=thetaDeg*Math.PI/180,s=n1/n2*Math.sin(th);
  if(Math.abs(s)>1)return{tir:true,exitDeg:null,insideDeg:null};
  const inside=Math.asin(s),s2=n2/n1*Math.sin(inside);
  return{tir:false,insideDeg:inside*180/Math.PI,
    exitDeg:Math.asin(clamp(s2,-1,1))*180/Math.PI}}

// 7. Fiber types: stiffness and air resistance per type decide nesting
// material response; same wind, different deflection ordering.
export function fiberDeflection({stiffness,airDrag,wind,length}){
  if(stiffness<=0||length<=0)bad('fiber positive');
  fin(airDrag,'drag');fin(wind,'wind');
  return airDrag*wind*length**3/(3*stiffness)}

// 8. Detachment: sail breaks loose with state at that instant; tumble
// follows from velocity/spin, not from a canned animation.
export function detachmentTumble({velocity,spin,dt=1/60,steps=60}){
  let angle=0,p=[0,0,0];const v=[...velocity];
  for(let s=0;s<steps;s++){angle+=spin*dt;
    for(let i=0;i<3;i++)p[i]+=v[i]*dt}
  return{angleRad:angle,position:p,speed:Math.hypot(...velocity)}}

// 9. Edit locality audit across axes (lighting/weather/camera/appearance):
// changing one axis must leave other axis hashes unchanged.
export function axisLocalityAudit(before,after,changedAxis){
  const axes=Object.keys(before);const leaked=[];
  for(const a of axes){if(a===changedAxis)continue;
    if(hashElement(before[a])!==hashElement(after[a]))leaked.push(a)}
  return{local:leaked.length===0,leaked}}

// 10. World reuse film->game: same entities, projection adds
// interactability; completeness = every film entity mapped or declared cut.
export function worldReuseAudit(filmEntities,gameEntities,declaredCuts=[]){
  const game=new Set(gameEntities.map(e=>e.id)),cuts=new Set(declaredCuts);
  const unmapped=filmEntities.filter(e=>!game.has(e.id)&&!cuts.has(e.id)).map(e=>e.id);
  const noInteraction=gameEntities.filter(e=>e.interactable===undefined).map(e=>e.id);
  return{complete:unmapped.length===0,unmapped,noInteraction}}
