import {test} from 'node:test';import assert from 'node:assert/strict';
import {sniffSplatFormat,parsePlyHeader,parseSplat32,encodeSplat32,auditSplats,
 covariance3,projectSplat,gaussianAlpha,sortByDepth,tileSortKey,
 compositeFrontToBack,sigmoid,logit,shDcToRgb,classifyLookSwitch,auditSpzFamily,spzSwitchPlan}
 from '../adapters/threejs/detail/gaussian-splat.js';
const near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
const mkSplats=()=>({count:2,
 position:new Float32Array([0,0,5, 1,0,6]),scale:new Float32Array([0.1,0.2,0.1, 0.05,0.05,0.3]),
 color:new Float32Array([1,0,0, 0,0.5,1]),opacity:new Float32Array([0.8,0.25]),
 quat:new Float32Array([1,0,0,0, Math.SQRT1_2,0,Math.SQRT1_2,0])});

test('嗅探: magic 优先, gzip/zip 只算候选不冒充证实',()=>{
 assert.equal(sniffSplatFormat(new TextEncoder().encode('ply\nformat x')).format,'ply');
 const spz=new Uint8Array(16);spz.set([0x4e,0x47,0x53,0x50]);
 new DataView(spz.buffer).setUint32(4,4,true);
 new DataView(spz.buffer).setUint32(8,12345,true);spz[12]=3;
 const r=sniffSplatFormat(spz);assert.equal(r.format,'spz');
 assert.equal(r.count,12345);assert.equal(r.shDegree,3);
 assert.equal(sniffSplatFormat(new Uint8Array([0x1f,0x8b,8,0])).format,'gzip-candidate');
 assert.equal(sniffSplatFormat(new Uint8Array([0x50,0x4b,3,4])).format,'zip-candidate');
 assert.equal(sniffSplatFormat(new Uint8Array(64),'a.splat').count,2);
 assert.equal(sniffSplatFormat(new Uint8Array(64)).format,'unknown');
 assert.equal(sniffSplatFormat(new Uint8Array(64),'a.ply').format,'ply-unverified')});
test('PLY 头: 62 属性 deg3 预期字节数与缺字段审计',()=>{
 const props=['x','y','z','nx','ny','nz','f_dc_0','f_dc_1','f_dc_2',
  ...Array.from({length:45},(_,i)=>'f_rest_'+i),'opacity',
  'scale_0','scale_1','scale_2','rot_0','rot_1','rot_2','rot_3'];
 const head='ply\nformat binary_little_endian 1.0\nelement vertex 100\n'
  +props.map(p=>'property float '+p).join('\n')+'\nend_header\n';
 const r=parsePlyHeader(new TextEncoder().encode(head));
 assert.equal(r.is3dgs,true);assert.equal(r.shDegree,3);
 assert.equal(r.bytesPerVertex,248);
 assert.equal(r.expectedBytes,r.headerBytes+100*248);
 const bad=parsePlyHeader(new TextEncoder().encode(
  'ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nend_header\n'));
 assert.equal(bad.is3dgs,false);assert.ok(bad.missing.includes('opacity'))});
test('.splat 往返: 位置/scale 精确, 颜色量化误差 <=1/255',()=>{
 const s=mkSplats(),bytes=encodeSplat32(s);assert.equal(bytes.length,64);
 const back=parseSplat32(bytes);assert.equal(back.count,2);
 near(back.position[3],1,1e-6);near(back.scale[1],0.2,1e-6);
 assert.ok(Math.abs(back.color[4]-0.5)<=1/255);
 assert.ok(Math.abs(back.opacity[0]-0.8)<=1/255);
 near(Math.hypot(...back.quat.slice(4,8)),1,1e-6);
 assert.throws(()=>parseSplat32(new Uint8Array(33)),/32/);
 const neg=encodeSplat32(s);new DataView(neg.buffer).setFloat32(12,-1,true);
 assert.throws(()=>parseSplat32(neg),/scale/)});
test('审计: bbox/退化/不可见报数',()=>{
 const s=mkSplats();s.scale[0]=0;s.opacity[1]=0;
 const a=auditSplats(s);assert.equal(a.count,2);
 assert.equal(a.degenerate,1);assert.equal(a.invisible,1);
 near(a.extent[0],1);near(a.extent[2],1)});
test('协方差: 单位四元数对角, 旋转交换轴',()=>{
 assert.deepEqual(covariance3([1,2,3],[1,0,0,0]),[1,0,0,4,0,9]);
 const s=covariance3([1,2,3],[Math.SQRT1_2,0,0,Math.SQRT1_2]); // 绕 z 90 度
 near(s[0],4,1e-12);near(s[3],1,1e-12);near(s[5],9,1e-12)});
test('EWA 投影: 中心/深度/半径, 身后剔除, 低通保底',()=>{
 const cam={viewRotation:[1,0,0,0,1,0,0,0,1],focal:[100,100],center:[50,50]};
 const p=projectSplat({position:[0,0,5],scale:[0.1,0.1,0.1],quat:[1,0,0,0]},cam);
 assert.equal(p.visible,true);near(p.depth,5);
 near(p.centerPx[0],50);near(p.centerPx[1],50);
 // cov2 对角 = (100/5)^2*0.01+0.3 = 4.3
 near(p.cov2[0],4.3,1e-9);near(p.cov2[2],4.3,1e-9);
 assert.equal(p.radiusPx,Math.ceil(3*Math.sqrt(4.3)));
 assert.equal(projectSplat({position:[0,0,-1],scale:[1,1,1],quat:[1,0,0,0]},cam).visible,false);
 const tiny=projectSplat({position:[0,0,5],scale:[0,0,0],quat:[1,0,0,0]},cam);
 near(tiny.cov2[0],0.3,1e-12,'零尺度靠低通不退化')});
test('gaussianAlpha: 中心=opacity 钳 0.99, 远处衰减',()=>{
 const conic=[0.25,0,0.25];
 near(gaussianAlpha(0.8,conic,0,0),0.8);
 near(gaussianAlpha(1,conic,0,0),0.99);
 assert.ok(gaussianAlpha(0.8,conic,4,0)<0.2)});
test('排序确定性: 深度升序并列下标裁决, tile 键分组有序',()=>{
 assert.deepEqual(sortByDepth([3,1,1,2]),[1,2,3,0]);
 assert.ok(tileSortKey(0,100)<tileSortKey(1,-100),'tile 高位先分组');
 assert.ok(tileSortKey(2,1.5)<tileSortKey(2,2.5));
 assert.ok(tileSortKey(2,-2.5)<tileSortKey(2,-1.5),'负深度单调')});
test('合成顺序不可交换: 红前蓝后 != 蓝前红后, 早停',()=>{
 const rb=compositeFrontToBack([{color:[1,0,0],alpha:0.5},{color:[0,0,1],alpha:0.5}]);
 const br=compositeFrontToBack([{color:[0,0,1],alpha:0.5},{color:[1,0,0],alpha:0.5}]);
 near(rb.color[0],0.5);near(rb.color[2],0.25);
 near(br.color[2],0.5);near(br.color[0],0.25);
 const stop=compositeFrontToBack(
  Array.from({length:50},()=>({color:[1,1,1],alpha:0.99})));
 assert.ok(stop.used<5&&stop.transmittance<1e-4)});
test('激活函数: sigmoid/logit 往返, SH DC 转 RGB',()=>{
 near(sigmoid(logit(0.3)),0.3,1e-12);
 assert.throws(()=>logit(1),/域/);
 const rgb=shDcToRgb([0,0,0]);rgb.forEach(v=>near(v,0.5));
 near(shDcToRgb([1,0,0])[0],0.5+0.28209479177387814)});

test('look切换判定: 换.spz资产=资产族, 只换uniform=着色层',()=>{
 const a={look:'emerald-velvet-3d',assetKey:'emerald.spz',format:'spz',uniformHash:'u1'};
 const b={look:'other',assetKey:'other.spz',format:'spz',uniformHash:'u1'};
 const fam=classifyLookSwitch(a,b);
 assert.equal(fam.kind,'asset-family');assert.equal(fam.extractScope,'per-look-asset');
 const shade=classifyLookSwitch(a,{...a,look:'tint',uniformHash:'u2'});
 assert.equal(shade.kind,'shading-layer');assert.equal(shade.extractScope,'one-asset+params');
 assert.equal(classifyLookSwitch(a,{...b,uniformHash:'u2'}).kind,'mixed');
 assert.equal(classifyLookSwitch(a,a).kind,'no-op')});
test('资产族账: 逐look一件spz, 同资产挂两look与超预算报问题',()=>{
 const fam=auditSpzFamily([
  {look:'a',assetKey:'a.spz',format:'spz',bytes:100},
  {look:'b',assetKey:'b.spz',format:'spz',bytes:300}],{budgetBytes:500});
 assert.equal(fam.pass,true);assert.equal(fam.totalBytes,400);
 assert.deepEqual(fam.cacheKeys,['a@a.spz','b@b.spz']);
 const bad=auditSpzFamily([
  {look:'a',assetKey:'x.spz',format:'spz',bytes:100},
  {look:'b',assetKey:'x.spz',format:'ply',bytes:900}],{budgetBytes:500});
 assert.equal(bad.pass,false);
 assert.ok(bad.issues.some(i=>i.startsWith('same-asset-two-looks')));
 assert.ok(bad.issues.some(i=>i.startsWith('non-spz-in-family')));
 assert.ok(bad.issues.includes('family-over-budget'))});
test('切换计划: 未缓存保旧资产到ready原子换, 已缓存零抓取',()=>{
 const cur={look:'a',assetKey:'a.spz',format:'spz'};
 const nxt={look:'b',assetKey:'b.spz',format:'spz'};
 const cold=spzSwitchPlan(cur,nxt,[]);
 assert.equal(cold.needsFetch,true);assert.equal(cold.keepCurrentUntilReady,true);
 assert.equal(cold.atomicSwapAfterLoad,true);
 const warm=spzSwitchPlan(cur,nxt,['b@b.spz']);
 assert.equal(warm.needsFetch,false);assert.equal(warm.keepCurrentUntilReady,false)});
