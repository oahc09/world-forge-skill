import {test} from 'node:test';import assert from 'node:assert';
import {castBallistic,lineLedger,lureState,rodTipDeflection,fishEncounter,
 biteFairness,framingAudit,framingRepair,torqueSignature,
 identifyByTorque,logScaleAt,logZoomAudit,observerTransform,
 manufacturingScopeGate,physicalTimeState,physicalTimeAudit,dominoNotes,
 mobiusFrame,annotationLayout,crowdWarmthStep,crowdTierPlan,flockStep,
 chaseAssign,cockpitFrame,cabinGraphAudit,avalancheFront,audioNavCue}
 from '../adapters/threejs/detail/opus56-atlas.js';
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);

test('cast ballistic analytic range/flight time, wind shifts landing',()=>{
  const c=castBallistic({speed:20,angleDeg:45});
  near(c.range,400/9.81,1e-9);near(c.flightTime,2*20*Math.SQRT1_2/9.81,1e-9);
  assert.ok(castBallistic({speed:20,angleDeg:45,wind:3}).range>c.range);
  assert.throws(()=>castBallistic({speed:0,angleDeg:45}))});
test('line ledger: slack kills tension and signal; impossible line throws',()=>{
  const taut=lineLedger({rodTip:[0,1,0],lure:[3,1,4],lineOut:5,loadN:8});
  assert.equal(taut.distance,5);assert.equal(taut.tensionN,8);
  assert.equal(taut.signalLive,true);
  const slack=lineLedger({rodTip:[0,1,0],lure:[3,1,4],lineOut:7,loadN:8});
  assert.equal(slack.slack,2);assert.equal(slack.tensionN,0);
  assert.equal(slack.signalLive,false);
  assert.throws(()=>lineLedger({rodTip:[0,0,0],lure:[3,0,4],lineOut:4}))});
test('lure shallows with retrieve; rod tip readable only under load',()=>{
  assert.ok(lureState({reelSpeed:2}).depth<lureState({reelSpeed:0}).depth);
  assert.equal(rodTipDeflection(0).readable,false);
  assert.equal(rodTipDeflection(8).readable,true)});
test('fish encounter seeded reproducible with precursor lead floor',()=>{
  const a=fishEncounter(42),b=fishEncounter(42);
  assert.deepEqual(a,b);assert.ok(a.lead>=0.8);
  assert.ok(a.followAt<a.probeAt&&a.probeAt<a.biteAt);
  assert.equal(biteFairness([{id:'x',precursorAt:a.precursorAt,
    biteAt:a.biteAt,channel:a.channel}]).pass,true);
  const unfair=biteFairness([{id:'y',biteAt:5}]);
  assert.equal(unfair.pass,false);assert.deepEqual(unfair.violations,['y'])});
test('framing audit finds exit interval; static subject zero false alarm',()=>{
  const frames=[0,1,2,3].map(t=>({t,subject:[t*3,0,-10],
    camera:[0,0,0],radius:0.5}));
  const r=framingAudit(frames,{fovDeg:50,aspect:1});
  assert.equal(r.pass,false);assert.equal(r.firstExit,2);
  assert.ok(r.peakAngularSpeed>0);
  const still=framingAudit([{t:0,subject:[0,0,-10],camera:[0,0,0]}],
    {aspect:1});
  assert.equal(still.pass,true);assert.equal(still.firstExit,null)});
test('framing repair widens/shifts within budget, else INCONCLUSIVE',()=>{
  const frames=[0,1,2].map(t=>({t,subject:[3+t,0,-10],
    camera:[0,0,0],radius:0.5}));
  const fixed=framingRepair(frames,{fovDeg:40,aspect:1});
  assert.equal(fixed.status,'REPAIRED');assert.ok(fixed.minMargin>=0);
  const behind=[{t:0,subject:[0,0,5],camera:[0,0,0]}];
  assert.equal(framingRepair(behind,{aspect:1}).status,'INCONCLUSIVE')});
test('torque signature analytic; identical candidates indistinguishable',()=>{
  const traj=[{theta:0},{theta:Math.PI/2}];
  const sig=torqueSignature({mass:2,com:[0.1,0],inertia:0},traj);
  near(sig[0],-2*9.81*0.1,1e-9);near(sig[1],0,1e-9);
  const cands=[{id:'a',mass:2,com:[0.1,0],inertia:0.01},
    {id:'b',mass:2,com:[0.1,0],inertia:0.01},
    {id:'c',mass:5,com:[-0.2,0.1],inertia:0.05}];
  const obs=torqueSignature(cands[0],traj);
  const r=identifyByTorque(cands,traj,obs,0.01);
  assert.equal(r.ambiguous,true);assert.equal(r.best,null);
  assert.deepEqual(r.confusionPairs,[['a','b']]);
  const clear=identifyByTorque([cands[0],cands[2]],traj,obs,0.001);
  assert.equal(clear.best,'a')});
test('log scale ladder tiers + zoom jump audit',()=>{
  assert.equal(logScaleAt(-15).representation,'particle');
  assert.equal(logScaleAt(26).representation,'cosmic-web-points');
  assert.equal(logScaleAt(0).sizeM,1);
  const ok=logZoomAudit([{exp:-15,occupancy:0.4},{exp:0,occupancy:0.45},
    {exp:26,occupancy:0.5}]);
  assert.equal(ok.pass,true);assert.equal(ok.decades,41);
  assert.equal(logZoomAudit([{exp:0,occupancy:0.1},
    {exp:1,occupancy:0.9}]).pass,false)});
test('observer transform keeps world, provenance mandatory',()=>{
  const r=observerTransform([{rgb:[1,0.5,0.5],motion:2,size:1}],
    {channelWeights:[1,0.2,0.2],motionGain:1.5,provenance:'artistic'});
  assert.equal(r.worldUnchanged,true);
  assert.deepEqual(r.samples[0].rgb,[1,0.1,0.1]);
  assert.equal(r.samples[0].motion,3);
  assert.throws(()=>observerTransform([],{channelWeights:[1,1,1]}))});
test('esp32 manufacturing registered not done, fails closed',()=>{
  const r=manufacturingScopeGate({kind:'esp32-shell',toleranceMm:0.2});
  assert.equal(r.inScope,false);assert.equal(r.status,'REGISTERED_NOT_DONE')});
test('physical time: analytic radius, pre-epoch refused, residual audit',()=>{
  const p={epochYear:1054,ratePerYear:0.01,initialRadius:0};
  near(physicalTimeState({...p,year:2054}).radius,10,1e-9);
  assert.throws(()=>physicalTimeState({...p,year:1000}));
  const audit=physicalTimeAudit(p,[{year:2054,radius:10.2},
    {year:1554,radius:9}]);
  assert.equal(audit.pass,false);assert.equal(audit.rows[0].pass,true);
  assert.equal(audit.rows[1].pass,false)});
test('domino notes monotonic, in-scale, broken chain reported',()=>{
  const pts=[[0,0,0],[0.3,0.5,0],[0.6,1,0],[3,1,0],[3.3,0,0]];
  const r=dominoNotes(pts,{maxGap:0.7});
  assert.ok(r.notes.every((n,i)=>i===0||n.time>r.notes[i-1].time));
  assert.ok(r.notes.every(n=>[0,2,4,7,9].includes((n.midi-60)%12)));
  assert.deepEqual(r.breaks,[3]);assert.equal(r.playable,3);
  assert.equal(r.notes[4].reachable,false)});
test('mobius: one loop flips normal, two loops restore, night side',()=>{
  const a=mobiusFrame(0,0),b=mobiusFrame(2*Math.PI,0),
    c=mobiusFrame(4*Math.PI,0);
  a.position.forEach((x,i)=>near(x,b.position[i],1e-9));
  const dotAB=a.normal.reduce((s,x,i)=>s+x*b.normal[i],0);
  const dotAC=a.normal.reduce((s,x,i)=>s+x*c.normal[i],0);
  near(dotAB,-1,1e-6);near(dotAC,1,1e-6);
  assert.equal(b.face,1);near(b.dayPhase,0.5,1e-9);
  assert.throws(()=>mobiusFrame(0,2,{width:1}))});
test('annotation layout: no overlap, beat filter, overflow degrades',()=>{
  const anns=Array.from({length:6},(_,i)=>({id:'a'+i,x:400,y:300,
    priority:6-i,beats:[1]}));
  anns.push({id:'other-beat',x:100,y:100,beats:[2]});
  const r=annotationLayout(anns,{beat:1});
  assert.equal(r.activeIds.length,6);
  for(let i=0;i<r.placed.length;i++)for(let j=i+1;j<r.placed.length;j++){
    const A=r.placed[i].rect,B=r.placed[j].rect;
    assert.ok(!(A.x<B.x+B.w&&B.x<A.x+A.w&&A.y<B.y+B.h&&B.y<A.y+A.h))}
  assert.ok(r.degraded.length>0);
  const back=annotationLayout([{id:'x',x:100,y:100,normalDot:-1}],{});
  assert.equal(back.placed[0].opacity,0)});
test('crowd warmth heats near fire; tier plan sums exactly',()=>{
  const r=crowdWarmthStep([{x:0,y:0,energy:0.5},{x:50,y:0,energy:0.5}],
    {x:0,y:0,radius:5,power:0.4});
  assert.ok(r.agents[0].energy>r.agents[1].energy);
  assert.equal(r.warm,1);
  for(const n of[0,80,8800]){const p=crowdTierPlan(n);
    assert.equal(p.near+p.mid+p.far,n)}
  assert.equal(crowdTierPlan(8800).near,200)});
test('flock step speed-clamped; chase assignment unique',()=>{
  const agents=[{pos:[0,0],vel:[0,0]},{pos:[0.2,0],vel:[0,0]},
    {pos:[5,5],vel:[0,0]}];
  const r=flockStep(agents,[10,0],{maxSpeed:2});
  assert.ok(r.agents.every(a=>Math.hypot(...a.vel)<=2+1e-9));
  assert.ok(r.minPairDist>0);
  const asg=chaseAssign([[0,0],[10,0]],[[1,0],[9,0],[5,5]]);
  assert.equal(asg.assignments.length,2);
  assert.equal(new Set(asg.assignments.map(a=>a.j)).size,2)});
test('cockpit frame occlusion union, parallax, unbound instrument fails',()=>{
  const r=cockpitFrame({frameRects:[{x:0,y:0,w:50,h:100},
      {x:25,y:0,w:50,h:100}],viewport:{w:100,h:100},
    layers:[{name:'planet',depth:99},{name:'debris',depth:1}],
    instruments:[{id:'speed',source:'ship'},{id:'ghost',source:'none'}],
    stateSources:['ship'],cameraMove:[10,0]});
  near(r.occlusion,0.75,0.02); // overlap counted once, not 1.0
  assert.ok(r.parallax[0].offset[0]<r.parallax[1].offset[0]);
  assert.deepEqual(r.unboundInstruments,['ghost']);
  assert.equal(r.pass,false)});
test('cabin graph consistency: symmetric, both sides, reachable',()=>{
  const ok=cabinGraphAudit([
    {id:'hub',kind:'cabin',exterior:true,interior:true,connects:['lab']},
    {id:'lab',kind:'cabin',exterior:true,interior:true,connects:['hub']},
    {id:'panel',kind:'exterior',exterior:true,interior:false,
      connects:['hub']}],'hub');
  // panel->hub asymmetric on purpose below; first fix expectation:
  assert.equal(ok.pass,false);
  const good=cabinGraphAudit([
    {id:'hub',kind:'cabin',exterior:true,interior:true,
      connects:['lab','panel']},
    {id:'lab',kind:'cabin',exterior:true,interior:true,connects:['hub']},
    {id:'panel',kind:'exterior',exterior:true,interior:false,
      connects:['hub']}],'hub');
  assert.equal(good.pass,true);assert.equal(good.reachable,3);
  const cut=cabinGraphAudit([
    {id:'hub',kind:'cabin',exterior:true,interior:true,connects:[]},
    {id:'lab',kind:'cabin',exterior:true,interior:false,connects:[]}],
    'hub');
  assert.equal(cut.pass,false)});
test('avalanche front analytic catch time; faster player escapes',()=>{
  const r=avalancheFront({frontX:0,speed:10,playerX:100,playerSpeed:5});
  near(r.catchTime,20,1e-9);assert.equal(r.escapes,false);
  const esc=avalancheFront({frontX:0,speed:10,playerX:100,playerSpeed:12});
  assert.equal(esc.catchTime,null);assert.equal(esc.escapes,true);
  const acc=avalancheFront({frontX:0,speed:12,accel:1,playerX:100,
    playerSpeed:12});
  assert.ok(acc.catchTime>0&&acc.catchTime<20)});
test('audio nav cue pan/gain/pitch, behind flagged ambiguous',()=>{
  const ahead=audioNavCue({listener:{x:0,y:0,headingDeg:0},
    target:{x:10,y:0}});
  near(ahead.pan,0,1e-9);assert.equal(ahead.behind,false);
  assert.ok(ahead.pitchHz>600);
  const left=audioNavCue({listener:{x:0,y:0,headingDeg:0},
    target:{x:0,y:10}});
  near(left.pan,1,1e-9);
  const behind=audioNavCue({listener:{x:0,y:0,headingDeg:0},
    target:{x:-10,y:0}});
  assert.equal(behind.behind,true);assert.equal(behind.ambiguous,true);
  assert.ok(audioNavCue({listener:{x:0,y:0,headingDeg:0},
    target:{x:100,y:0}}).gain<ahead.gain)});
