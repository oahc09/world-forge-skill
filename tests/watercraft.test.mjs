import {test} from 'node:test';import assert from 'node:assert/strict';
import {craftStep,topSpeed,waveLaunch,airStep,makeTrick,trickStep,
 trickLanding,makeTapHold,tapHoldStep,sprayRate,landingSplash,MODES,
 makeRace,raceStep,debrisField} from '../adapters/threejs/detail/watercraft.js';
const run=(s,input,sec,dt=1/60)=>{for(let t=0;t<sec;t+=dt)s=craftStep(s,input,dt);return s};
const base={x:0,z:0,heading:0,v:0,vy:0,y:0};

test('喷射转向: 无油门低速几乎不转向, 给油才转',()=>{
 const idle=run({...base,v:1},{throttle:0,steer:1},1);
 const jet=run({...base,v:1},{throttle:1,steer:1},1);
 assert.ok(Math.abs(idle.heading)<0.15,`${idle.heading}`);
 assert.ok(jet.heading>0.5,`${jet.heading}`)});
test('终速解析: 长跑趋近 sqrt(thrust/drag), boost 更高',()=>{
 const a=run(base,{throttle:1},60), b=run(base,{throttle:1,boost:true},60);
 assert.ok(Math.abs(a.v-topSpeed())<0.5,`${a.v} vs ${topSpeed()}`);
 assert.ok(b.v>a.v+5)});
test('滑行抬升: 高速吃水浅于低速',()=>{
 const slow=craftStep({...base,v:2},{throttle:0.2},1/60);
 const fast=craftStep({...base,v:24},{throttle:1},1/60);
 assert.ok(fast.draft<slow.draft/4)});
test('倒车弱于前进, 倒车转向反号',()=>{
 const fwd=run(base,{throttle:1},3), rev=run(base,{throttle:-1},3);
 assert.ok(Math.abs(rev.v)<fwd.v/2);
 const r=run({...base,v:-3},{throttle:-1,steer:1},0.5);
 assert.ok(r.heading<0)});
test('波面腾空与弹道: 上坡高速离水, 腾空落回',()=>{
 const l=waveLaunch({v:20,slope:0.4,y:1.2,waveH:0.8});
 assert.ok(l.airborne&&l.vy>5);
 assert.ok(!waveLaunch({v:3,slope:0.05,y:0,waveH:0}).airborne);
 let s={...base,v:20,vy:l.vy,y:1.2};
 for(let t=0;t<3&&s.y>0;t+=1/60)s=airStep(s,1/60);
 assert.ok(s.y<=0.2&&s.z>10)});
test('特技账: 整圈对齐得分, 半圈落水摔且零分, 松手整平',()=>{
 let t=makeTrick();
 for(let i=0;i<84;i++)t=trickStep(t,{spin:1},1/60); // 260*1.4=364deg
 const land=trickLanding(t);
 assert.ok(land.clean&&land.score>=100&&land.tricks[0]==='spinX1'.toLowerCase().replace('x','x'));
 let h=makeTrick();
 for(let i=0;i<42;i++)h=trickStep(h,{flip:1},1/60); // ~182deg
 const crash=trickLanding(h);
 assert.ok(!crash.clean&&crash.score===0);
 let r=trickStep(makeTrick(),{roll:1},0.5);
 const before=Math.abs(r.roll);
 for(let i=0;i<60;i++)r=trickStep(r,{},1/60);
 assert.ok(Math.abs(r.roll)<before*0.1)});
test('点按跳/长按加速/shift只加速',()=>{
 let st=makeTapHold(),out;
 out=tapHoldStep(st,{down:true},0.1);st=out.state;
 assert.ok(!out.jump&&!out.boost);
 out=tapHoldStep(st,{down:false},0.016);
 assert.ok(out.jump&&!out.boost);
 st=makeTapHold();
 for(let i=0;i<30;i++){out=tapHoldStep(st,{down:true},1/60);st=out.state}
 assert.ok(out.boost);
 out=tapHoldStep(st,{down:false},0.016);
 assert.ok(!out.jump,'长按松开不补跳');
 out=tapHoldStep(makeTapHold(),{down:true,shift:true},0.05);
 assert.ok(out.boost&&!out.jump)});
test('水花账: 腾空零发射, 转向/boost 增发, 落水溅射随 vy',()=>{
 assert.equal(sprayRate({v:20,airborne:true}),0);
 assert.ok(sprayRate({v:20,steer:1})>sprayRate({v:20}));
 assert.ok(sprayRate({v:20,boost:true})>sprayRate({v:20}));
 assert.equal(landingSplash(-0.5),0);
 assert.ok(landingSplash(-8)>landingSplash(-3))});
test('模式账: trial 顺序过门计圈完成, 乱序不计, free 无圈',()=>{
 const gates=[[0,100],[100,100],[100,0]];
 let r=makeRace('trial',gates);
 r=raceStep(r,[100,100],1); assert.equal(r.next,0,'乱序不计');
 for(const g of gates)r=raceStep(r,g,1);
 assert.equal(r.lap,1); assert.equal(r.splits.length,1);
 for(const g of gates)r=raceStep(r,g,1);
 assert.ok(r.done&&r.lap===2);
 assert.equal(MODES.free.clock,false);
 assert.ok(MODES.challenge.swell>MODES.free.swell)});
test('漂浮物确定性散布避检查点, 域外抛错',()=>{
 const a=debrisField(7,24,300,[[0,0]]), b=debrisField(7,24,300,[[0,0]]);
 assert.deepEqual(a,b); assert.equal(a.length,24);
 assert.ok(a.every(p=>Math.hypot(p[0],p[1])>=20));
 assert.throws(()=>craftStep(base,{},1),RangeError);
 assert.throws(()=>makeRace('nope'),RangeError);
 assert.throws(()=>debrisField(1.5,3,100),RangeError)});
