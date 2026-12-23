import {test} from 'node:test'; import assert from 'node:assert';
import {framePlan,timingVerdict,roleHandoffVerdict,FILM_ROLES,
  springClosedForm,springOvershoot,springSettleTime,
  bt709TagVerdict,exportHardCheck,blindABVerdict}
  from '../adapters/threejs/detail/film-timing.js';

test('framePlan 10s30fps = 300 frames, endpoint excluded',()=>{
  const p=framePlan(10,30);
  assert.equal(p.count,300); assert.equal(p.isInteger,true);
  assert.equal(p.frameTime(0),0);
  assert.ok(Math.abs(p.lastT-299/30)<1e-12);
  assert.throws(()=>p.frameTime(300),RangeError); // 301st frame = endpoint, not exported
  assert.throws(()=>p.frameTime(-1),RangeError);
});
test('framePlan non-integer reported, not rounded',()=>{
  const p=framePlan(10,29.97);
  assert.equal(p.isInteger,false); assert.equal(p.count,null);
  assert.ok(Math.abs(p.exactFrames-299.7)<1e-9);
});
test('timingVerdict clean doc passes',()=>{
  const v=timingVerdict({durationSec:10,fps:30,
    shots:[{id:'a',start:0,dur:4},{id:'b',start:4,dur:6}],
    cues:[{t:0,kind:'hit'},{t:4.5,kind:'hit'}],
    events:[{t:9.9,kind:'flash'}]});
  assert.equal(v.pass,true); assert.equal(v.plan.count,300);
});
test('timingVerdict gap/overlap/unsorted/out-of-duration fail',()=>{
  const gap=timingVerdict({durationSec:10,fps:30,shots:[{id:'a',start:0,dur:4},{id:'b',start:5,dur:5}]});
  assert.equal(gap.pass,false); assert.ok(gap.issues.some(i=>i.kind==='shot-gap'));
  const bad=timingVerdict({durationSec:10,fps:30,shots:[{id:'a',start:0,dur:10}],
    cues:[{t:5,kind:'x'},{t:3,kind:'x'},{t:10,kind:'x'}]});
  assert.ok(bad.issues.some(i=>i.kind==='unsorted'));
  assert.ok(bad.issues.some(i=>i.kind==='out-of-duration')); // t=duration is next segment
  const frac=timingVerdict({durationSec:10,fps:29.97,shots:[{id:'a',start:0,dur:10}]});
  assert.ok(frac.issues.some(i=>i.kind==='non-integer-frames'));
});
test('roleHandoff four roles same timing version',()=>{
  const ok=roleHandoffVerdict(FILM_ROLES.map(role=>({role,artifact:role+'.out',timingVersion:'v3'})),'v3');
  assert.equal(ok.pass,true);
  const stale=roleHandoffVerdict([
    {role:'director',artifact:'timing.json'},
    {role:'builder',artifact:'frames/',timingVersion:'v2'},
    {role:'sound',artifact:'mix.wav',timingVersion:'v3'},
  ],'v3');
  assert.equal(stale.pass,false);
  assert.ok(stale.issues.some(i=>i.kind==='stale-timing'&&i.role==='builder'));
  assert.ok(stale.issues.some(i=>i.kind==='missing-role'&&i.role==='critic'));
});
test('springClosedForm underdamped overshoots to formula peak',()=>{
  const omega=10,zeta=0.3;
  const {overshootRatio,peakTime}=springOvershoot(omega,zeta);
  assert.ok(Math.abs(overshootRatio-Math.exp(-Math.PI*zeta/Math.sqrt(1-zeta*zeta)))<1e-12);
  const peak=springClosedForm(peakTime,{from:0,to:1,omega,zeta});
  assert.ok(Math.abs(peak-(1+overshootRatio))<1e-9);
  assert.equal(springClosedForm(0,{from:2,to:5,omega,zeta}),2);
  assert.ok(Math.abs(springClosedForm(5,{from:0,to:1,omega,zeta})-1)<1e-6);
});
test('springClosedForm critical/over no overshoot, pure function',()=>{
  for(const zeta of [1,1.5,2]){
    let prev=-Infinity;
    for(let t=0;t<=2;t+=0.05){
      const x=springClosedForm(t,{from:0,to:1,omega:8,zeta});
      assert.ok(x<=1+1e-12,`zeta ${zeta} overshoot at ${t}`);
      assert.ok(x>=prev-1e-12); prev=x;
    }
    assert.equal(springOvershoot(8,zeta).overshootRatio,0);
  }
  // same t, same value, any call order (scrub/parallel export safe)
  const a=springClosedForm(0.37,{from:0,to:1,omega:10,zeta:0.4});
  springClosedForm(2,{from:0,to:1,omega:10,zeta:0.4});
  assert.equal(springClosedForm(0.37,{from:0,to:1,omega:10,zeta:0.4}),a);
});
test('springClosedForm matches numeric integration',()=>{
  // semi-implicit Euler small dt as independent oracle
  const omega=12,zeta=0.45,dt=1/4800;
  let x=0,v=0;
  for(let t=0;t<0.5;t+=dt){ v+=(-omega*omega*(x-1)-2*zeta*omega*v)*dt; x+=v*dt; }
  assert.ok(Math.abs(x-springClosedForm(0.5,{from:0,to:1,omega,zeta}))<2e-3);
});
test('springSettleTime envelope, zeta0 infinity',()=>{
  assert.equal(springSettleTime(10,0),Infinity);
  const ts=springSettleTime(10,0.5,0.02);
  assert.ok(Math.abs(springClosedForm(ts,{from:0,to:1,omega:10,zeta:0.5})-1)<=0.02);
  assert.ok(springSettleTime(10,0.2)>springSettleTime(10,0.7));
});
test('bt709 tags full set, srgb transfer is wrong',()=>{
  assert.equal(bt709TagVerdict({primaries:'bt709',transfer:'bt709',matrix:'bt709',range:'tv'}).pass,true);
  assert.equal(bt709TagVerdict({primaries:'BT.709',transfer:'bt-709',matrix:'bt_709',range:'limited'}).pass,true);
  const srgb=bt709TagVerdict({primaries:'bt709',transfer:'srgb',matrix:'bt709',range:'tv'});
  assert.equal(srgb.pass,false); assert.ok(srgb.issues.some(i=>i.field==='transfer'));
  const untagged=bt709TagVerdict({primaries:'bt709',transfer:'bt709',matrix:'bt709'});
  assert.equal(untagged.pass,false); assert.ok(untagged.issues.some(i=>i.kind==='untagged'));
  const wrongRange=bt709TagVerdict({primaries:'bt709',transfer:'bt709',matrix:'bt709',range:'pc'});
  assert.equal(wrongRange.pass,false);
});
test('exportHardCheck all mechanical gates',()=>{
  const timing={durationSec:10,fps:30,shots:[{id:'a',start:0,dur:10}],cues:[{t:1,kind:'hit'}]};
  const tags={primaries:'bt709',transfer:'bt709',matrix:'bt709',range:'tv'};
  assert.equal(exportHardCheck({timing,exportedFrames:300,colorTags:tags,audioDurationSec:10.02}).pass,true);
  const extra=exportHardCheck({timing,exportedFrames:301,colorTags:tags});
  assert.equal(extra.pass,false);
  assert.ok(extra.checks.some(c=>c.name==='frame-count'&&!c.pass));
  const drift=exportHardCheck({timing,exportedFrames:300,colorTags:tags,audioDurationSec:10.5});
  assert.ok(drift.checks.some(c=>c.name==='av-duration'&&!c.pass));
});
test('blindAB flip consistency, position bias voided',()=>{
  const v=blindABVerdict([
    {id:'a',first:'left',flipped:'right'},  // A both times
    {id:'b',first:'right',flipped:'left'},  // B both times
    {id:'c',first:'left',flipped:'left'},   // same side = bias
    {id:'d',first:'tie',flipped:'tie'},
  ]);
  assert.equal(v.aWins,1); assert.equal(v.bWins,1); assert.equal(v.ties,1);
  assert.equal(v.biased,1); assert.equal(v.pass,false);
  assert.ok(Math.abs(v.consistency-0.75)<1e-12);
});
test('domain errors throw, no silent clamp',()=>{
  assert.throws(()=>framePlan(0,30),RangeError);
  assert.throws(()=>springClosedForm(-1,{omega:10,zeta:0.5}),RangeError);
  assert.throws(()=>springClosedForm(1,{omega:0,zeta:0.5}),RangeError);
  assert.throws(()=>bt709TagVerdict({},{range:'full'}),RangeError);
});
