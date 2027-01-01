import{test}from'node:test';import assert from'node:assert/strict';
import{compileSceneIR,createSceneIR,buildAssembly,updateAssembly,auditAssembly,makeFrame,framePoint,frameLocal,bboxAnchor,atKeep,makeJoint,poseJoint,coupledPose,auditJointSweep,labelSurvival,mergeLabels,layOnSurface,snapNearest,fillLedger,stepContract,mediumDeclare}from'../adapters/threejs/detail/assembly-frames.js';
test('frame 往返',()=>{const f=makeFrame([1,2,3],[0,1,0],[0,0,1]);
  const w=framePoint(f,[1,0,0]);assert.deepEqual(w,[1,3,3]);
  assert.deepEqual(frameLocal(f,w),[1,0,0]);});
test('bbox 方向名',()=>{assert.deepEqual(bboxAnchor([0,0,0],[2,4,6],'+X-Y'),[2,0,3]);
  assert.deepEqual(bboxAnchor([0,0,0],[2,4,6],'top'),[1,2,6]);
  assert.throws(()=>bboxAnchor([0,0,0],[1,1,1],'side'));});
test('at 保留未给轴',()=>assert.deepEqual(atKeep([1,2,3],{z:9}),[1,2,9]));
test('关节限位越界报错不钳',()=>{const j=makeJoint('revolute',[0,0,1],[-1,1]);
  assert.equal(poseJoint(j,0.5).rotate.angle,0.5);assert.throws(()=>poseJoint(j,2));});
test('continuous 归一+耦合',()=>{const j=makeJoint('continuous');
  assert.ok(Math.abs(poseJoint(j,3*Math.PI).rotate.angle-Math.PI)<1e-12);
  assert.equal(coupledPose(2*Math.PI,0.5/(2*Math.PI)),0.5);});
test('扫掠审计',()=>{const j=makeJoint('prismatic',[1,0,0],[0,1]);
  assert.deepEqual(auditJointSweep(j,[0.5,2]).violations,[2]);});
test('标签存活/丢弃明说',()=>{assert.equal(labelSurvival('copy').survives,true);
  assert.equal(labelSurvival('boolean').survives,false);
  assert.ok(Number.isNaN(mergeLabels([0.5],[0.1,0.2])[1]));});
test('就座三件',()=>{assert.deepEqual(layOnSurface([1,2,9],0.5,0.2),[1,2,0.7]);
  assert.equal(snapNearest([0,0,0],[[3,0,0]],1).snapped,false);
  assert.equal(fillLedger(10,0.5,false).fallback,true);
  assert.equal(fillLedger(10,0.5,true).filled,5);});
test('预算契约+介质',()=>{assert.equal(stepContract(null,100,150).ok,false);
  assert.equal(stepContract(0,100,50).mode,'finest');
  assert.equal(mediumDeclare(2,1,3,2).thicknessEstimate,3);});

test('逆序层级装配：父缩放、局部旋转、各帧连接与隔离更新',()=>{
  const plan=buildAssembly([
    {id:'tip',parentId:'arm',at:[.5,0,0],anchor:'-X',sizeRatio:[.25,1,1]},
    {id:'arm',parentId:'base',at:'+Y',anchor:'-X',sizeRatio:[.5,.1,.1],limits:[0,Math.PI]},
    {id:'base',size:[4,2,2],position:[1,0,0]},
    {id:'fixed',parentId:'base',size:[1,1,1]}
  ],{budget:{primary:1,secondary:2,tertiary:1}});
  const resized=updateAssembly(plan,[{id:'base',size:[8,2,2]}]);
  assert.deepEqual(resized.nodes.at(-1).size,[1,.2,.2]);
  for(const angle of [0,Math.PI/2,Math.PI]){
    const moved=updateAssembly(resized,[{id:'arm',angle}]);
    assert.deepEqual(moved.updated,['arm','tip']);
    assert.equal(moved.nodes[2],resized.nodes[2]);
    const [x,y]=moved.nodes.at(-1).frame.origin;
    assert.ok(Math.hypot(x-1-4.5*Math.cos(angle),y-1-4.5*Math.sin(angle))<1e-9);
    assert.ok(auditAssembly(moved).ok);
  }
  assert.throws(()=>updateAssembly(plan,[{id:'arm',angle:-1}]),/限位/);
  assert.throws(()=>updateAssembly(plan,[{id:'unknown',angle:0}]),/缺更新件/);
  assert.deepEqual(plan.nodes.at(-1).frame.origin,[3.25,1,0]);
  plan.nodes.at(-1).frame.origin[1]+=.125;
  const audit=auditAssembly(plan);
  assert.equal(audit.ok,false);
  assert.equal(audit.attachmentErrorMax,.125);
});
test('装配拒绝孤儿、环、重复件及退化尺寸，超预算保留件并报告',()=>{
  const a={id:'a',size:[1,1,1]},b={id:'b',parentId:'a',size:[1,1,1]};
  assert.throws(()=>buildAssembly([b]),/缺父件/);
  assert.throws(()=>buildAssembly([{...a,parentId:'b'},b]),/循环/);
  assert.throws(()=>buildAssembly([a,a]),/重复/);
  assert.throws(()=>buildAssembly([{...a,size:[1,0,1]}]),/尺寸/);
  const audit=auditAssembly(buildAssembly([a,b],{budget:{secondary:0}}));
  assert.equal(audit.ok,false);
  assert.deepEqual(audit.overBudget,{secondary:1});
  assert.equal(audit.connections.length,1);
});

test('场景 IR 复测同一装配并拒绝失效引用',()=>{
  const input={structure:[{id:'arm',materialId:'metal',size:[1,2,3]}],
    materials:{metal:{roughness:0.3}},environment:{wind:[1,0,0]},
    motion:{clock:'renderAt',channels:[{id:'swing',targetId:'arm'}]},
    diagnostics:{targets:['arm']}};
  const {ir,assembly}=compileSceneIR(input);
  input.structure[0].size[0]=9;
  assert.equal(ir.structure[0].size[0],1);
  assert.deepEqual(compileSceneIR(JSON.parse(JSON.stringify(ir))).assembly,assembly);
  assert.throws(()=>createSceneIR({...ir,materials:{}}),/材质不存在/);
  assert.throws(()=>createSceneIR({...ir,diagnostics:{targets:['gone']}}),/诊断对象/);
  assert.throws(()=>createSceneIR({...ir,motion:{clock:'renderAt',channels:[{id:'x',targetId:'gone'}]}}),/运动对象/);
  assert.throws(()=>createSceneIR({...ir,motion:{clock:'fixedStep',stepSeconds:0}}),/运动时钟/);
  assert.throws(()=>createSceneIR({...ir,environment:{wind:NaN}}),/有限 JSON/);
});
