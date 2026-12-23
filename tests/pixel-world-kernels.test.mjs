import {test} from 'node:test'; import assert from 'node:assert';
import {epxUpscale,voteDownscale,pixelMipChain,pixelDisciplineVerdict,
  dynamicMergePlan,mergeUpdateCost,silhouetteIoU,compositionDedupVerdict,
  temporalJitterAudit} from '../adapters/threejs/detail/pixel-world-kernels.js';

test('EPX keeps flat field and isolated pixel, invents no new palette id',()=>{
  assert.deepEqual(epxUpscale([[5,5],[5,5]]),[[5,5,5,5],[5,5,5,5],[5,5,5,5],[5,5,5,5]]);
  const iso=epxUpscale([[0,0,0],[0,9,0],[0,0,0]]);
  assert.equal(iso[2][2],9); assert.equal(iso[3][3],9);
  assert.ok(iso.flat().every(v=>v===0||v===9));
});
test('EPX rounds a diagonal step by borrowing the corner color',()=>{
  // staircase: pixel (1,1)=1 has up=1? construct classic diagonal
  const g=[[1,0,0],[1,1,0],[1,1,1]];
  const up=epxUpscale(g);
  // center pixel (1,1): A=0,B=0,C=1,D=1 -> bottom-left corner borrows C/D side
  assert.equal(up[3][2],1);
  assert.ok(up.flat().every(v=>v===0||v===1));
});
test('vote downscale majority, tie to scan-first, odd size throws',()=>{
  assert.deepEqual(voteDownscale([[1,1],[1,2]]),[[1]]);
  assert.deepEqual(voteDownscale([[2,1],[1,2]]),[[2]]); // 2-2 tie, top-left wins
  assert.throws(()=>voteDownscale([[1,2,3],[4,5,6]]),RangeError);
  assert.throws(()=>voteDownscale([[1,-1],[0,0]]),RangeError);
  assert.throws(()=>voteDownscale([[1,2],[3]]),RangeError); // ragged
});
test('EPX then vote round-trips identity on a seeded pattern',()=>{
  let s=42; const rnd=()=>(s=(s*1103515245+12345)%2147483648)/2147483648;
  const g=Array.from({length:8},()=>Array.from({length:8},()=>Math.floor(rnd()*4)));
  assert.deepEqual(voteDownscale(epxUpscale(g)),g);
});
test('mip chain shrinks to 1x1, palette only shrinks, odd stops honestly',()=>{
  const g=Array.from({length:8},(_,y)=>Array.from({length:8},(_,x)=>(x+y)%3));
  const chain=pixelMipChain(g);
  assert.deepEqual(chain.sizes.map(s=>s.w),[8,4,2,1]);
  for(let i=1;i<chain.palettePerLevel.length;i++)
    assert.ok(chain.palettePerLevel[i].every(id=>chain.palettePerLevel[0].includes(id)));
  const odd=pixelMipChain([[1,2,3],[4,5,6],[7,8,9]]);
  assert.equal(odd.levels.length,1); assert.deepEqual(odd.stoppedAt,{w:3,h:3});
});
test('whole-pixel discipline: integer scale/offset/right angle only',()=>{
  assert.equal(pixelDisciplineVerdict({scale:3,offsetX:10,offsetY:4,rotationDeg:90}).pass,true);
  const bad=pixelDisciplineVerdict({scale:2.5,offsetX:0.5,rotationDeg:30});
  assert.equal(bad.pass,false);
  assert.deepEqual(bad.issues.map(i=>i.kind),
    ['non-integer-scale','fractional-offset-x','non-right-angle-rotation']);
  assert.equal(bad.issues[0].unevenRatio,0.5);
  assert.throws(()=>pixelDisciplineVerdict({scale:0}),RangeError);
});
const M=(tx)=>[1,0,0,0, 0,1,0,0, 0,0,1,0, tx,0,0,1];
test('dynamic merge plan: buckets=draw calls, palette dedup, part ranges',()=>{
  const plan=dynamicMergePlan([
    {id:'blade-a',materialId:'wood',vertexCount:100,matrix:M(1)},
    {id:'blade-b',materialId:'wood',vertexCount:100,matrix:M(1)},
    {id:'hub',materialId:'iron',vertexCount:50,matrix:M(2)},
  ]);
  assert.equal(plan.drawCalls,2);
  assert.equal(plan.palette.length,2); // identical matrices share one entry
  assert.equal(plan.totalVertices,250);
  assert.equal(plan.assignments[2].vertexStart,200);
  assert.equal(plan.assignments[0].paletteIndex,plan.assignments[1].paletteIndex);
  assert.throws(()=>dynamicMergePlan([
    {id:'x',materialId:'m',vertexCount:1,matrix:M(0)},
    {id:'x',materialId:'m',vertexCount:1,matrix:M(0)}]),RangeError);
  assert.throws(()=>dynamicMergePlan([{id:'x',materialId:'m',vertexCount:1,matrix:[1,2]}]),RangeError);
});
test('merge update cost pays palette entries only, never geometry',()=>{
  const plan=dynamicMergePlan([
    {id:'a',materialId:'m',vertexCount:1000,matrix:M(1)},
    {id:'b',materialId:'m',vertexCount:1000,matrix:M(1)},
    {id:'c',materialId:'m',vertexCount:1000,matrix:M(2)},
  ]);
  const cost=mergeUpdateCost(plan,['a','b']); // same palette entry
  assert.equal(cost.dirtyPaletteEntries,1);
  assert.equal(cost.uploadBytes,64);
  assert.equal(cost.geometryUploadBytes,0);
  assert.throws(()=>mergeUpdateCost(plan,['nope']),RangeError);
});
test('silhouette IoU exact values, empty-empty is 1, size mismatch throws',()=>{
  assert.equal(silhouetteIoU([[1,0],[0,1]],[[1,0],[0,1]]),1);
  assert.equal(silhouetteIoU([[1,0]],[[0,1]]),0);
  assert.ok(Math.abs(silhouetteIoU([[1,1,0]],[[1,0,1]])-1/3)<1e-12);
  assert.equal(silhouetteIoU([[0]],[[0]]),1);
  assert.throws(()=>silhouetteIoU([[1]],[[1,1]]),RangeError);
});
test('composition dedup: identical skeleton fails even if other views differ',()=>{
  const front=[[1,1],[1,0]], side=[[1,0],[1,0]], top=[[1,1],[1,1]];
  const v=compositionDedupVerdict([front,side,top],
    [[front,[[0,1],[0,1]],[[0,0],[0,1]]]],{threshold:0.85});
  assert.equal(v.pass,false); // front view identical -> maxIoU 1
  assert.equal(v.worst.maxIoU,1);
  const ok=compositionDedupVerdict([front,side,top],
    [[[[0,1],[0,1]],[[0,1],[0,1]],[[0,0],[1,0]]]],{threshold:0.85});
  assert.equal(ok.pass,true);
  assert.equal(compositionDedupVerdict([front],[],{threshold:0.85}).pass,true);
  assert.throws(()=>compositionDedupVerdict([front],[[front,side]],{threshold:0.85}),RangeError);
  assert.throws(()=>compositionDedupVerdict([front],[],{threshold:0}),RangeError);
});
test('jitter audit locates sign-flipping pixel, monotone motion is clean',()=>{
  const frames=[[[0,0]],[[1,1]],[[0,2]],[[1,3]],[[0,4]]]; // x0 flips, x1 monotone
  const a=temporalJitterAudit(frames,{maxFlipRate:0.1});
  assert.equal(a.pass,false);
  assert.equal(a.hotspots[0].x,0);
  assert.ok(a.maxFlipsPerPixel>=2);
  const clean=temporalJitterAudit([[[0]],[[1]],[[2]],[[3]]],{maxFlipRate:0});
  assert.equal(clean.pass,true); assert.equal(clean.totalFlips,0);
});
test('held-frame对照: non-deterministic renderer is flagged separately',()=>{
  const held=[[[5]],[[6]],[[5]],[[6]]]; // same frame re-rendered, still flips
  const a=temporalJitterAudit([[[0]],[[1]],[[2]],[[3]]],
    {heldFrames:held,maxFlipRate:1});
  assert.equal(a.pass,false);
  assert.ok(a.issues.some(i=>i.kind==='held-frame-not-deterministic'));
  const heldClean=temporalJitterAudit([[[0]],[[1]],[[2]]],
    {heldFrames:[[[5]],[[5]],[[5]]],maxFlipRate:0});
  assert.equal(heldClean.pass,true);
  assert.throws(()=>temporalJitterAudit([[[0]],[[1]]],{maxFlipRate:0}),RangeError);
});
