import test from 'node:test'; import assert from 'node:assert/strict';
import * as G from '../adapters/threejs/detail/gamedev-catalog.js';
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${a} vs ${b}`);

test('fog: wall blocks, memory persists, unit hides',()=>{
  const w=10,h=3,walls=new Uint8Array(w*h); walls[1*w+5]=1;
  const vis=G.fogVisibility({w,h,walls,observers:[{x:2.5,y:1.5,r:9}]});
  assert.equal(vis[1*w+8],0); assert.equal(vis[1*w+3],1);
  const mem=new Uint8Array(w*h); assert.ok(G.fogMemoryUpdate(mem,vis)>0);
  assert.equal(G.fogMemoryUpdate(mem,vis),0);
  const vis2=G.fogVisibility({w,h,walls,observers:[{x:0.5,y:1.5,r:1}]});
  assert.equal(G.fogCellState(vis2,mem,1*w+3),'explored');
  assert.equal(G.fogUnitShown(vis2,w,3.5,1.5),false)});
test('uv brush wraps seam, density',()=>{
  const tex=new Float32Array(16*16*4);
  const n=G.uvBrushStamp(tex,16,16,{u:0.01,v:0.5,radiusTexels:3,color:[1,0,0]});
  assert.ok(n>10); assert.ok(tex[(8*16+15)*4]>0,'seam wrap');
  near(G.texelDensity(1024,0.25,1),512)});
test('panini roundtrip + d0 identity-ish',()=>{
  for(const p of [[0.5,0.3],[-1.2,-0.4],[2,0.8]]){
    const q=G.paniniProject(p,{d:1.2}), r=G.paniniUnproject(q,{d:1.2});
    near(r[0],p[0],1e-6); near(r[1],p[1],1e-6)}
  const edge=G.paniniProject([3,0],{d:1}); assert.ok(edge[0]<3,'edge compressed')});
test('grading: mixer gray, curve monotone, lut identity, lgg, wb',()=>{
  const m=[[0.8,0.2,0],[0,1,0],[0.1,0.1,0.8]];
  near(G.mixerGrayError(m),0); const g=G.channelMixer([0.5,0.5,0.5],m);
  g.forEach(v=>near(v,0.5));
  const pts=[[0,0],[0.5,0.6],[1,1]]; let prev=-1;
  for(let x=0;x<=1;x+=0.05){const y=G.toneCurve(x,pts);assert.ok(y>=prev);prev=y}
  assert.throws(()=>G.toneCurve(0.5,[[0,0],[0,1]]));
  const lut=G.identityLut(4), out=G.lut3dSample(lut,4,[0.2,0.5,0.9]);
  out.forEach((v,i)=>near(v,[0.2,0.5,0.9][i],1e-6));
  near(G.liftGammaGain([0.25,0.25,0.25],{gamma:[2,2,2]})[0],0.5);
  const warm=G.whiteBalanceGains(3200); assert.ok(warm[2]>1&&warm[0]<1);
  const a=G.unsharpAudit([[0,-0.25,0],[-0.25,2,-0.25],[0,-0.25,0]]);
  assert.ok(a.flatPreserved&&a.sharpens)});
test('sdf collide sphere/box/torus',()=>{
  const s=p=>G.sdfSphere(p,[0,0,0],1);
  const r=G.sdfCollide([0.9,0,0],[-2,1,0],s,{restitution:0.5,friction:0});
  assert.ok(r.hit); near(G.sdfSphere(r.pos,[0,0,0],1),0,1e-6);
  assert.ok(r.vel[0]>0);
  near(G.sdfRoundBox([2,0,0],[0,0,0],[1,1,1],0.2),0.8,1e-9);
  near(G.sdfTorus([2,0,0],[0,0,0],2,0.5),-0.5,1e-9);
  assert.equal(G.sdfCollide([3,0,0],[0,0,0],s).hit,false)});
test('mesh birth + foil',()=>{
  const b=G.meshParticleBirth([1,2,3],[0,4,0],{inherit:0.5});
  assert.deepEqual(b.birth,[1,2,3]); assert.deepEqual(b.vel,[0,2,0]);
  assert.ok(G.parallaxFoilOffset(30,1)>G.parallaxFoilOffset(30,0.2));
  near(G.foilGlint(45,45),1); assert.ok(G.foilGlint(90,45)<0.01)});
