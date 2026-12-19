// forms/stone-piece 纯函数核单测: node tests/stone-piece.test.mjs
import { piecePlan, jointPlanes, radiusAt, angularity, matchingBreak,
  settlePiece, twoContactAngle, classifyFines, gravelCoverage,
  talusRunout, auditPiece, growthFaces, channelRng, safeEdgeRound,
  visibleIndices, cleavageHull, openingField, detachPartition,
  laminaData, poreData, exactSettle, protectedDecimate,
  jointTrace, gravelStampData, bakeSkyVisibility }
  from '../adapters/threejs/forms/stone-piece.js';
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log('FAIL', name)); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

// plan:kind 先验与钳制
ok('pebble prior transport high', piecePlan({ kind: 'pebble' }).transport > .9);
ok('slab prior fresh', piecePlan({ kind: 'slab' }).fresh === true);
ok('bad kind falls back', piecePlan({ kind: 'x' }).kind === 'boulder');
ok('process clamped', piecePlan({ age: 9, transport: -1 }).age === 1
  && piecePlan({ transport: -1 }).transport === 0);
ok('size clamped metres', piecePlan({ size: [99, .001, 1] }).size[0] === 12);

// 节理面:三组六面,面距米制且切入支撑距内
const plan = piecePlan({ kind: 'slab', seed: 42 });
const planes = jointPlanes(plan);
ok('six joint planes', planes.length === 6);
ok('one fresh plane', planes.filter(p => p.fresh).length === 1);
ok('plane normals unit', planes.every(p =>
  near(Math.hypot(...p.n), 1, 1e-9) && p.d > 0));
ok('deterministic planes', JSON.stringify(jointPlanes(plan))
  === JSON.stringify(planes));
ok('seed changes planes', JSON.stringify(jointPlanes(piecePlan(
  { kind: 'slab', seed: 43 }))) !== JSON.stringify(planes));

// 半径场:有界、确定、transport 单调磨圆(径向偏差下降)
const dir = [.36, .8, .48].map(v => v / Math.hypot(.36, .8, .48));
ok('radius bounded positive', radiusAt(dir, plan, planes).r > 0
  && radiusAt(dir, plan, planes).r < 2);
ok('radius deterministic', radiusAt(dir, plan, planes).r
  === radiusAt(dir, plan, planes).r);
const freshSlab = angularity(piecePlan({ kind: 'slab', seed: 7,
  transport: 0, weathering: 0, age: 0 }));
const cobble = angularity(piecePlan({ kind: 'slab', seed: 7,
  transport: 1, weathering: .4, age: .8 }));
ok('transport rounds edges: edgePull rises', cobble.edgePull
  > freshSlab.edgePull * 4);
ok('fresh slab facet share', freshSlab.facetFrac > .3
  && freshSlab.edgePull < .02);
const midT = angularity(piecePlan({ kind: 'boulder', seed: 7,
  transport: .5, weathering: .2 }));
const lowT = angularity(piecePlan({ kind: 'boulder', seed: 7,
  transport: 0, weathering: .2 }));
const highT = angularity(piecePlan({ kind: 'boulder', seed: 7,
  transport: 1, weathering: .2 }));
ok('edgePull monotone in transport',
  lowT.edgePull < midT.edgePull && midT.edgePull < highT.edgePull);

// 匹配破裂:seam 同源偏差 0、两侧水密、体积为正(绕序朝外)
const mb = matchingBreak({ seed: 42 });
ok('seam deviation zero', mb.audit.seamMaxDev === 0);
ok('seam points', mb.audit.seamPoints === 26);
const slabAudit = auditPiece(mb.slab.positions, mb.slab.indices);
const wallAudit = auditPiece(mb.wall.positions, mb.wall.indices);
ok('slab watertight', slabAudit.watertight);
ok('wall watertight', wallAudit.watertight);
ok('slab volume positive', slabAudit.volume > 0);
ok('wall volume positive', wallAudit.volume > 0);
ok('slab thinner than wall', slabAudit.dims[2] < wallAudit.dims[2]);
ok('matching deterministic', JSON.stringify(matchingBreak({ seed: 42 }).seam)
  === JSON.stringify(mb.seam));

// 沉降:平地/斜坡/embed/接触
const samples = [[-.4, -.2, -.3], [.4, -.2, -.3], [-.4, -.2, .3],
  [.4, -.2, .3], [0, .3, 0]];
const flat = settlePiece(samples, () => 0, { embed: 0 });
ok('settle flat touches', near(flat.y, .2) && flat.contacts === 4
  && flat.maxPenetration < 1e-9);
const embedded = settlePiece(samples, () => 0, { embed: .05 });
ok('embed lowers by metres', near(embedded.y, .15)
  && near(embedded.maxPenetration, .05, 1e-9));
const slope = settlePiece(samples, x => x * .5, { embed: 0 });
ok('settle slope rests on high side', near(slope.y, .4, 1e-9)
  && slope.contacts >= 2 && slope.maxPenetration < 1e-9);

// 两点接触解析角
const tc = twoContactAngle({ halfSpan: 1.1, leftY: .8, rightY: 1.04 });
ok('two-contact residual ~0', tc.residual < 1e-12);
ok('two-contact theta sign', tc.theta > 0
  && near(Math.tan(tc.theta), .24 / 2.2, 1e-12));

// fines 分类与覆盖守恒
const pieces = [{ id: 'a', x: 1, z: 1, diameter: .04 },
  { id: 'b', x: 2, z: 1, diameter: .5 },
  { id: 'c', x: 3, z: 1, diameter: .09 }];
const cls = classifyFines(pieces, .02);   // 2.5px 阈值=5cm
ok('fines split by pixels', cls.fines.length === 1
  && cls.geometry.length === 2 && cls.fines[0].id === 'a');
const many = Array.from({ length: 400 }, (_, i) => ({
  x: (i % 20) * .4 + .2, z: Math.floor(i / 20) * .2 + .1, diameter: .06 }));
const cov = gravelCoverage(classifyFines(many, .05).fines,
  { origin: [0, 0], span: [8, 4], resolution: [256, 128] });
const expectArea = 400 * Math.PI * .03 ** 2;
ok('coverage area conserved +-25%', cov.totalArea > expectArea * .75
  && cov.totalArea < expectArea * 1.25);
ok('coverage saturates <=1', cov.meanCoverage <= 1 && cov.coveredTexels > 0);

// talus runout:下坡跑更远、上坡耗头停、平地有限
const down = talusRunout({ seed: 3, head: 1.2 }, (x, z) => -z * .3);
const flatRun = talusRunout({ seed: 3, head: 1.2 }, () => 0);
const up = talusRunout({ seed: 3, head: 1.2 }, (x, z) => z * .3);
ok('downhill travels farther than flat', down.runout > flatRun.runout);
ok('uphill fragment rolls back downhill', up.rest[2] < 0);
ok('flat runout finite by head', flatRun.runout > 1.5
  && flatRun.runout < 4.5 && flatRun.headLeft === 0);
ok('runout deterministic', talusRunout({ seed: 3, head: 1.2 },
  (x, z) => -z * .3).runout === down.runout);

// 生长面:朝上面被选、朝下面不选
const tri = { pos: [0, 1, 0, 1, 1, 0, 0, 1, 1], idx: [0, 1, 2] };
const gf = growthFaces(tri.pos, [0, 2, 1], { groundY: 0 });
const gfDown = growthFaces(tri.pos, tri.idx, { groundY: 0 });
ok('growth face up selected', gf.count === 1 && gf.area > 0);
ok('growth face down rejected', gfDown.count === 0);
ok('growth below ground rejected',
  growthFaces(tri.pos, [0, 2, 1], { groundY: 2 }).count === 0);


// 2026-12-18 盲评回修锁:次级斜节理/dent 凹陷/transport 衰减
const bPlan = piecePlan({ kind: 'boulder', seed: 7, transport: .25,
  weathering: .5, size: [1.7, 1.35, 1.45] });
ok('boulder secondary joint planes', jointPlanes(bPlan).length === 12);
ok('slab keeps six planes', jointPlanes(piecePlan({ kind: 'slab' })).length === 6);
const dentMean = t => {
  const pl = piecePlan({ kind: 'boulder', seed: 7, transport: t, weathering: .5 });
  const planes2 = jointPlanes(pl); let sum = 0;
  for (let i = 0; i < 642; i++) {
    const y = 1 - i / 641 * 2, rad = Math.sqrt(1 - y * y), th = i * 2.39996;
    sum += radiusAt([Math.cos(th) * rad, y, Math.sin(th) * rad], pl, planes2).dent;
  }
  return sum / 642;
};
ok('dent present at low transport', dentMean(.1) > .008);
ok('dent decays with transport', dentMean(.1) > dentMean(1) * 1.8);
ok('boulder facet share high', angularity(bPlan).facetFrac > .8);
ok('boulder radial deviation (non-pillow)', angularity(bPlan).radialDev > .14);


// 2026-12-18 全仓复查增量锁
ok('menhir/field/talus kinds', piecePlan({kind:'menhir'}).size[1]>2
  && piecePlan({kind:'field'}).kind==='field'
  && piecePlan({kind:'talus'}).kind==='talus');
const cr1=channelRng(7,'a','form'),cr2=channelRng(7,'a','form');
ok('channel rng isolated+deterministic', cr1()===cr2()
  && channelRng(7,'a','tool')()!==channelRng(7,'a','form')());
for(const seed of [1,7,21,99]){
  const h=cleavageHull({seed});
  ok('cleavage hull watertight seed'+seed, h.audit.watertight
    && h.audit.volume>0 && h.vertexCount>=10 && h.minVertexDist>.05);
}
const sr=safeEdgeRound(mb.slab.positions,mb.slab.indices,{budget:.03});
ok('safe round no flips budget', sr.flips===0 && sr.maxTravel<=.0301
  && sr.moved>0 && sr.minAreaRatio>.15);
const srPin=safeEdgeRound(mb.slab.positions,mb.slab.indices,
  {budget:.03,pinned:new Set([0])});
ok('safe round pinned immobile',
  srPin.positions[0]===mb.slab.positions[0]);
const vis=visibleIndices(mb.slab.positions,mb.slab.indices,()=>0);
ok('visible indices culls buried', vis.culledTris>0 && vis.keptTris>0
  && vis.keptTris+vis.culledTris===mb.slab.indices.length/3);
const dims=[21,21,21],vals=new Float32Array(21**3).fill(1);
for(let z=0;z<21;z++)for(let y=0;y<21;y++)for(let x=0;x<21;x++){
  vals[(z*21+y)*21+x]=Math.hypot(x-10,y-10,z-10)-7;
  if(x===18&&Math.abs(y-10)<4&&Math.abs(z-10)<4)
    vals[(z*21+y)*21+x]=-.5;
}
ok('opening removes thin fin', openingField(vals,dims,
  {radiusCells:2}).removedCells>=40);
const dp=detachPartition({res:22});
ok('detach slab watertight+interface paired', dp.slab.audit.watertight
  && dp.slab.audit.volume>.8 && dp.interfaceTris>100
  && dp.parent.audit.volume>2);
const lam=laminaData(64,3),por=poreData(64,3);
ok('lamina/pore data periodic size', lam.data.length===64*64*4
  && por.data.length===64*64*4 && lam.sets===6 && por.nests===7);
ok('toolMarks plan flag', piecePlan({toolMarks:true}).toolMarks===true);


const lower=[[[-1,0,-.5],[1,0,-.5],[1,0,.5]],[[-1,0,-.5],[1,0,.5],[-1,0,.5]]];
const upper=[[[-1,0,-.5],[0,.6,-.5],[0,.6,.5]],[[-1,0,-.5],[0,.6,.5],[-1,0,.5]],
  [[0,.6,-.5],[1,0,-.5],[1,0,.5]],[[0,.6,-.5],[1,0,.5],[0,.6,.5]]];
const es=exactSettle(lower,upper);
ok('exact settle bridge no penetration', Math.abs(es.y-.6)<1e-9
  && es.maxPenetration<1e-9 && es.contacts.length>=2);
const hull=cleavageHull({seed:7});
const dec=protectedDecimate(hull.positions,hull.indices,
  {targetTris:24,locked:new Set([0,1])});
ok('protected decimate watertight+locked', !dec.fellBack
  && dec.audit.watertight && dec.audit.tris<=24
  && dec.indices.includes(0) && dec.indices.includes(1));
const jt=jointTrace(hull.positions,hull.planes);
ok('joint trace intensity bounded', jt.length===hull.positions.length/3*2
  && [...jt].every((v,i)=>i%2===0||(v>=0&&v<=1)));
const gs=gravelStampData({size:64,seed:3});
ok('gravel stamp coverage', gs.coverage>.3 && gs.albedo.length===64*64*4);
const skyVis=bakeSkyVisibility(hull.positions,hull.indices,{directions:16});
ok('sky visibility bounded varied', Math.min(...skyVis)>=0
  && Math.max(...skyVis)<=1 && Math.max(...skyVis)>Math.min(...skyVis));

console.log(`stone-piece: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
