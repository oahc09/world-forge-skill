import {test} from 'node:test'; import assert from 'node:assert';
import {sphKernel,sphKernelGrad,sphDensities,sphPressures,sphPressureAccel,
  sphViscosity,tentWeight,picFlipBlend,apicAffine,extrapolateFaces,
  pressurePoissonRB,driftCompensation,whitewaterClass,whitewaterEmission,
  whitewaterStep,impostorThickness,bilateralWeight,thicknessAbsorption,
  isoEdgeVertex,densityNormal,exclusiveScan,hashCollisionAudit,
  cflSubstepPlan,radiusDecouplingAudit}
  from '../adapters/threejs/detail/particle-fluid.js';

test('kernels normalized 2d numeric integral',()=>{
  for(const kind of ['pow2','pow3','poly6']){
    let s=0; const h=0.35,n=4000;
    for(let i=0;i<n;i++){const r=(i+0.5)/n*h;s+=sphKernel(kind,r,h,2)*2*Math.PI*r*(h/n);}
    assert.ok(Math.abs(s-1)<0.01,`${kind} ${s}`);
  }
  assert.equal(sphKernel('pow2',0.35,0.35),0);
  assert.ok(sphKernelGrad('pow2',0.1,0.35)<0);
});
test('double density near more peaked, pressure signs',()=>{
  const pos=[[0,0],[0.05,0],[0.5,0]];
  const d=sphDensities(pos,0.35);
  assert.ok(d[0].rho>d[2].rho&&d[0].rhoNear>d[2].rhoNear);
  const p=sphPressures(d,d[0].rho,500,5);
  assert.ok(Math.abs(p[0].p)<1e-9&&p[2].p<0); // 稀疏负压成团
  assert.ok(p.every(x=>x.pNear>=0));
});
test('pressure accel newton third, coincident counted',()=>{
  const pos=[[0,0],[0.1,0]];
  const d=sphDensities(pos,0.35);
  const p=sphPressures(d,10,500,5);
  const {acc,coincident}=sphPressureAccel(pos,d,p,0.35);
  assert.equal(coincident,0);
  assert.ok(acc[0][0]<0&&acc[1][0]>0); // 正压互斥
  assert.ok(Math.abs(acc[0][0]+acc[1][0])<1e-9); // 逐对反对称
  const bad=sphPressureAccel([[0,0],[0,0]],sphDensities([[0,0],[0,0]],0.35),
    sphPressures(sphDensities([[0,0],[0,0]],0.35),10,1,1),0.35);
  assert.equal(bad.coincident,2);
});
test('viscosity normalized no drift with neighbor count',()=>{
  const one=sphViscosity([[0,0],[1,0]],[[0,0],[0.05,0]],0.35,10,0.1);
  const many=sphViscosity([[0,0],[1,0],[1,0],[1,0]],
    [[0,0],[0.05,0],[0.05,0.01],[0.05,-0.01]],0.35,10,0.1);
  assert.ok(Math.abs(one[0][0]-many[0][0])<0.05); // 归一化后不随邻居数漂
  assert.ok(one[0][0]>0&&one[0][0]<=1);
});
test('tent and picflip blend endpoints',()=>{
  assert.equal(tentWeight(0,0.2),1); assert.equal(tentWeight(0.2,0.2),0);
  assert.deepEqual(picFlipBlend([1,2],[3,4],[5,6],[4,4],1),[3,4]);
  assert.deepEqual(picFlipBlend([1,2],[3,4],[5,6],[4,4],0),[2,4]);
  assert.throws(()=>picFlipBlend([0],[0],[0],[0],1.5),RangeError);
});
test('apic affine recovers gradient, clamp and degenerate',()=>{
  const samples=[];
  for(const dx of [-0.1,0.1])for(const dy of [-0.1,0.1])
    samples.push({dx,dy,v:2+3*dx-1*dy,w:1});
  const r=apicAffine(samples,10);
  assert.ok(Math.abs(r.v-2)<1e-9&&Math.abs(r.c[0]-3)<1e-9&&Math.abs(r.c[1]+1)<1e-9);
  const clamped=apicAffine(samples,1);
  assert.ok(clamped.clamped&&Math.hypot(...clamped.c)<=1+1e-9);
  assert.ok(apicAffine([{dx:0,dy:0,v:1,w:1}],10).degenerate);
});
test('extrapolate includes true zero neighbors',()=>{
  const {field,valid}=extrapolateFaces([0,0,4],[true,false,true],3,1,1);
  assert.equal(field[1],2); // (0+4)/2, 非零过滤会给 4
  assert.ok(valid[1]);
});
test('pressure poisson residual drops, air dirichlet',()=>{
  const nx=8,ny=8,div=new Array(nx*ny).fill(0),ct=new Array(nx*ny).fill('fluid');
  div[3*nx+3]=1; ct[0]='air';
  const few=pressurePoissonRB(div,ct,nx,ny,5);
  const many=pressurePoissonRB(div,ct,nx,ny,200);
  assert.ok(many.maxResidual<few.maxResidual&&many.maxResidual<0.01);
  assert.equal(many.p[0],0);
});
test('drift compensation only compression side',()=>{
  assert.equal(driftCompensation(50,55,1),0);
  assert.equal(driftCompensation(65,55,0.1),-1);
});
test('whitewater class emission dynamics',()=>{
  assert.equal(whitewaterClass('fluid',false),'bubble');
  assert.equal(whitewaterClass('air',true),'foam');
  assert.equal(whitewaterClass('air',false),'spray');
  assert.ok(whitewaterEmission({kinetic:10,vorticity:10,crest:10},
    {kinetic:1,vorticity:1,crest:1},1)<=0.95);
  const spray=whitewaterStep({kind:'spray',vel:[0,0],life:1},[0,0],-9.81,0.1);
  assert.ok(spray.vel[1]<0&&spray.life<0.85); // 弹道+寿命2x燃烧
  const foam=whitewaterStep({kind:'foam',vel:[0,0],life:1},[1,0],-9.81,0.1);
  assert.ok(foam.vel[0]>0&&foam.vel[0]<1);
});
test('screen space thickness chord bilateral beer',()=>{
  assert.ok(Math.abs(impostorThickness(0,0.1)-0.2)<1e-12);
  assert.ok(impostorThickness(0.5,0.1)>2*0.1*(1-0.5)); // 弦长>锥形
  assert.equal(impostorThickness(1,0.1),0);
  assert.ok(bilateralWeight(1,0,1,0.02)>bilateralWeight(1,0.1,1,0.02)*10);
  const t=thicknessAbsorption(0.5,[12,4,4]);
  assert.ok(t[0]<t[1]&&t[1]===t[2]); // 红先被吸收
});
test('iso vertex and density normal',()=>{
  assert.deepEqual(isoEdgeVertex([0,0],[1,0],0,10,2.5),[0.25,0]);
  const n=densityNormal([3,4]);
  assert.ok(Math.abs(Math.hypot(...n.normal)-1)<1e-12&&n.normal[0]<0);
  assert.ok(densityNormal([0,0]).degenerate);
});
test('scan hash audit cfl radius audit',()=>{
  assert.deepEqual(exclusiveScan([2,0,3]),[0,2,2,5]);
  const bad=hashCollisionAudit([{x:0,y:0},{x:1,y:0}],()=>7);
  assert.equal(bad.adjacentCollisions,1); assert.ok(!bad.safe);
  const ok=hashCollisionAudit([{x:0,y:0},{x:5,y:5}],()=>7);
  assert.ok(ok.safe); // 远处碰撞无害
  const plan=cflSubstepPlan(1/60,0.2,5);
  assert.ok(plan.dt<=plan.dtMax+1e-12&&plan.substeps>=2);
  assert.ok(cflSubstepPlan(1/60,0.2,1000,9.81,0.4,4).overBudget);
  assert.ok(radiusDecouplingAudit({visualRadius:0.12,spacing:0.36}).decoupled);
  assert.ok(!radiusDecouplingAudit({visualRadius:0.12,spacing:0.36,spacingFromVisual:true}).decoupled);
});
