import {test} from 'node:test';import assert from 'node:assert';
import * as C from '../adapters/threejs/detail/pipeline-contracts.js';
test('coord:单位基保手性,Z翻转镜像须翻绕序',()=>{
  assert.equal(C.coordConversion([1,0,0,0,1,0,0,0,1]).handedness,'preserve');
  const m=C.coordConversion([1,0,0,0,1,0,0,0,-1]);
  assert.equal(m.handedness,'mirror');assert.ok(m.flipWinding);});
test('coord:Y-up->Z-up交换轴保手性',()=>{
  // (x,y,z)->(x,z,-y) det=+1
  assert.equal(C.coordConversion([1,0,0,0,0,-1,0,1,0]).det,1);});
test('coordDeclare:缺版本FAIL,镜像未声明FAIL,齐全PASS',()=>{
  assert.equal(C.coordDeclareVerdict({up:'Y',handedness:'right',unitMeters:1}).verdict,'FAIL');
  const base={up:'Y',handedness:'right',unitMeters:1,engineVersion:'three@0.170',
    conversionBasis:[1,0,0,0,1,0,0,0,-1]};
  assert.equal(C.coordDeclareVerdict(base).verdict,'FAIL');
  assert.equal(C.coordDeclareVerdict({...base,flipWindingDeclared:true}).verdict,'PASS');});
test('board:布局行主序,缺帧占位不塌缩',()=>{
  const b=C.planBoard(['a','b','c','d','e'],{cols:3});
  assert.equal(b.rows,2);assert.equal(b.cells[4].col,1);assert.equal(b.cells[4].row,1);});
test('boardVerdict:缺帧未声明FAIL,声明PARTIAL,重复FAIL',()=>{
  assert.equal(C.boardVerdict(['01','02'],['01']).verdict,'FAIL');
  assert.equal(C.boardVerdict(['01','02'],['01'],{declaredMissing:['02']}).verdict,'PARTIAL');
  assert.equal(C.boardVerdict(['01'],['01','01']).verdict,'FAIL');
  assert.equal(C.boardVerdict(['01'],['01']).coverage,1);});
test('keyframe:只拼头尾FAIL,均匀PASS',()=>{
  assert.equal(C.keyframeCoverage([0,10],10,3).verdict,'FAIL');
  assert.equal(C.keyframeCoverage([0,2.5,5,7.5,10],10,3).verdict,'PASS');});
test('ssim:同图=1,反相<0,常数图不NaN',()=>{
  const a=[0,.25,.5,.75,1];
  assert.equal(C.ssim(a,a),1);
  assert.ok(C.ssim(a,a.map(v=>1-v))<0.2);
  assert.ok(Number.isFinite(C.ssim([.5,.5],[.5,.5])));});
test('dualGate:快而坏FAIL,缺测PARTIAL,双过PASS',()=>{
  assert.equal(C.dualGateVerdict({ssim:.8,psnr:35,frameMs:8}).verdict,'FAIL');
  assert.equal(C.dualGateVerdict({ssim:.99,psnr:35}).verdict,'PARTIAL');
  assert.equal(C.dualGateVerdict({ssim:.99,psnr:35,frameMs:12}).verdict,'PASS');});
test('bottleneck:无信号unknown不猜',()=>{
  assert.equal(C.bottleneckClass({}).class,'unknown');
  assert.equal(C.bottleneckClass({aluUtil:.95,bwUtil:.4}).class,'alu-bound');
  assert.equal(C.bottleneckClass({regSpill:true}).class,'register-pressure');});
test('shot:单位漂移FAIL,齐全PASS,音画漂移>1帧FAIL',()=>{
  const s=[{id:'s1',durationSec:4,camera:{fovDeg:40},origin:[0,0,0],unitMeters:1,seed:7},
           {id:'s2',durationSec:6,camera:{fovDeg:35},origin:[0,0,0],unitMeters:1,seed:8}];
  assert.equal(C.shotContractVerdict(s).verdict,'PASS');
  assert.equal(C.shotContractVerdict([s[0],{...s[1],unitMeters:.01}]).verdict,'FAIL');
  assert.equal(C.avSyncVerdict(s,10,24).verdict,'PASS');
  assert.equal(C.avSyncVerdict(s,9.5,24).verdict,'FAIL');});

// --- 2026-12-22 深挖:极端/模糊输入与假PASS修复 ---
test('coord:归一化退化判据,剪切可见,域外抛错',()=>{
  // 均匀缩放 1e-4:det=1e-12 但健康,旧版与奇异不可分
  const tiny=C.coordConversion([1e-4,0,0,0,1e-4,0,0,0,1e-4]);
  assert.equal(tiny.handedness,'preserve');assert.equal(tiny.normalizedDet,1);
  // 第三轴落入前两轴平面:真退化
  assert.equal(C.coordConversion([1,0,1,0,1,1,0,0,1e-10]).handedness,'degenerate');
  // 剪切 det=1 但轴间 cos 暴露形变
  const shear=C.coordConversion([1,10,0,0,1,0,0,0,1]);
  assert.equal(shear.det,1);assert.ok(shear.axisCosMax>.99);
  assert.throws(()=>C.coordConversion([1,0,0,0,1,0,0,0]));
  assert.equal(C.coordDeclareVerdict({up:'banana',handedness:'banana',
    unitMeters:1,engineVersion:'x'}).verdict,'FAIL');
  assert.equal(C.coordDeclareVerdict({up:'Z',handedness:'left',
    unitMeters:.01,engineVersion:'x'}).verdict,'PASS');});
test('board/keyframe:未知帧与越界时刻不再假PASS',()=>{
  assert.equal(C.boardVerdict(['01'],['01','99']).verdict,'FAIL');
  assert.equal(C.boardVerdict(['01','01'],['01']).verdict,'FAIL');
  assert.throws(()=>C.planBoard(['a'],{cols:-2}));
  assert.throws(()=>C.planBoard(['a'],{cols:2.5}));
  assert.equal(C.keyframeCoverage([-1,5,11],10,6).verdict,'FAIL');
  assert.equal(C.keyframeCoverage([0,NaN,10],10,6).verdict,'FAIL');
  assert.equal(C.keyframeCoverage([0,5,10],10,0).verdict,'FAIL');});
test('ssim/psnr:异长与域外抛错,窗版暴露局部伪影',()=>{
  assert.throws(()=>C.ssim([.5,.5],[.5]));
  assert.throws(()=>C.ssim([NaN],[NaN]));
  assert.throws(()=>C.psnrOf([0,1],[0]));
  assert.throws(()=>C.ssim([2],[2]));
  const N=64,A=[],B=[];
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){const v=x/(N-1);A.push(v);B.push(v);}
  for(let y=30;y<34;y++)for(let x=30;x<34;x++)B[y*N+x]=1-B[y*N+x];
  const g=C.ssim(A,B),w=C.ssimWindowed(A,B,N,{win:8});
  assert.equal(C.ssimWindowed(A,A,N).mean,1);
  assert.ok(g>.999&&w.min<g-.05,`global=${g} winMin=${w.min}`); // 全局近1看不见坏块,min窗暴露
  assert.ok(w.mean>w.min);});
test('dualGate/bottleneck:域外值FAIL/unknown不冒充',()=>{
  assert.equal(C.dualGateVerdict({ssim:1.5,psnr:40,frameMs:-5}).verdict,'FAIL');
  assert.equal(C.dualGateVerdict({ssim:NaN,psnr:40,frameMs:8}).verdict,'FAIL');
  assert.equal(C.dualGateVerdict({ssim:.99,psnr:Infinity,frameMs:8}).verdict,'PASS');
  assert.equal(C.bottleneckClass({aluUtil:9,bwUtil:.1}).class,'unknown');
  assert.equal(C.bottleneckClass({occupancy:NaN}).class,'unknown');});
test('shot/avSync:类型错位不崩溃不假PASS',()=>{
  const base={id:'s',durationSec:4,camera:{fovDeg:40},origin:[0,0,0],unitMeters:1,seed:1};
  assert.equal(C.shotContractVerdict([{...base,durationSec:'4'}]).verdict,'FAIL');
  assert.equal(C.shotContractVerdict([{...base,unitMeters:-1}]).verdict,'FAIL');
  assert.equal(C.shotContractVerdict([{...base,origin:'0,0,0'}]).verdict,'FAIL');
  assert.equal(C.avSyncVerdict([{durationSec:100}],1,0).verdict,'FAIL');
  assert.equal(C.avSyncVerdict([{durationSec:10}],9,-24).verdict,'FAIL');});

// --- 2026-12-22 打磨轮C:极端尺度基/真空PASS/类型 ---
test('coord 极端均匀缩放手性不误判',()=>{
  for(const k of[1e200,1e-200,1e100,1e-100]){
    const r=C.coordConversion([k,0,0,0,k,0,0,0,k]);
    assert.equal(r.handedness,'preserve',`k=${k}`);
    assert.equal(r.normalizedDet,1);assert.equal(r.axisCosMax,0);
    assert.ok(Math.abs(r.scale/k-1)<1e-9,`scale k=${k}`);}
  const m=C.coordConversion([1e-200,0,0,0,1e-200,0,0,0,-1e-200]);
  assert.equal(m.handedness,'mirror');assert.ok(m.flipWinding);});
test('board/avSync 真空 PASS 堵漏,planBoard Inf 抛错',()=>{
  assert.equal(C.boardVerdict([],[]).verdict,'FAIL');
  assert.equal(C.avSyncVerdict([],0).verdict,'FAIL');
  assert.throws(()=>C.planBoard(['a'],{cellW:Infinity}));});
test('ssimWindowed win 超图明示实际窗',()=>{
  const r=C.ssimWindowed([0,1,1,0],[0,1,0,0],2,{win:99});
  assert.deepEqual(r.winEffective,[2,2]);assert.equal(r.windows,1);});
test('bottleneck regSpill 非布尔不归类,shot fov 字符串 FAIL',()=>{
  assert.equal(C.bottleneckClass({regSpill:'yes'}).class,'unknown');
  const base={id:'s',durationSec:4,camera:{fovDeg:'50'},origin:[0,0,0],unitMeters:1,seed:1};
  assert.equal(C.shotContractVerdict([base]).verdict,'FAIL');});
