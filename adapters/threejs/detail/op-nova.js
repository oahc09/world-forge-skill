// detail/op-nova @approx PARTIAL — see spec/op-nova-mechanisms.md
// AI-native game engine production accounts (original): deterministic battle
// solvability graph, draft/apply gate with optimistic concurrency, per-kind
// model dispatch with failure classes, queue preview/batch discipline,
// export reference closure + platform budget, import loss declaration.
// Source ZSeven-W/op-nova (MIT, read-only README/docs/example JSON);
// engine not run, no code or assets absorbed.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};

// 1. Battle rules validation + deterministic step. Kill cancels retaliation;
// rage adds once enemy at/below half hp; energy signed delta, start 2 cap 5.
export function validateBattle(r){
  if(!r||!Array.isArray(r.skills)||r.skills.length!==3)bad('skills=3');
  if(!Array.isArray(r.waves)||r.waves.length<1||r.waves.length>5)bad('waves 1..5');
  if(!Number.isInteger(r.hp)||r.hp<1||r.hp>999)bad('hp');
  if(!Number.isInteger(r.turns)||r.turns<1||r.turns>40)bad('turns');
  for(const s of r.skills){for(const k of['damage','guard','heal'])
    if(!Number.isInteger(s[k])||s[k]<0||s[k]>300)bad(k);
    if(!Number.isInteger(s.energy)||s.energy<-5||s.energy>5)bad('energy')}
  if(!r.skills.some(s=>s.energy>=0))bad('need non-cost skill');
  if(!r.skills.some(s=>s.damage>0))bad('need damage skill');
  for(const w of r.waves){if(!Number.isInteger(w.hp)||w.hp<1)bad('wave hp');
    if(!Array.isArray(w.pattern)||w.pattern.length<1||w.pattern.length>10)bad('pattern');
    if(w.pattern.some(v=>!Number.isInteger(v)||v<0||v>300))bad('pattern v');
    if(!Number.isInteger(w.rage)||w.rage<0||w.rage>100)bad('rage')}
  return true}
export function battleStart(r){validateBattle(r);
  return{turn:1,wave:0,hp:r.hp,enemy:r.waves[0].hp,energy:2,beat:0}}
export function battleThreat(r,s){const w=r.waves[s.wave];
  return w.pattern[s.beat%w.pattern.length]+(s.enemy*2<=w.hp?w.rage:0)}
export function battleStep(r,s,i){const sk=r.skills[i];if(!sk)bad('skill idx');
  if(s.energy+sk.energy<0)bad('energy insufficient');
  const n={...s,energy:Math.min(5,s.energy+sk.energy),
    hp:Math.min(r.hp,s.hp+sk.heal),enemy:s.enemy-sk.damage};
  if(n.enemy<=0){ // kill cancels retaliation; advance wave or win
    if(s.wave+1>=r.waves.length)return{...n,wave:s.wave,enemy:0,turn:s.turn+1,outcome:1};
    return{turn:s.turn+1,wave:s.wave+1,hp:n.hp,enemy:r.waves[s.wave+1].hp,
      energy:n.energy,beat:0,outcome:0}}
  n.hp=Math.max(0,n.hp-Math.max(0,battleThreat(r,s)-sk.guard));
  n.beat=(s.beat+1)%r.waves[s.wave].pattern.length;n.turn=s.turn+1;
  n.outcome=n.hp<=0?-1:(n.turn>r.turns?-1:0);return n}

// 2. Solvability graph: BFS over deduped states, shortest winning action
// sequence (1-based) + reachable state count. Unsolvable is a verdict,
// not an error: AI-drafted rules must prove a winning strategy exists.
export function solveBattle(r){const start=battleStart(r);
  const key=s=>[s.turn,s.wave,s.hp,s.enemy,s.energy,s.beat].join(',');
  const seen=new Map([[key(start),{s:start,prev:null,act:0}]]);
  let frontier=[key(start)];
  while(frontier.length){const next=[];
    for(const k of frontier){const node=seen.get(k);
      for(let i=0;i<3;i++){let n;try{n=battleStep(r,node.s,i)}catch{continue}
        const nk=key(n);
        if(n.outcome===1){const acts=[i+1];let cur=node;
          while(cur.prev){acts.unshift(cur.act);cur=seen.get(cur.prev)}
          return{solvable:true,solution:acts,states:seen.size,
            finalHp:n.hp,winTurn:node.s.turn}}
        if(n.outcome===-1||seen.has(nk))continue;
        seen.set(nk,{s:n,prev:k,act:i+1});next.push(nk)}}
    frontier=next}
  return{solvable:false,solution:null,states:seen.size}}

// 3. Draft/apply gate: AI output lands as draft; only explicit apply writes
// the formal script, and only if the applied base hasn't moved since the
// draft was made (optimistic concurrency via expected hash).
export function draftGate({draftValid,draftBaseHash,currentHash,applied}){
  if(!draftValid)return{canApply:false,reason:'draft invalid'};
  if(draftBaseHash!==currentHash)return{canApply:false,reason:'base moved'};
  if(!applied)return{canApply:true,packagedAs:'asset-browser',
    reason:'unapplied draft never packages as game'};
  return{canApply:true,packagedAs:'game',reason:'applied script is package source'}}

// 4. Per-kind dispatch: priority list (<=8) then optional auto-fill from
// enabled+input-matching tools. Failure classes decide retry vs stop:
// exit/format/validation -> next candidate; timeout/conflict/save -> stop;
// ineligible (uninstalled/disabled/logged-out/incompatible) -> skip silently.
export function dispatchPlan({priority=[],auto=false,pool=[],retry=true}){
  if(priority.length>8)bad('priority <=8');
  const eligible=t=>t.installed&&t.enabled&&t.loggedIn&&t.inputMatch;
  let list=priority.filter(eligible);
  if(auto){const seen=new Set(list.map(t=>t.id));
    list=list.concat(pool.filter(t=>eligible(t)&&!seen.has(t.id)))}
  if(!list.length)return{stop:true,reason:auto?'no eligible tool':'empty list, auto off'};
  return{stop:false,candidates:retry?list:[list[0]]}}
export function dispatchFailure(kind){
  if(['exit','format','validation'].includes(kind))return'try-next';
  if(['timeout','conflict','save'].includes(kind))return'stop';
  if(['uninstalled','disabled','logged-out','incompatible'].includes(kind))return'skip';
  bad('failure kind')}

// 5. Queue discipline: preview never generates; batch runs independent
// asset tasks in parallel (1..3), battle merge only after asset stage;
// done items auto-uncheck, failed retry singly; never auto-apply/package.
export function queuePlan(tasks,{workers=2}={}){
  if(!Number.isInteger(workers)||workers<1||workers>3)bad('workers 1..3');
  const todo=tasks.filter(t=>t.selected&&t.status!=='done');
  const assets=todo.filter(t=>t.kind!=='battle');
  const battle=todo.filter(t=>t.kind==='battle');
  const waves=[];for(let i=0;i<assets.length;i+=workers)
    waves.push(assets.slice(i,i+workers).map(t=>t.id));
  return{previewOnly:false,waves,mergeAfter:battle.map(t=>t.id),
    autoApply:false,autoPackage:false,
    retryable:tasks.filter(t=>t.status==='failed').map(t=>t.id)}}

// 6. Export closure: package only assets the applied level references
// (deduped by content hash), numbered build dir + manifest; platform
// budget reserves headroom (e.g. mini-program single-package cap).
export function exportClosure({referenced,all,budgetBytes,reserveBytes=0}){
  const byHash=new Map();
  for(const a of referenced){fin(a.bytes,'bytes');
    if(!byHash.has(a.hash))byHash.set(a.hash,a)}
  const included=[...byHash.values()];
  const bytes=included.reduce((s,a)=>s+a.bytes,0);
  const excluded=all.filter(a=>!referenced.some(r=>r.hash===a.hash)).length;
  return{included:included.map(a=>a.id),bytes,excluded,
    fits:bytes+reserveBytes<=budgetBytes,
    headroom:budgetBytes-reserveBytes-bytes}}

// 7. Import audit: size/triangle caps + loss declaration. Static-pose
// import that drops texture/PBR/skeleton must say so, not silently degrade.
export function importAudit({bytes,triangles,keeps}){
  const problems=[];
  if(bytes>64*1024*1024)problems.push('over 64MiB');
  if(triangles>1500000)problems.push('over 1.5M triangles');
  const lost=['texture','pbr','skeleton'].filter(k=>!keeps?.[k]);
  return{ok:!problems.length,problems,lost,
    declare:lost.length?`static pose only; lost: ${lost.join(', ')}`:'full fidelity'}}

// 8. Perf compare discipline: same trajectory + quality, split draw /
// readback / encode; differing trajectory invalidates the comparison.
export function perfCompare(a,b){
  if(a.trajectory!==b.trajectory||a.quality!==b.quality)
    return{valid:false,reason:'trajectory/quality differ'};
  const d=k=>b[k]-a[k];
  return{valid:true,draw:d('drawMs'),readback:d('readbackMs'),
    encode:d('encodeMs'),total:d('drawMs')+d('readbackMs')+d('encodeMs')}}
