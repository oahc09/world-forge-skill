// detail/motion-factory @bound PARTIAL — see spec/motion-factory-mechanisms.md
// Code-vs-generated routing + intake/cleanup/review accounts (original).
import {loopPhase, instancePhase, flexBend} from '../systems/motion-system.js';
import {composeFields, sweptSphereVsSphere} from './distribution-runtime.js';
import {walkPhase, footCycle, twoLinkIK} from './leg-locomotion.js';
import {GAITS, bodyBob} from './animal-gait.js';
const bad=(m)=>{throw new RangeError(m)};
function fin(x,n){if(!Number.isFinite(x))bad(n+' must be finite');return x}
// The split is the decision: code builds structure, generated models
// supply faces/bodies, mocap supplies body motion. Code-keyed hero
// faces/bodies/walk cycles are the known failure shape.
export function routeAsset(kind){
  const table={
    wall:'code',prop:'code',terrain:'code',light:'code',camera:'code',
    'camera-motion':'code','prop-motion':'code',
    face:'image-to-3d',body:'image-to-3d',character:'image-to-3d',
    'body-motion':'mocap','solid-prop':'3d-builds',
  };
  if(!(kind in table))bad('unknown kind: '+kind);
  return{kind,route:table[kind],
    reason:table[kind]==='code'?'structure is code-shaped'
      :table[kind]==='image-to-3d'?'code faces/bodies come out blocky'
      :table[kind]==='mocap'?'code-keyed body motion reads stiff'
      :'solid object with dimensions, export then re-material'};
}
// Turnaround sheet gate: front/side/back, same pose, flat light, plain
// background, named identity details consistent across views. A single
// front view melts the back — that is what this gate exists to catch.
export function turnaroundAudit(views,details){
  const need=['front','side','back'];
  const missing=need.filter(v=>!views[v]);
  const issues=[];
  if(missing.length)issues.push('missing views: '+missing.join(','));
  if(!Array.isArray(details)||details.length<4||details.length>6)
    issues.push('identity details must list 4-6 items');
  for(const v of need){const s=views[v];if(!s)continue;
    if(s.pose!==views.front?.pose)issues.push(v+' pose differs');
    if(s.light!=='flat')issues.push(v+' light not flat');
    if(s.background!=='plain')issues.push(v+' background not plain');
    for(const d of details||[])
      if(!(s.details||[]).includes(d))issues.push(v+' missing detail: '+d);
  }
  return{ok:issues.length===0,issues};
}
// Intake: report before touching. Returns issues, mutates nothing.
export function intakeAudit(m){
  const issues=[];
  if(!(fin(m.triangles,'triangles')>0))issues.push('no triangles');
  if(fin(m.meshes,'meshes')<1)issues.push('no meshes');
  if(fin(m.nonManifold,'nonManifold')>0)issues.push('non-manifold edges: '+m.nonManifold);
  if(fin(m.loose,'loose')>0)issues.push('loose geometry: '+m.loose);
  if(Math.abs(fin(m.heightM,'heightM')-fin(m.targetHeightM,'targetHeightM'))>0.02)
    issues.push('height '+m.heightM+'m vs target '+m.targetHeightM+'m');
  const o=m.origin||[0,0,0];
  if(o.some(v=>Math.abs(fin(v,'origin'))>1e-6))issues.push('origin not at feet/zero');
  if(fin(m.texturePx,'texturePx')<512)issues.push('texture below 512px');
  return{ok:issues.length===0,issues,
    views:['front','side','back','face-closeup']};
}
// Cleanup order is fixed; silhouette change stops the line. Density is
// budgeted, not uniform: face/hands keep more than body.
export function cleanupPlan(parts,triBudget){
  if(!Array.isArray(parts)||!parts.length)bad('parts');
  fin(triBudget,'triBudget');if(triBudget<=0)bad('triBudget');
  const weight=p=>/face|hand/i.test(p)?3:1;
  const totalW=parts.reduce((a,p)=>a+weight(p),0);
  return{steps:['scale-origin','merge-vertices','recalc-normals',
      'nonmanifold-before-after','decimate','split-parts','keep-source'],
    keepSource:'SOURCE',
    density:Object.fromEntries(parts.map(p=>[p,
      Math.floor(triBudget*weight(p)/totalW)])),
    stopIf:'silhouette changes (show before/after side by side)'};
}
export function silhouetteGate(iouBeforeAfter,minIou=0.95){
  fin(iouBeforeAfter,'iou');fin(minIou,'minIou');
  return{ok:iouBeforeAfter>=minIou,iou:iouBeforeAfter,
    action:iouBeforeAfter>=minIou?'continue':'stop: silhouette changed'};
}
// Review loop: score against reference, fix ONLY the lowest dimension,
// never raise a score unless the render actually changed (hash differs).
export function reviewRound(scores,prevHash,hash){
  const dims=['silhouette','proportions','materials','light','composition'];
  for(const d of dims){fin(scores[d],d);
    if(scores[d]<0||scores[d]>10)bad('score domain '+d)}
  const lowest=dims.reduce((a,d)=>scores[d]<scores[a]?d:a,dims[0]);
  return{lowest,lowestScore:scores[lowest],
    allPass:dims.every(d=>scores[d]>=8),
    renderChanged:prevHash!==hash,
    scoreRaiseAllowed:prevHash!==hash};
}
export function reviewStop(rounds,maxRounds=5){
  if(!Array.isArray(rounds))bad('rounds');
  const last=rounds[rounds.length-1];
  if(last&&last.allPass)return{stop:true,why:'every dimension >= 8'};
  if(rounds.length>=maxRounds)return{stop:true,why:'round budget spent'};
  return{stop:false,why:'fix lowest dimension only'};
}
// Skipped/shrunk steps must be declared; silent narrowing is the defect.
export function skipReport(planned,done,declaredSkips=[]){
  const declared=new Set(declaredSkips.map(s=>s.step));
  const silent=planned.filter(p=>!done.includes(p)&&!declared.has(p));
  return{ok:silent.length===0,silent,
    declared:declaredSkips.map(s=>({step:s.step,why:s.why||'UNDECLARED-WHY'}))};
}
// Effort choice: cheapest tier meeting the score bar; author-reported
// tier numbers are inputs, not constants baked in here.
export function effortChoice(tiers,bar){
  if(!Array.isArray(tiers)||!tiers.length)bad('tiers');
  fin(bar,'bar');
  const ok=tiers.filter(t=>fin(t.score,'score')>=bar)
    .sort((a,b)=>fin(a.cost,'cost')-fin(b.cost,'cost'));
  return ok.length?{tier:ok[0].name,cost:ok[0].cost,score:ok[0].score}
                   :{tier:null,why:'no tier meets bar '+bar};
}

// 运动参考核 @approx。单位 m, kg, s, rad，Y 向上。§7 的约束与近似适用。
function positive(v,name){
  if(fin(v,name)<=0)bad(name+' must be positive');
  return v;
}
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
function vec3(v){
  if(!Array.isArray(v)||v.length!==3||![v[0],v[1],v[2]].every(Number.isFinite))bad('expected xyz');
  return v;
}

// T39 两个匀速运动球。先在 B 的随动系找首撞，再还原世界接触点。
export function movingContact(a,b){
  for(const s of [a,b]){
    vec3(s.from);vec3(s.to);positive(s.radius,'radius');
  }
  const travel=b.to.map((x,i)=>x-b.from[i]);
  const hit=sweptSphereVsSphere({from:a.from,to:a.to.map((x,i)=>x-travel[i]),
    radius:a.radius,center:b.from,obstacleRadius:b.radius});
  if(!hit.hit)return hit;
  const center=hit.point.map((x,i)=>x+travel[i]*hit.t);
  return {...hit,center,point:center.map((x,i)=>x-hit.normal[i]*a.radius)};
}

// T40/41 平面定长杆链，绝对角由 +Y 向 +X 为正。根固定，父子扭簧
// 反力矩成对，限位消掉相对外向速度，末端惯性可反向带动上游。
// 低刚度表示绳，高刚度表示枝。不是含平动惯性矩阵的通用刚体引擎。
export function stepFlexChain(links,dt,{root=0,gravity=9.81,wind=0}={}){
  if(!Array.isArray(links)||!links.length)bad('empty links');
  positive(dt,'dt');fin(root,'root');fin(wind,'wind');fin(gravity,'gravity');
  const chain=links.map(({angle=root,velocity=0,length=1,mass=1,rest=0,
    limit=Math.PI,stiffness=12,damping=.6,torque=0})=>{
    positive(length,'length');positive(mass,'mass');positive(limit,'limit');
    if(![angle,velocity,rest,stiffness,damping,torque].every(Number.isFinite)
      ||stiffness<0||damping<0)bad('invalid joint');
    return {angle,velocity,length,mass,rest,limit,stiffness,damping,torque,
      inertia:positive(mass*length*length/3,'inertia')};
  });
  let rate=0;
  chain.forEach((l,i)=>{
    const inverse=1/l.inertia+(i?1/chain[i-1].inertia:0);
    rate=Math.max(rate,Math.sqrt(l.stiffness*inverse),l.damping*inverse,
      Math.sqrt((Math.abs(gravity)+Math.abs(wind))/l.length));
  });
  const n=Math.max(1,Math.ceil(dt*rate*8));
  if(!Number.isFinite(n)||n>4096)bad('joint step budget exceeded');
  const h=dt/n;
  for(let k=0;k<n;k++){
    const loads=chain.map(l=>l.torque+l.mass*l.length*.5*
      (gravity*Math.sin(l.angle)+wind*Math.cos(l.angle)));
    chain.forEach((l,i)=>{
      const p=chain[i-1];
      const torque=l.stiffness*(l.angle-(p?.angle??root)-l.rest)
        +l.damping*(l.velocity-(p?.velocity??0));
      loads[i]-=torque;
      if(p)loads[i-1]+=torque;
    });
    chain.forEach((l,i)=>{
      const p=chain[i-1],base=(p?.angle??root)+l.rest;
      l.velocity+=h*loads[i]/l.inertia;
      const next=l.angle+h*l.velocity;
      l.angle=clamp(next,base-l.limit,base+l.limit);
      const parentVelocity=p?.velocity??0;
      if((next-l.angle)*(l.velocity-parentVelocity)>0)l.velocity=parentVelocity;
      fin(l.angle,'angle');fin(l.velocity,'velocity');
    });
  }
  let x=0,y=0;
  return {links:chain,points:[[0,0],...chain.map(l=>{
    x+=Math.sin(l.angle)*l.length;y+=Math.cos(l.angle)*l.length;
    return [x,y];
  })],substeps:n};
}

// T42/43 箱体与一个水单元耦合。隐式求相对阻尼，水阻的反冲回写
// 有限质量的水单元。浮力由静水压支撑，避免静止漂浮也产生下沉流。
export function stepFloat({position,velocity,mass,area,height,waterY=0,flow=[0,0,0],
  waterMass=100,waterDrag=10,wind=[0,0,0],bedY=null,friction=.4,dt=1/120}){
  vec3(position);vec3(velocity);vec3(flow);vec3(wind);fin(waterY,'waterY');
  positive(mass,'mass');positive(area,'area');positive(height,'height');
  positive(dt,'dt');positive(waterMass,'waterMass');
  if(fin(friction,'friction')<0||fin(waterDrag,'waterDrag')<0)bad('negative drag/friction');
  const depth=clamp(waterY-position[1]+height*.5,0,height),wet=depth/height;
  const {forces,total}=composeFields({mass,velocity,params:{submergedVolume:depth*area,
    windVelocity:wind,windCoupling:.6*(1-wet),dragArea:area*(1-wet)}});
  const free=velocity.map((v,i)=>v+dt*total[i]/mass);
  const k=wet*waterDrag*dt;
  const drag=flow.map((v,i)=>k*(v-free[i])/(1+k*(1/mass+1/waterMass)));
  const nextFlow=flow.map((v,i)=>v-drag[i]/waterMass);
  const v=free.map((u,i)=>u+drag[i]/mass);
  const floor=bedY===null?null:fin(bedY,'bedY')+height*.5;
  const grounded=floor!==null&&position[1]+v[1]*dt<=floor;
  if(grounded){
    const speed=Math.hypot(v[0],v[2]);
    const keep=speed?Math.max(0,1+friction*Math.min(0,v[1])/speed):0;
    v[0]*=keep;v[2]*=keep;v[1]=Math.max(0,v[1]);
  }
  const next=position.map((p,i)=>p+v[i]*dt);
  if(grounded)next[1]=floor;
  return {position:vec3(next),velocity:vec3(v),flow:vec3(nextFlow),grounded,
    wet,forces,waterImpulse:drag.map(d=>-d),wake:Math.hypot(drag[0],drag[2])};
}

// T44 四足平地执行。步幅钟随位移推进，stance 的世界 X 锁定。
// 接触包络用作支撑权重，重心为躯干代理，腾空期不制造虚假接触。
export function sampleStride({distance,stride=1,gait='quad.walk',height=1,bodyLength=1.2}){
  positive(stride,'stride');positive(height,'height');positive(bodyLength,'bodyLength');
  if(!Object.hasOwn(GAITS,gait)||!gait.startsWith('quad.'))bad('expected quad gait');
  const phase=walkPhase(distance,stride),{phase:offsets,duty}=GAITS[gait];
  const hipY=height+bodyBob(gait,phase,height);
  const legs=offsets.map((offset,i)=>{
    const u=loopPhase(phase-offset,1);
    const foot=footCycle(u,duty,{stride,lift:.16*height});
    // 摆动期加 Hermite 斜率项，两端相对斜率同支撑期 -stride，
    // 世界坐标落地、离地水平足速均趋零。
    if(!foot.stance){
      const t=(u-duty)/(1-duty);
      foot.x-=stride*(1-duty)*t*(1-t)*(1-2*t);
    }
    const hipX=distance+(i<2?1:-1)*bodyLength*.5;
    const x=hipX+foot.x;
    const pose=twoLinkIK([hipX,hipY],[x,foot.y],height*.56,height*.56,i<2?-1:1);
    const contact=foot.stance&&pose.ok;
    return {id:['LF','RF','LH','RH'][i],x,y:foot.y,pose,contact,
      weight:contact?Math.sin(Math.PI*u/duty)**2:0};
  });
  const contacts=legs.filter(l=>l.contact);
  const weight=contacts.reduce((a,l)=>a+l.weight,0);
  const supportX=weight>1e-8?contacts.reduce((a,l)=>a+l.x*l.weight,0)/weight:null;
  const com=[distance+.08*legs.reduce((a,l)=>a+(l.x-distance)*l.weight,0),hipY];
  return {phase,legs,com,supportX,airborne:contacts.length===0,reachable:legs.every(l=>l.pose.ok)};
}

// T45 共享风速调制，子流相位解同步。同一时间可乱序取样，周期首尾
// 位置和导数连续。wake 仅为周期波纹的无量纲包络，非 stepFloat 冲量。
export function sampleDynamics({time,wind=1,seed=0,period=8}){
  fin(time,'time');fin(wind,'wind');positive(period,'period');
  if(!Number.isSafeInteger(seed))bad('integer seed required');
  const phase=loopPhase(time,period),u=phase*Math.PI*2;
  const surge=Math.sin(u*2+instancePhase(seed,0)),flutter=Math.sin(u*5+instancePhase(seed,1));
  const gust=fin(wind*(1+.34*surge+.12*flutter),'gust');
  const bend=.58*Math.tanh(flexBend(1,gust,3.1));
  const wake=Math.tanh(Math.abs(gust))*(.5+.5*Math.sin(u*3+instancePhase(seed,2)));
  return {phase,gust,bend,wake};
}
