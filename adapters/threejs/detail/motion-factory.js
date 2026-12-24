// detail/motion-factory @bound PARTIAL — see spec/motion-factory-mechanisms.md
// Code-vs-generated routing + intake/cleanup/review accounts (original).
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
