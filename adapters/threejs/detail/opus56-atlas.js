// detail/opus56-atlas @approx PARTIAL — see spec/opus56-atlas-mechanisms.md
// Mechanisms distilled from 72 Opus-5.6 atlas cases (56 primary + 16
// cross-model; read-only metadata, author-claimed attribution, works
// belong to authors, no code/assets absorbed): lure-fishing cast/line/
// bite-fairness, framing exit detection + repair search, torque-signature
// blind identification, log-scale ladder, observer sensory model,
// manufacturing scope gate (registered, not done), physical-time
// parameterisation, domino event music, Mobius walking frame, 3D
// annotation anchoring; plus merged partials: crowd warmth/tiering,
// flocking + chase assignment, cockpit frame, cabin-graph consistency,
// avalanche front, audio navigation cue.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const v3=(v,n)=>{if(!Array.isArray(v)||v.length!==3||
  v.some(x=>!Number.isFinite(x)))bad(n);return v};

// 1. Fishing: ballistic cast, line slack/tension ledger, lure depth by
// retrieve speed, rod-tip deflection as the only signal channel, and a
// bite-fairness gate (no bite without a readable precursor lead).
export function castBallistic({speed,angleDeg,height=0,wind=0,g=9.81}={}){
  fin(speed,'speed');fin(angleDeg,'angleDeg');fin(height,'height');
  fin(wind,'wind');fin(g,'g');
  if(speed<=0||g<=0||height<0)bad('cast params');
  if(angleDeg<=-90||angleDeg>=90)bad('angleDeg range');
  const a=angleDeg*Math.PI/180,vx=speed*Math.cos(a),vy=speed*Math.sin(a);
  const t=(vy+Math.sqrt(vy*vy+2*g*height))/g;
  return{flightTime:t,range:(vx+wind)*t,
    apex:height+Math.max(0,vy*vy/(2*g)),
    entrySpeed:Math.hypot(vx+wind,vy-g*t)}}
export function lineLedger({rodTip,lure,lineOut,loadN=0}={}){
  v3(rodTip,'rodTip');v3(lure,'lure');fin(lineOut,'lineOut');
  fin(loadN,'loadN');if(lineOut<0||loadN<0)bad('line params');
  const distance=Math.hypot(lure[0]-rodTip[0],lure[1]-rodTip[1],
    lure[2]-rodTip[2]);
  if(lineOut<distance-1e-9)bad('lineOut shorter than straight distance');
  const slack=lineOut-distance,taut=slack<=1e-9;
  return{distance,slack,taut,tensionN:taut?loadN:0,
    signalLive:taut}} // slack line carries no fish signal
export function lureState({reelSpeed,baseDepth=1.2,swimHz=2,t=0}={}){
  fin(reelSpeed,'reelSpeed');fin(baseDepth,'baseDepth');fin(t,'t');
  if(reelSpeed<0||baseDepth<0)bad('lure params');
  return{depth:Math.max(0.05,baseDepth-0.35*reelSpeed),
    swimPhase:(swimHz*(0.4+reelSpeed)*t)%1}}
export function rodTipDeflection(tensionN,stiffness=40){
  fin(tensionN,'tensionN');fin(stiffness,'stiffness');
  if(tensionN<0||stiffness<=0)bad('rod params');
  return{deflectionM:Math.min(0.6,tensionN/stiffness),
    readable:tensionN/stiffness>=0.01}}
// Seeded encounter: follow -> probe -> bite, precursor lead guaranteed
// >= minLead by construction; same seed reproduces exactly.
export function fishEncounter(seed,minLead=0.8){
  fin(seed,'seed');fin(minLead,'minLead');if(minLead<=0)bad('minLead>0');
  let s=(Math.floor(Math.abs(seed))*2654435761)>>>0||1;
  const rnd=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296};
  const followAt=1+rnd()*3,probeAt=followAt+0.5+rnd()*1.5;
  const lead=minLead+rnd()*1.2,biteAt=probeAt+lead;
  return{followAt,probeAt,precursorAt:probeAt,biteAt,lead,
    channel:rnd()<0.5?'ripple':'rodTip'}}
export function biteFairness(events,minLead=0.8){
  if(!Array.isArray(events))bad('events');fin(minLead,'minLead');
  const violations=[];
  for(const e of events){fin(e.biteAt,'biteAt');
    if(e.precursorAt===undefined||!e.channel||
      e.biteAt-e.precursorAt<minLead)violations.push(e.id??e.biteAt)}
  return{pass:violations.length===0,violations,bites:events.length}}

// 2. Framing: project subject track through camera track (camera looks
// along -Z), report safe-area margin series, exit intervals, first exit,
// peak relative angular speed; repair search over FOV widening and a
// constant camera shift, INCONCLUSIVE when the budget cannot fix it.
function projectFrames(frames,fovDeg,aspect,shift=[0,0]){
  const tanV=Math.tan(fovDeg*Math.PI/360),tanH=tanV*aspect;
  return frames.map(f=>{v3(f.subject,'subject');v3(f.camera,'camera');
    fin(f.t,'t');const r=f.radius??0;fin(r,'radius');
    const dx=f.subject[0]-f.camera[0]-shift[0],
      dy=f.subject[1]-f.camera[1]-shift[1],
      depth=-(f.subject[2]-f.camera[2]);
    if(depth<=0)return{t:f.t,behind:true,margin:-Infinity,ndc:null};
    const nx=dx/(depth*tanH),ny=dy/(depth*tanV);
    const margin=1-Math.max(Math.abs(nx)+r/(depth*tanH),
      Math.abs(ny)+r/(depth*tanV));
    return{t:f.t,behind:false,margin,ndc:[nx,ny],
      angle:Math.atan2(Math.hypot(dx,dy),depth)}})}
export function framingAudit(frames,{fovDeg=50,aspect=16/9,safe=0.9}={}){
  if(!Array.isArray(frames)||!frames.length)bad('frames');
  fin(fovDeg,'fovDeg');fin(aspect,'aspect');fin(safe,'safe');
  if(fovDeg<=0||fovDeg>=180||aspect<=0||safe<=0||safe>1)bad('framing opts');
  const rows=projectFrames(frames,fovDeg,aspect).map(r=>
    ({...r,margin:r.behind?-Infinity:r.margin-(1-safe)}));
  const intervals=[];let cur=null,firstExit=null,minMargin=Infinity;
  for(const r of rows){minMargin=Math.min(minMargin,r.margin);
    if(r.margin<0){if(firstExit===null)firstExit=r.t;
      if(!cur)cur={from:r.t,to:r.t};else cur.to=r.t}
    else if(cur){intervals.push(cur);cur=null}}
  if(cur)intervals.push(cur);
  let peakAngularSpeed=0;
  for(let i=1;i<rows.length;i++){
    const dt=rows[i].t-rows[i-1].t;
    if(dt>0&&rows[i].angle!==undefined&&rows[i-1].angle!==undefined)
      peakAngularSpeed=Math.max(peakAngularSpeed,
        Math.abs(rows[i].angle-rows[i-1].angle)/dt)}
  return{rows,intervals,firstExit,minMargin,peakAngularSpeed,
    pass:intervals.length===0}}
export function framingRepair(frames,{fovDeg=50,aspect=16/9,safe=0.9,
    maxFovDeg=100,maxShift=5}={}){
  const before=framingAudit(frames,{fovDeg,aspect,safe});
  if(before.pass)return{status:'ALREADY_OK',fovDeg,shift:[0,0],
    minMargin:before.minMargin,cost:0};
  const mx=frames.reduce((s,f)=>s+f.subject[0]-f.camera[0],0)/frames.length;
  const my=frames.reduce((s,f)=>s+f.subject[1]-f.camera[1],0)/frames.length;
  let best=null;
  for(let fov=fovDeg;fov<=maxFovDeg;fov+=2)
    for(let k=0;k<=10;k++){const shift=[mx*k/10,my*k/10];
      if(Math.hypot(...shift)>maxShift)continue;
      const rows=projectFrames(frames,fov,aspect,shift);
      const minMargin=Math.min(...rows.map(r=>
        r.behind?-Infinity:r.margin-(1-safe)));
      if(minMargin<0)continue;
      const cost=(fov-fovDeg)/50+Math.hypot(...shift)/10;
      if(!best||cost<best.cost)best={status:'REPAIRED',fovDeg:fov,
        shift,minMargin,cost}}
  return best??{status:'INCONCLUSIVE',minMargin:before.minMargin,
    firstExit:before.firstExit}}

// 3. Blind-box torque identification: forward signature per candidate,
// ranked RMS match; within-noise runner-up = honestly indistinguishable.
export function torqueSignature({mass,com,inertia},trajectory,g=9.81){
  fin(mass,'mass');fin(inertia,'inertia');fin(g,'g');
  if(mass<=0||inertia<0)bad('object params');
  if(!Array.isArray(com)||com.length!==2||com.some(x=>!Number.isFinite(x)))
    bad('com');
  if(!Array.isArray(trajectory)||!trajectory.length)bad('trajectory');
  return trajectory.map(({theta,alpha=0})=>{fin(theta,'theta');
    fin(alpha,'alpha');
    const x=com[0]*Math.cos(theta)-com[1]*Math.sin(theta);
    return -mass*g*x+inertia*alpha})}
const rms=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length);
export function identifyByTorque(candidates,trajectory,observed,noise=0.01){
  if(!Array.isArray(candidates)||candidates.length<2)bad('candidates>=2');
  if(!Array.isArray(observed)||observed.length!==trajectory.length)
    bad('observed length');
  fin(noise,'noise');if(noise<0)bad('noise>=0');
  const sigs=candidates.map(c=>({id:c.id,
    sig:torqueSignature(c,trajectory)}));
  const ranked=sigs.map(({id,sig})=>({id,
    error:rms(sig.map((v,i)=>v-observed[i]))}))
    .sort((a,b)=>a.error-b.error);
  const confusionPairs=[];
  for(let i=0;i<sigs.length;i++)for(let j=i+1;j<sigs.length;j++)
    if(rms(sigs[i].sig.map((v,k)=>v-sigs[j].sig[k]))<=2*noise)
      confusionPairs.push([sigs[i].id,sigs[j].id]);
  const ambiguous=ranked.length>1&&
    ranked[1].error-ranked[0].error<=noise;
  return{best:ambiguous?null:ranked[0].id,ambiguous,ranked,
    confusionPairs}}

// 4. Log-scale ladder: decade rungs with representation tier and float32
// origin-rebase error; zoom audit bounds occupancy jumps between rungs.
export function logScaleAt(exp){
  fin(exp,'exp');
  const representation=exp<-9?'particle':exp<-3?'micro-mesh':
    exp<2?'mesh':exp<7?'instanced-tiles':exp<14?'impostor-field':
    'cosmic-web-points';
  const sizeM=10**exp;
  return{exp,decade:Math.floor(exp),sizeM,representation,
    float32ErrorM:sizeM*2**-23,
    rebaseNeeded:sizeM*2**-23>sizeM*0.001}}
export function logZoomAudit(samples,maxJump=0.15){
  if(!Array.isArray(samples)||samples.length<2)bad('samples>=2');
  fin(maxJump,'maxJump');
  let worst=0,monotonic=true;
  for(let i=1;i<samples.length;i++){
    fin(samples[i].exp,'exp');fin(samples[i].occupancy,'occupancy');
    if(samples[i].exp===samples[i-1].exp)monotonic=false;
    worst=Math.max(worst,
      Math.abs(samples[i].occupancy-samples[i-1].occupancy))}
  const decades=Math.abs(samples[samples.length-1].exp-samples[0].exp);
  return{pass:worst<=maxJump&&monotonic,worstJump:worst,decades,
    rungs:samples.map(s=>logScaleAt(s.exp).representation)}}

// 5. Observer sensory model: deterministic perceptual transform of the
// same world samples; provenance tag mandatory, world itself unchanged.
export function observerTransform(samples,observer){
  if(!Array.isArray(samples))bad('samples');
  const{channelWeights,motionGain=1,fovDeg=60,eyeHeight=1.6,
    provenance}=observer??{};
  if(!['measured','estimated','artistic'].includes(provenance))
    bad('observer provenance must be measured/estimated/artistic');
  if(!Array.isArray(channelWeights)||channelWeights.length!==3||
    channelWeights.some(w=>!Number.isFinite(w)||w<0))bad('channelWeights');
  fin(motionGain,'motionGain');fin(fovDeg,'fovDeg');fin(eyeHeight,'eyeHeight');
  if(fovDeg<=0||fovDeg>=180||eyeHeight<0)bad('observer params');
  const sizeFactor=Math.tan(Math.PI/6)/Math.tan(fovDeg*Math.PI/360);
  return{worldUnchanged:true,provenance,eyeHeight,sizeFactor,
    samples:samples.map(s=>{if(!Array.isArray(s.rgb)||s.rgb.length!==3)
        bad('rgb');
      return{rgb:s.rgb.map((c,i)=>clamp(c*channelWeights[i],0,1)),
        motion:(s.motion??0)*motionGain,
        apparentSize:(s.size??1)*sizeFactor}})}}

// 6. ESP32 manufacturing fit: registered, NOT done. The pack is an
// engine-agnostic visual/interaction spec layer; CAD tolerance/print
// acceptance is out of scope (spec/geometry-theory). This gate exists
// so the request fails closed instead of producing a fake fit verdict.
export function manufacturingScopeGate(request={}){
  return{inScope:false,status:'REGISTERED_NOT_DONE',
    request:request.kind??'manufacturing-fit',
    reason:'制造配合验收(公差/卡扣/打印干涉)与技能包视觉规格定位冲突,'+
      '登记不做,见 spec/opus56-atlas-mechanisms.md §6'}}

// 7. Physical-time parameterisation: state is an analytic function of a
// real year (e.g. nebula expansion since epoch), audited against
// observations; years before the epoch are refused, not extrapolated.
export function physicalTimeState({epochYear,year,ratePerYear,
    initialRadius=0}={}){
  fin(epochYear,'epochYear');fin(year,'year');fin(ratePerYear,'rate');
  fin(initialRadius,'initialRadius');
  if(year<epochYear)bad('year before epoch: no extrapolation');
  return{year,age:year-epochYear,
    radius:initialRadius+ratePerYear*(year-epochYear)}}
export function physicalTimeAudit(params,observations,tolerance=0.05){
  if(!Array.isArray(observations)||!observations.length)bad('observations');
  fin(tolerance,'tolerance');if(tolerance<=0)bad('tolerance>0');
  const rows=observations.map(o=>{fin(o.radius,'observed radius');
    const predicted=physicalTimeState({...params,year:o.year}).radius;
    const relResidual=o.radius===0?Math.abs(predicted):
      Math.abs(predicted-o.radius)/Math.abs(o.radius);
    return{year:o.year,predicted,observed:o.radius,relResidual,
      pass:relResidual<=tolerance}});
  return{pass:rows.every(r=>r.pass),rows,
    worst:Math.max(...rows.map(r=>r.relResidual))}}

// 8. Domino event music: path spacing -> wavefront arrival times,
// lateral position quantised onto a pentatonic scale; over-wide gaps
// break the chain and downstream dominoes are reported unreachable.
export function dominoNotes(points,{waveSpeed=1.2,maxGap=0.5,
    baseMidi=60,lateralRange=2}={}){
  if(!Array.isArray(points)||points.length<2)bad('points>=2');
  fin(waveSpeed,'waveSpeed');fin(maxGap,'maxGap');
  if(waveSpeed<=0||maxGap<=0||lateralRange<=0)bad('domino params');
  const scale=[0,2,4,7,9];let t=0,broken=false;const notes=[],breaks=[];
  points.forEach((p,i)=>{v3(p,'point');
    if(i>0){const d=Math.hypot(p[0]-points[i-1][0],
        p[1]-points[i-1][1],p[2]-points[i-1][2]);
      if(d>maxGap&&!broken){broken=true;breaks.push(i)}
      t+=d/waveSpeed}
    const deg=clamp(Math.round((p[1]/lateralRange+0.5)*9),0,9);
    notes.push({index:i,time:t,reachable:!broken,
      midi:baseMidi+scale[deg%5]+12*Math.floor(deg/5)})});
  return{notes,breaks,playable:notes.filter(n=>n.reachable).length,
    duration:t}}

// 9. Mobius walking frame: position repeats after one loop while the
// normal flips (odd twists); face parity derives from loop count, day
// phase binds to total arc so the second loop is the night side.
export function mobiusFrame(s,v=0,{radius=2,width=1,twists=1}={}){
  fin(s,'s');fin(v,'v');fin(radius,'radius');fin(width,'width');
  if(radius<=0||width<=0||Math.abs(v)>width/2)bad('mobius params');
  if(!Number.isInteger(twists)||twists<1)bad('twists');
  const pos=(u,w)=>{const r=radius+w*Math.cos(twists*u/2);
    return[r*Math.cos(u),r*Math.sin(u),w*Math.sin(twists*u/2)]};
  const p=pos(s,v),e=1e-6;
  const du=pos(s+e,v).map((x,i)=>(x-pos(s-e,v)[i])/(2*e));
  const dv=pos(s,v+e).map((x,i)=>(x-pos(s,v-e)[i])/(2*e));
  let n=[du[1]*dv[2]-du[2]*dv[1],du[2]*dv[0]-du[0]*dv[2],
    du[0]*dv[1]-du[1]*dv[0]];
  const nl=Math.hypot(...n);n=n.map(x=>x/nl);
  const tl=Math.hypot(...du);
  const loops=Math.floor(s/(2*Math.PI));
  return{position:p,normal:n,tangent:du.map(x=>x/tl),
    face:((loops%2)+2)%2,loops,
    dayPhase:((s/(4*Math.PI))%1+1)%1}}

// 10. Annotation anchoring: beat-driven active set, facing-based fade,
// greedy label placement (priority first, four candidate slots, placed
// labels never overlap; overflow degrades to numbered points).
export function annotationLayout(annotations,{width=800,height=600,
    beat=null}={}){
  if(!Array.isArray(annotations))bad('annotations');
  fin(width,'width');fin(height,'height');
  const active=annotations.filter(a=>beat===null||!a.beats||
    a.beats.includes(beat));
  const placed=[],degraded=[];
  const overlap=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&
    a.y<b.y+b.h&&b.y<a.y+a.h;
  for(const a of [...active].sort((x,y)=>(y.priority??0)-(x.priority??0))){
    fin(a.x,'anchor x');fin(a.y,'anchor y');
    const w=a.labelW??90,h=a.labelH??24;
    const fade=clamp(((a.normalDot??1)+0.2)/0.4,0,1);
    const slots=[[a.x+12,a.y-h/2],[a.x-w-12,a.y-h/2],
      [a.x-w/2,a.y-h-12],[a.x-w/2,a.y+12]];
    const slot=slots.map(([x,y])=>({x,y,w,h})).find(r=>
      r.x>=0&&r.y>=0&&r.x+r.w<=width&&r.y+r.h<=height&&
      !placed.some(p=>overlap(r,p.rect)));
    if(slot)placed.push({id:a.id,rect:slot,opacity:fade,
      anchor:[a.x,a.y]});
    else degraded.push(a.id)}
  return{placed,degraded,activeIds:active.map(a=>a.id),
    overlaps:0}}

// 11a. Crowd warmth + thousand-tier allocation (merged partials).
export function crowdWarmthStep(agents,fire,dt=1){
  if(!Array.isArray(agents)||!agents.length)bad('agents');
  fin(fire?.x,'fire x');fin(fire?.y,'fire y');fin(fire?.radius,'radius');
  fin(fire?.power,'power');fin(dt,'dt');
  if(fire.radius<=0||dt<=0)bad('warmth params');
  const next=agents.map(a=>{fin(a.x,'x');fin(a.y,'y');fin(a.energy,'energy');
    const d=Math.hypot(a.x-fire.x,a.y-fire.y);
    const heat=fire.power*Math.exp(-d/fire.radius);
    return{...a,energy:clamp(a.energy+(heat-0.05)*dt,0,1),dist:d}});
  return{agents:next,
    warm:next.filter(a=>a.dist<=fire.radius).length,
    cold:next.filter(a=>a.energy<0.3).length,
    meanEnergy:next.reduce((s,a)=>s+a.energy,0)/next.length}}
export function crowdTierPlan(count){
  if(!Number.isInteger(count)||count<0)bad('count');
  // Near agents fully simulated (capped), rest split instanced/impostor;
  // allocation always sums exactly to count.
  const near=Math.min(count,200);
  const rest=count-near,mid=Math.round(rest*0.6);
  return{near,mid,far:rest-mid,total:count,
    tiers:count<=200?'all-simulated':count<=2000?'sim+instanced':
      'sim+instanced+impostor'}}

// 11b. Generic flocking step + unique chase assignment.
export function flockStep(agents,target,{dt=0.1,maxSpeed=3,
    separation=0.6}={}){
  if(!Array.isArray(agents)||!agents.length)bad('agents');
  fin(dt,'dt');fin(maxSpeed,'maxSpeed');
  const c=[0,1].map(k=>agents.reduce((s,a)=>s+a.pos[k],0)/agents.length);
  const mv=[0,1].map(k=>agents.reduce((s,a)=>s+a.vel[k],0)/agents.length);
  let minPair=Infinity;
  const next=agents.map((a,i)=>{
    let fx=(c[0]-a.pos[0])*0.5+(mv[0]-a.vel[0])*0.8,
        fy=(c[1]-a.pos[1])*0.5+(mv[1]-a.vel[1])*0.8;
    agents.forEach((b,j)=>{if(i===j)return;
      const dx=a.pos[0]-b.pos[0],dy=a.pos[1]-b.pos[1];
      const d=Math.hypot(dx,dy);minPair=Math.min(minPair,d);
      if(d>1e-9&&d<separation){fx+=dx/d*(separation-d)*4;
        fy+=dy/d*(separation-d)*4}});
    if(target){fx+=(target[0]-a.pos[0])*0.3;fy+=(target[1]-a.pos[1])*0.3}
    let vx=a.vel[0]+fx*dt,vy=a.vel[1]+fy*dt;
    const sp=Math.hypot(vx,vy);
    if(sp>maxSpeed){vx*=maxSpeed/sp;vy*=maxSpeed/sp}
    return{pos:[a.pos[0]+vx*dt,a.pos[1]+vy*dt],vel:[vx,vy]}});
  return{agents:next,minPairDist:agents.length>1?minPair:null}}
export function chaseAssign(hunters,targets){
  if(!Array.isArray(hunters)||!Array.isArray(targets))bad('chase inputs');
  const pairs=[];
  hunters.forEach((h,i)=>targets.forEach((t,j)=>
    pairs.push({i,j,d:Math.hypot(h[0]-t[0],h[1]-t[1])})));
  pairs.sort((a,b)=>a.d-b.d);
  const usedH=new Set(),usedT=new Set(),out=[];
  for(const p of pairs)if(!usedH.has(p.i)&&!usedT.has(p.j)){
    usedH.add(p.i);usedT.add(p.j);out.push(p)}
  return{assignments:out,unassignedHunters:hunters.length-out.length,
    unassignedTargets:targets.length-out.length}}

// 11c. Cockpit frame: foreground occlusion union (grid-sampled, overlaps
// counted once), per-layer parallax, instrument source binding audit.
export function cockpitFrame({frameRects,viewport,layers=[],
    instruments=[],stateSources=[],cameraMove=[0,0]}={}){
  if(!Array.isArray(frameRects))bad('frameRects');
  fin(viewport?.w,'viewport w');fin(viewport?.h,'viewport h');
  const N=100;let covered=0;
  for(let i=0;i<N;i++)for(let j=0;j<N;j++){
    const x=(i+0.5)/N*viewport.w,y=(j+0.5)/N*viewport.h;
    if(frameRects.some(r=>x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h))
      covered++}
  const occlusion=covered/(N*N);
  const known=new Set(stateSources);
  const unbound=instruments.filter(x=>!known.has(x.source))
    .map(x=>x.id);
  return{occlusion,visibleFraction:1-occlusion,
    parallax:layers.map(l=>({name:l.name,
      offset:cameraMove.map(m=>m/(1+(l.depth??0)))})),
    unboundInstruments:unbound,pass:unbound.length===0&&occlusion<0.6}}

// 11d. Cabin graph: one graph drives exterior shell + interior path.
export function cabinGraphAudit(modules,entryId){
  if(!Array.isArray(modules)||!modules.length)bad('modules');
  const byId=new Map();const problems=[];
  for(const m of modules){if(byId.has(m.id))problems.push('dup '+m.id);
    byId.set(m.id,m);
    if(m.kind==='cabin'&&!(m.exterior&&m.interior))
      problems.push('cabin not both sides '+m.id)}
  for(const m of modules)for(const c of m.connects??[]){
    if(!byId.has(c))problems.push('dangling '+m.id+'->'+c);
    else if(!(byId.get(c).connects??[]).includes(m.id))
      problems.push('asymmetric '+m.id+'->'+c)}
  const seen=new Set(),queue=[entryId??modules[0].id];
  while(queue.length){const id=queue.pop();
    if(seen.has(id)||!byId.has(id))continue;seen.add(id);
    queue.push(...(byId.get(id).connects??[]))}
  const unreachable=modules.filter(m=>m.interior&&!seen.has(m.id))
    .map(m=>m.id);
  return{pass:problems.length===0&&unreachable.length===0,
    problems,unreachable,reachable:seen.size}}

// 11e. Avalanche front as dynamic pursuer: analytic catch time.
export function avalancheFront({frontX,speed,accel=0,playerX,
    playerSpeed,t=0}={}){
  for(const[n,x]of Object.entries({frontX,speed,accel,playerX,
    playerSpeed,t}))fin(x,n);
  if(playerX<frontX)bad('player already behind front');
  const frontAt=frontX+speed*t+0.5*accel*t*t;
  const gap0=playerX-frontX,relV=playerSpeed-speed;
  // gap(t)=gap0+relV*t-0.5*accel*t^2 = 0
  let catchTime=null;
  if(accel>0){const disc=relV*relV+2*accel*gap0;
    catchTime=(relV+Math.sqrt(disc))/accel}
  else if(relV<0)catchTime=gap0/-relV;
  return{frontAt,gap:playerX+playerSpeed*t-frontAt,catchTime,
    escapes:catchTime===null}}

// 11f. Audio navigation cue: bearing -> pan/gain/pitch; directly-behind
// is ambiguous in stereo and must be flagged, not faked.
export function audioNavCue({listener,target}={}){
  fin(listener?.x,'listener x');fin(listener?.y,'listener y');
  fin(listener?.headingDeg,'headingDeg');
  fin(target?.x,'target x');fin(target?.y,'target y');
  const dx=target.x-listener.x,dy=target.y-listener.y;
  const dist=Math.hypot(dx,dy);
  let rel=Math.atan2(dy,dx)*180/Math.PI-listener.headingDeg;
  rel=((rel+540)%360)-180;
  const rad=rel*Math.PI/180;
  return{distance:dist,relativeBearingDeg:rel,
    pan:Math.sin(rad),gain:1/(1+dist/10),
    pitchHz:440+220*Math.max(0,Math.cos(rad)),
    behind:Math.abs(rel)>90,ambiguous:Math.abs(Math.abs(rel)-180)<15}}
