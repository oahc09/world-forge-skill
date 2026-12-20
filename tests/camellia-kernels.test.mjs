// camellia提炼核单测: flower-organ/ray-bvh/caustic-grid/thin-sheet
import * as F from '../adapters/threejs/systems/flower-organ.js';
import * as B from '../adapters/threejs/detail/ray-bvh.js';
import * as C from '../adapters/threejs/detail/caustic-grid.js';
import * as T from '../adapters/threejs/detail/thin-sheet.js';
let pass=0,fail=0;const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const near=(n,a,b,e=1e-6)=>ok(n,Math.abs(a-b)<=e);
// flower-organ
{const pts=[[0,0],[1,2],[3,2],[4,0]];ok('spline过端点',Math.abs(F.catmullRom(pts,0)[0])<1e-9&&Math.abs(F.catmullRom(pts,0.999999)[0]-4)<0.01);
 const inner=[-0.8,0,0.8].map(u=>F.petalSurface({},{reach:0.36,lift:0.45,inner:true},u,0.02)[2]);
 ok('共享喉部连续',Math.max(...inner)-Math.min(...inner)<0.05);
 const tip=F.petalSurface({},{reach:0.96,lift:0.2},0,1),root=F.petalSurface({},{reach:0.96,lift:0.2},0,0);
 ok('瓣尖高于根',tip[2]>root[2]&&tip[1]>root[1]);
 const sh=F.sampleSheet((u,v)=>F.petalSurface({},{reach:0.96,lift:0.2},u,v),24,16);
 ok('sheet计数',sh.triangleCount===23*15*2&&sh.vertexCount===384);
 ok('法线单位',sh.normals.every((c,i)=>i%3||Math.abs(Math.hypot(sh.normals[i],sh.normals[i+1],sh.normals[i+2])-1)<1e-6));
 const seat=F.seatOnTissue(0.5,0.5,0.1,[[[0,0,0.9],[1,0,0.9],[0,1,0.9]],[[0,0,0.12],[1,0,0.12],[0,1,0.12]]]);
 near('落座选意图深度非最前',seat.depth,0.12,1e-9);
 near('接触h=0',F.contactFlatten(0),0);ok('接触导数近0',F.contactFlatten(1e-4)<1e-6);
 ok('接触大h恢复',F.contactFlatten(10)>9.9);
 ok('黄金角',Math.abs(F.goldenSpiral(3)[1].angle-2.399963)<1e-6);}
// ray-bvh vs brute
{let s=253;const rnd=()=> (s=s*16807%2147483647)/2147483647;
 const tris=Array.from({length:300},()=>{const c=[rnd()*4-2,rnd()*4-2,rnd()*4-2];
   return [0,1,2].map(()=>[c[0]+rnd()*0.4-0.2,c[1]+rnd()*0.4-0.2,c[2]+rnd()*0.4-0.2]);});
 const bvh=B.buildStacklessBVH(tris);ok('BVH不变量',B.validateBVH(bvh,tris).ok);
 let all=true,less=0;
 for(let i=0;i<200;i++){const o=[rnd()*2-1,rnd()*2-1,6],d=[rnd()-0.5,rnd()-0.5,-1];
   const a=B.traverseStackless(bvh,tris,o,d),b=B.bruteForceHit(tris,o,d);
   const ah=a.hit===null?null:a, bh=b;
   if((ah===null)!==(bh===null)||(ah&&Math.abs(ah.t-bh.t)>1e-9))all=false;
   if(a.visited<bvh.nodes.length)less++;}
 ok('BVH与暴力最近命中全等200射线',all);ok('BVH剪枝有效',less>150);
 let threw=false;try{B.buildStacklessBVH([]);}catch{threw=true;}ok('空网格抛错',threw);}
// caustic
{const g=C.createCausticGrid({size:64,origin:[0,0],cell:0.1,raysPerCell:64});
 for(let i=0;i<64;i++)for(let j=0;j<64;j++)C.depositEnergy(g,i*0.1+0.05,j*0.1+0.05,64);
 near('均匀场守恒',C.causticLookup(g,3.2,3.2),1,0.02);
 ok('边界外0',C.causticLookup(g,-1,-1)===0);
 const base={geometryVersion:1,sunDir:[-0.45,1,-0.51],transmissionMode:'glass',camera:[0,0,5],daylight:1.68};
 ok('相机/daylight不失效',!C.shouldRebuildCaustics(base,{...base,camera:[1,0,5],daylight:1}));
 ok('透射开关失效',C.shouldRebuildCaustics(base,{...base,transmissionMode:'crystal'}));
 near('核归一',C.gaussianKernel4x4(0.3,0.7).reduce((s,e)=>s+e.v,0),1,1e-12);}
// thin-sheet
{const back=T.thinSheetScatter([1,0.5,0.5],-1,1),base=T.thinSheetScatter([1,0.5,0.5],-1,0);
 ok('瓣缘背光透射>基部',back[0]>base[0]);
 const st=T.shadowThrough([{kind:'petal'},{kind:'petal'}]);
 ok('多层透射乘积',Math.abs(st[0]-0.135**2)<1e-12&&st[0]>T.shadowThrough([{kind:'opaque'}])[0]*0);
 ok('水晶透>花瓣',T.blockerTransmittance('crystal')[0]>T.blockerTransmittance('petal')[0]);
 ok('介质往返',T.nextMedium('dryWall',true).name==='glass'&&T.nextMedium('wetWall',false).name==='water'&&T.nextMedium('meniscus',true).name==='water');
 near('正入射Fresnel',T.fresnelSchlick(1,1,1.515),((0.515)/(2.515))**2,1e-9);
 const shell=T.thinShellExit({dir:[0,0,-1],baseNormal:[0,0,1],bevel:[0.05,0,0]});
 ok('薄壳正入射透射',!shell.tir&&shell.outside[2]<-0.9&&shell.front+ (1-shell.front)*(1-shell.back)<=1+1e-9);
 const graze=T.thinShellExit({dir:[0.999,0,-0.045],baseNormal:[0,0,1],bevel:[0.3,0,0]});
 ok('掠射path有界或TIR',graze.tir||graze.path<0.1);
 // owner/seam/propagate:两瓣重叠,隐藏区只借同瓣
 const size=32,tris=[{pts:[[2,2],[30,2],[2,30]],z:[0,0,0],owner:1},{pts:[[10,10],[30,10],[10,30]],z:[1,1,1],owner:2}];
 const {owner}=T.ownerRaster(tris,size),dist=T.seamDistance(owner,size);
 ok('owner前瓣胜',owner[15*size+15]===2&&owner[4*size+4]===1);
 const samples=new Float64Array(size*size*3);
 for(let k=0;k<size*size;k++){samples[k*3]=owner[k]===2?1:0;samples[k*3+1]=owner[k]===1?1:0;}
 const hidden=T.propagateSameSheet(samples,owner,dist,size,{x:15,y:15,owner:1,radius:10});
 ok('隐藏瓣不借邻瓣色',hidden.value&&hidden.value[0]<0.05&&hidden.value[1]>0.9);
 const far=T.propagateSameSheet(samples,owner,dist,size,{x:28,y:28,owner:1,radius:4});
 ok('远隐藏区淡出',far.weight<0.5);
 // tangent gradient平面回收
 const e=[1,0,0.3],f=[0,1,-0.2]; // h=0.3x-0.2y 沿边差
 const g=T.tangentGradient(e,f,0.3,-0.2,[0,0,1],10);
 ok('切平面梯度回收斜率',Math.abs(g[0]-0.3)<0.05&&Math.abs(g[1]+0.2)<0.05);}
console.log(`camellia-kernels: ${pass} pass, ${fail} fail`);process.exit(fail?1:0);
