// stylize-system 纯函数核单测: node tests/stylize-system.test.mjs
import { linearToOklab, oklabToLinear, bayerMatrix, bayerThreshold,
  posterizeOklab, heightBand, toonRamp, keyFillBands, styleBlend,
  shadowHueShift, depthEdgeMask, ndcDepthToLinear, glNdcDepthToLinear,
  paintShade, rimLight, outlineThenPosterize
} from '../adapters/threejs/systems/stylize-system.js';
import { perspectiveMatrix } from '../adapters/threejs/detail/render-kernels.js';
import * as SR from '../adapters/threejs/detail/software-raster.js';
let pass=0,fail=0;
const ok=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n));};
const near=(a,b,e=1e-9)=>Math.abs(a-b)<e;
const near3=(a,b,e=1e-9)=>near(a[0],b[0],e)&&near(a[1],b[1],e)&&near(a[2],b[2],e);
const eq3=(a,b)=>a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2];
const lum=c=>.2126*c[0]+.7152*c[1]+.0722*c[2];
const throws=f=>{let t=false;try{f();}catch{t=true;}return t;};

// ---- Oklab:白点/往返/原色方向(公共定义锚定) ----
const W=linearToOklab([1,1,1]);
ok('oklab white L~1 a~0 b~0', near(W[0],1,1e-6)&&near(W[1],0,1e-6)&&near(W[2],0,1e-6));
let rt=true;
for(const c of [[1,0,0],[0,1,0],[0,0,1],[1,1,0],[.2,.5,.9],[.7,.1,.3],[0,0,0],[1,1,1]])
  if(!near3(oklabToLinear(linearToOklab(c)),c,1e-9))rt=false;
ok('oklab round trip 1e-9', rt);
let rt2=true;
for(const lab of [[.5,.1,-.2],[.8,-.05,.1],[.3,0,0]])
  if(!near3(linearToOklab(oklabToLinear(lab)),lab,1e-9))rt2=false;
ok('oklab inverse round trip 1e-9', rt2);
const R=linearToOklab([1,0,0]),B=linearToOklab([0,0,1]),Y=linearToOklab([1,1,0]);
ok('red a>0 L~.628', R[1]>0&&R[0]>.6);
ok('blue b<0', B[2]<0);
ok('yellow b>0', Y[2]>0);
// Ottosson 公开样例:线性红(即 sRGB #ff0000)≈ L.628 a.225 b.126
ok('red published anchor', near(R[0],.628,2e-3)&&near(R[1],.225,2e-3)&&near(R[2],.126,2e-3));
let grayMono=true,last=-1;
for(let g=0;g<=1.001;g+=.05){ const L=linearToOklab([g,g,g])[0]; if(L<last)grayMono=false; last=L; }
ok('gray L monotonic', grayMono);

// ---- bayer ----
const b2=bayerMatrix(2);
ok('bayer 2x2 known', b2[0][0]===0&&b2[0][1]===.5&&b2[1][0]===.75&&b2[1][1]===.25);
for(const n of [2,4,8]){
  const m=bayerMatrix(n),vals=new Set();
  let in01=true;
  for(const row of m)for(const v of row){ vals.add(v); if(v<0||v>=1)in01=false; }
  ok(`bayer ${n} distinct n^2 in [0,1)`, vals.size===n*n&&in01); }
ok('bayer deterministic', JSON.stringify(bayerMatrix(4))===JSON.stringify(bayerMatrix(4)));
let thrOk=true;
for(let k=0;k<16;k++){ const t=bayerThreshold(k/16); if(t<0||t>=1)thrOk=false; }
ok('bayerThreshold sweep+wrap', thrOk&&bayerThreshold(1.25)===bayerThreshold(.25));

// ---- posterize:分档上限/均值误差/抖动更接近/幂等/色相保持 ----
const steps=5,N=96;
let errNo=0,cnt=0;
const distinct=new Set();
for(let i=0;i<N;i++){
  const g=(i+.5)/N,rgb=[g,g,g];
  const trueL=linearToOklab(rgb)[0];
  const out=posterizeOklab(rgb,{lSteps:steps,cSteps:steps,ditherAmpL:0,ditherAmpC:0});
  const outL=linearToOklab(out)[0];
  errNo+=Math.abs(outL-trueL); cnt++;
  distinct.add(Math.round(outL*1e6)); }
ok('posterize distinct <= lSteps', distinct.size<=steps);
ok('posterize no-dither mean err < half level', errNo/cnt<.5/(steps-1));
let errD=0;
for(let i=0;i<N;i++){
  const g=(i+.5)/N,rgb=[g,g,g];
  const trueL=linearToOklab(rgb)[0];
  let acc=0;
  for(let k=0;k<16;k++){
    const o=posterizeOklab(rgb,{lSteps:steps,cSteps:steps,ditherAmpL:.5,ditherAmpC:0,ditherPhase:k/16});
    acc+=linearToOklab(o)[0]; }
  errD+=Math.abs(acc/16-trueL); }
ok('posterize dither mean closer', errD/N<errNo/cnt);
const sat=[.7,.1,.3];
const hueIn=Math.atan2(linearToOklab(sat)[2],linearToOklab(sat)[1]);
const hs=posterizeOklab(sat,{lSteps:8,cSteps:8,ditherAmpL:0,ditherAmpC:0});
const hueOut=Math.atan2(linearToOklab(hs)[2],linearToOklab(hs)[1]);
ok('posterize hue preserved', near(hueOut,hueIn,.05));
const cfg5={lSteps:steps,cSteps:steps,ditherAmpL:0,ditherAmpC:0};
ok('posterize idempotent', near3(posterizeOklab(posterizeOklab([.4,.4,.4],cfg5),cfg5),posterizeOklab([.4,.4,.4],cfg5),1e-12));
ok('posterize deterministic', eq3(posterizeOklab([.3,.6,.9],{}),posterizeOklab([.3,.6,.9],{})));

// ---- 回归(2026-12-19):默认参数平灰可用——amp 以步长为单位/无彩色不注入假色度 ----
// 文档示例 cfg(.md 用法)平灰 16 相位:全中性、L 峰峰 ≤1 步、均值无红偏
{const docCfg={lSteps:12,cSteps:28,ditherAmpL:.25,ditherAmpC:.15};
 const outs=[];for(let k=0;k<16;k++)
   outs.push(posterizeOklab([.18,.18,.18],{...docCfg,ditherPhase:k/16}));
 const Ls=outs.map(o=>linearToOklab(o)[0]);
 const mean=outs.reduce((a,o)=>a.map((v,i)=>v+o[i]/16),[0,0,0]);
 ok('default flat gray neutral', outs.every(o=>Math.max(...o)-Math.min(...o)<.01));
 ok('default flat gray L pp <= 1 step', Math.max(...Ls)-Math.min(...Ls)<=1/11+1e-9);
 ok('default flat gray mean no red bias', Math.abs(mean[0]-mean[2])<.01);
 // 大色度抖动也不给无彩色注入(hue=0 假色度守卫)
 const big=[];for(let k=0;k<16;k++)
   big.push(posterizeOklab([.18,.18,.18],{ditherAmpL:0,ditherAmpC:2,ditherPhase:k/16}));
 ok('achromatic gate blocks chroma dither',
   big.every(o=>Math.max(...o)-Math.min(...o)<.01));
 // 近灰(C<半步)同样不注入;真彩色默认参数仍保留色度
 const nearGray=[];for(let k=0;k<16;k++)
   nearGray.push(posterizeOklab([.18,.175,.17],{ditherPhase:k/16}));
 ok('near-gray stays neutral',
   nearGray.every(o=>Math.max(...o)-Math.min(...o)<.01));
 const satOut=posterizeOklab([.5,.2,.1],{});
 ok('default saturated keeps chroma', satOut[0]>satOut[1]&&satOut[1]>satOut[2]
   &&satOut[0]-satOut[2]>.2);
 // amp=1 步:相位间至多跨相邻两级(L 峰峰 ≤1 步),不是旧绝对单位的 4 步噪声带
 const one=[];for(let k=0;k<16;k++)
   one.push(linearToOklab(posterizeOklab([.18,.18,.18],
     {ditherAmpL:1,ditherAmpC:0,ditherPhase:k/16}))[0]);
 ok('ditherAmpL=1 is one step pp', Math.max(...one)-Math.min(...one)<=1/11+1e-9);}

// ---- heightBand:边界抖动混合比例(统计) ----
const stops=[[0,[.1,.2,.3]],[1,[.5,.6,.7]],[2,[.9,.8,.7]]];
ok('band below first', eq3(heightBand(-1,stops),stops[0][1]));
ok('band above last', eq3(heightBand(5,stops),stops[2][1]));
ok('band mid', eq3(heightBand(1.5,stops),stops[1][1]));
ok('band boundary no-dither lower', eq3(heightBand(1,stops),stops[0][1]));
let up=0;
for(let k=0;k<16;k++)
  if(eq3(heightBand(1,stops,{ditherAmp:.25,ditherPhase:k/16}),stops[1][1]))up++;
ok('band dither ratio = 1/2', up===8);

// ---- toonRamp / keyFillBands / styleBlend ----
const th=[.35,.65],vals=[.5,.8,1];
ok('toon low/mid/high', toonRamp(.1,th,vals)===.5&&toonRamp(.5,th,vals)===.8&&toonRamp(.9,th,vals)===1);
ok('toon boundary inclusive', toonRamp(.35,th,vals)===.8&&toonRamp(.65,th,vals)===1);
const outs=new Set(); let mono=true,prev=-1;
for(let x=0;x<=1.0001;x+=.01){ const v=toonRamp(x,th,vals); outs.add(v); if(v<prev)mono=false; prev=v; }
ok('toon distinct=len monotonic', outs.size===vals.length&&mono);
ok('keyfill monotonic in key', keyFillBands(-1,0)<keyFillBands(.5,0)&&keyFillBands(.5,0)<keyFillBands(1,0));
ok('keyfill fill adds + bounded', keyFillBands(1,1)>keyFillBands(1,-1)
  &&keyFillBands(1,1)<=1.5&&keyFillBands(-1,-1)>=0);
ok('blend k0/k1/clamp', styleBlend(.2,.8,0)===.2&&styleBlend(.2,.8,1)===.8&&styleBlend(.2,.8,2)===.8);
ok('blend mid + arrays', near(styleBlend(.2,.8,.25),.35)&&near3(styleBlend([0,1,0],[1,0,1],.5),[.5,.5,.5]));

// ---- shadowHueShift:luma 保持 ----
const lit=[.8,.5,.3],warm=[.9,.6,.35],cool=[.35,.45,.75];
let lumaOk=true;
for(const v of [0,.3,.7,.95,1])
  if(!near(lum(shadowHueShift(lit,warm,cool,v)),lum(lit),1e-6))lumaOk=false;
ok('shadow luma preserved 1e-6', lumaOk);
ok('shadow vis1 identity', eq3(shadowHueShift(lit,warm,cool,1),lit));
const full=shadowHueShift(lit,warm,cool,0);
ok('shadow deep shifts cool (b/r up)', full[2]/full[0]>lit[2]/lit[0]);

// ---- depthEdgeMask:距离无关线宽 ----
const w=4,h=3;
const flat=new Float32Array(w*h).fill(1);
ok('depth flat no edge', depthEdgeMask(flat,w,h).every(v=>v===0));
const d1=new Float32Array([1,1,1.05,1.05, 1,1,1.05,1.05, 1,1,1.05,1.05]);
const m1=depthEdgeMask(d1,w,h,{threshold:.01,depthScale:1});
ok('depth step detected', m1[1]===1&&m1[0]===0);
const m2=depthEdgeMask(d1.map(v=>v*2),w,h,{threshold:.01,depthScale:1});
ok('depth 2x same relative step detected', m2[1]===1);
ok('depth last col/row zero', m1[3]===0&&m1[9]===0&&m1[11]===0);

// ---- paintShade / rimLight ----
const prgb=[.5,.4,.3];
ok('paint neutral identity', eq3(paintShade(prgb,[.5,.5,.5]),prgb));
const pv1=paintShade(prgb,[.7,.5,.5]),pv0=paintShade(prgb,[.3,.5,.5]);
ok('paint value direction', pv1.every((c,i)=>c>pv0[i]));
const pw=paintShade(prgb,[.5,.7,.3]),pc=paintShade(prgb,[.5,.3,.7]);
ok('paint warm vs cool', pw[0]>pc[0]&&pw[2]<pc[2]);
ok('rim facing ~0', rimLight([0,0,1],[0,0,1],[1,1,1]).every(v=>v===0));
ok('rim grazing = strength', near(rimLight([0,0,1],[1,0,0],[1,1,1],{power:2,strength:1})[0],1,1e-12));
const mid=rimLight([0,0,1],[1,0,1],[1,1,1],{power:2,strength:1})[0];
ok('rim monotonic in angle', mid>0&&mid<1);
ok('rim strength scales', rimLight([0,0,1],[1,0,0],[1,1,1],{power:2,strength:.5})[0]===.5);

// ---- 链序封装 == 手工两步 ----
const cfg={edgeThreshold:.02,depthScale:1,lSteps:6,cSteps:8,ditherAmpL:0,ditherAmpC:0};
ok('outline fires ink', eq3(outlineThenPosterize([.5,.5,.5],1,[1.2,1],cfg),[.03,.03,.035]));
const chainRgb=[.4,.5,.6];
ok('chain == manual order', near3(outlineThenPosterize(chainRgb,1,[1.005,1.006],cfg),
  posterizeOklab(chainRgb,cfg),1e-12));

// ---- 回归(2026-12-19):描边默认阈值相对量级——斜面 5% 阶跃不墨,真轮廓墨 ----
{const ink=[.03,.03,.035];
 const slope=outlineThenPosterize([.5,.5,.5],10,[10.5,10.4],{});
 ok('outline default slope 5% no ink', !eq3(slope,ink)
   &&Math.max(...slope)-Math.min(...slope)<.01);
 ok('outline default silhouette ink',
   eq3(outlineThenPosterize([.5,.5,.5],10,[20,10],{}),ink));
 const slopeDepth=new Float32Array([10,10.5,10.5,10.5, 10,10.5,10.5,10.5, 10,10.5,10.5,10.5]);
 ok('depthEdgeMask default slope no edge',
   depthEdgeMask(slopeDepth,4,3).every(v=>v===0));
 const silDepth=new Float32Array([10,20,20,20, 10,20,20,20, 10,20,20,20]);
 ok('depthEdgeMask default silhouette edge', depthEdgeMask(silDepth,4,3)[0]===1);}

// ---- 守卫负对照 ----
ok('guards: bayer n / steps / toon len+order / band stops / mask size / zero luma',
  throws(()=>bayerMatrix(3))&&throws(()=>posterizeOklab([0,0,0],{lSteps:1}))
  &&throws(()=>toonRamp(.5,[.5],[.1,.2,.3]))&&throws(()=>toonRamp(.5,[.6,.3],[.1,.2,.3]))
  &&throws(()=>heightBand(0,[]))&&throws(()=>depthEdgeMask(new Float32Array(3),4,3))
  &&throws(()=>shadowHueShift([.5,.5,.5],[0,0,0],[0,0,0],.5))
  &&throws(()=>rimLight([0,0,0],[0,0,1],[1,1,1])));


// ---- 打磨回归(2026-12-19 第1轮A组) ----
ok('regress NaN/Inf guards throw not silent wrong answer',
  throws(()=>bayerThreshold(NaN))
  &&throws(()=>posterizeOklab([.5,.5,.5],{lSteps:2.5}))
  &&throws(()=>posterizeOklab([.5,.5,.5],{lSteps:Infinity}))
  &&throws(()=>posterizeOklab([.5,.5,.5],{ditherAmpL:NaN}))
  &&throws(()=>posterizeOklab([NaN,0,0]))&&throws(()=>posterizeOklab([.5]))
  &&throws(()=>heightBand(NaN,[[0,[1,0,0]],[10,[0,1,0]]]))
  &&throws(()=>heightBand(5,[[10,[1,0,0]],[0,[0,1,0]]]))
  &&throws(()=>toonRamp(NaN,[.3,.65],[.55,.8,1]))
  &&throws(()=>toonRamp(.5,[NaN],[.55,1]))
  &&throws(()=>styleBlend(.5,1,NaN))
  &&throws(()=>styleBlend(.5,[0,0,0],.5))
  &&throws(()=>styleBlend([1,1,1],[0],.5))
  &&throws(()=>shadowHueShift([.5,.5,.5],[.4,.3,.2],[.2,.3,.5],NaN))
  &&throws(()=>depthEdgeMask([1,10,1,10],2,2,{threshold:NaN}))
  &&throws(()=>depthEdgeMask([1,10,1,10,1,10],2.5,2))
  &&throws(()=>paintShade([.5,.5,.5],[.5,.5,.5],{power:NaN}))
  &&throws(()=>rimLight([0,0,1],[0,0,1],[1,1,1],{power:-1}))
  &&throws(()=>outlineThenPosterize([.5,.5,.5],5,[5,5],{edgeThreshold:-1}))
  &&throws(()=>outlineThenPosterize([.5,.5,.5],5,[NaN,NaN])));
ok('regress depth Inf sky still legal',
  depthEdgeMask([1,Infinity,1,Infinity],2,2)[0]===1
  &&outlineThenPosterize([.5,.5,.5],Infinity,[1,1]).every(Number.isFinite));

// ---- 回归(2026-12-19 第2轮D组):默认标定 cSteps=28/dither .25/.15/edge .15 ----
// 淡色(C≈.043)默认不量成灰(cSteps=11 时→0);平灰分裂占比≈ampL(.25→23/96)
{const lin=[.95,.8,.82].map(v=>Math.pow(v,2.2));
 const lab=linearToOklab(lin),C=Math.hypot(lab[1],lab[2]);
 const lo=linearToOklab(posterizeOklab(lin,{ditherAmpL:0,ditherAmpC:0}));
 ok('default cSteps keeps pale chroma', Math.hypot(lo[1],lo[2])>C*.7);
 let split=0;
 for(let li=2;li<98;li++){const g=Math.pow(li/100,3),s=new Set();
   for(let k=0;k<16;k++)s.add(posterizeOklab([g,g,g],{ditherPhase:k/16})[0].toFixed(5));
   if(s.size>1)split++;}
 ok('default dither flat split ~ampL', split>=15&&split<=32);
 // NDC 深度直喂默认阈值墨占比 0(无通用阈值),转线性后轮廓检出
 const W=64,H=64,ndc=z=>200*(z-.5)/(z*199.5);
 const d=new Float32Array(W*H),dl=new Float32Array(W*H);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const z=(x>16&&x<40&&y>16&&y<48)?6:10+y/H*20;
   d[y*W+x]=ndc(z);dl[y*W+x]=ndcDepthToLinear(ndc(z),.5,200);}
 const ink=m=>m.reduce((a,b)=>a+b,0)/(W*H);
 ok('ndc raw no ink, linearized ink',
   ink(depthEdgeMask(d,W,H))===0&&ink(depthEdgeMask(dl,W,H))>.005);
 ok('ndcDepthToLinear anchors+guards',
   near(ndcDepthToLinear(ndc(6),.5,200),6,1e-9)
   &&ndcDepthToLinear(1,.5,200)===200&&ndcDepthToLinear(0,.5,200)===.5
   &&throws(()=>ndcDepthToLinear(1.2,.5,200))&&throws(()=>ndcDepthToLinear(.5,200,.5)));
 // 默认阈值 .15 检出远低对比轮廓 50→60m(旧默认 .2 漏描)
 ok('default edge far silhouette',
   depthEdgeMask(new Float32Array([50,60,60,60,50,60,60,60,50,60,60,60]),4,3)[0]===1);}

// ---- 第3轮G组:墨线双口径对账 + 深度三域 + 未知 cfg 键 ----
// 场景:64x64,24x24 物体 6m/背景 60m,默认阈值。forward 47 / abs 右下 95 /
// abs 四邻 188(≈4x:四边x两侧,四角外侧像素四邻皆背景故 188 非 192)。
{const W=64,H=64,d=new Float32Array(W*H).fill(60);
 for(let y=20;y<44;y++)for(let x=20;x<44;x++)d[y*W+x]=6;
 const ink=m=>[...m].reduce((a,b)=>a+b,0);
 const at=(x,y)=>d[Math.min(H-1,Math.max(0,y))*W+Math.min(W-1,Math.max(0,x))];
 const outlineMask=(nbFn,cfg={})=>{const m=new Float32Array(W*H);
   for(let y=0;y<H;y++)for(let x=0;x<W;x++){
     const out=outlineThenPosterize([.5,.5,.5],d[y*W+x],nbFn(x,y),{ink:[0,0,0],...cfg});
     if(out[0]===0&&out[1]===0)m[y*W+x]=1;}return m;};
 const eqMask=(a,b)=>a.every((v,i)=>v===b[i]);
 const fwd=depthEdgeMask(d,W,H),abs=depthEdgeMask(d,W,H,{mode:'abs'});
 ok('ink calibers 47/95/188 (forward/abs-rd/abs-4nb)',
   ink(fwd)===47&&ink(abs)===188
   &&ink(outlineMask((x,y)=>[at(x+1,y),at(x,y+1)]))===95
   &&ink(outlineMask((x,y)=>[at(x+1,y),at(x-1,y),at(x,y+1),at(x,y-1)]))===188);
 ok('mask abs == outline 4nb per-pixel',
   eqMask(abs,outlineMask((x,y)=>[at(x+1,y),at(x-1,y),at(x,y+1),at(x,y-1)])));
 ok('outline edgeMode forward + right/down == mask forward per-pixel',
   eqMask(fwd,outlineMask((x,y)=>(x===W-1||y===H-1)?[d[y*W+x],d[y*W+x]]
     :[at(x+1,y),at(x,y+1)],{edgeMode:'forward'})));
 // 默认不变:mask 默认=forward(末行/末列永不落墨),outline 默认=abs。
 const corner=new Float32Array([60,60,60,60,60,60,60,60,60,60,60,6]);
 ok('forward last row/col never ink (legacy), abs inks corner',
   depthEdgeMask(corner,4,3).every(v=>v===0)
   &&depthEdgeMask(corner,4,3,{mode:'abs'})[11]===1);
 ok('edge mode guards', throws(()=>depthEdgeMask(d,W,H,{mode:'both'}))
   &&throws(()=>outlineThenPosterize([.5,.5,.5],6,[60],{edgeMode:'both'})));}
// 深度三域:GL z 直喂 ndcDepthToLinear 静默错约一半,glNdcDepthToLinear 精确。
{const near_=.5,far_=200,glZ=eye=>{const a=(far_+near_)/(far_-near_),
   b=2*far_*near_/(far_-near_);return a-b/eye;};
 ok('glNdcDepthToLinear anchors + direct-feed wrong + guards',
   near(glNdcDepthToLinear(glZ(6),near_,far_),6,1e-9)
   &&near(glNdcDepthToLinear(glZ(60),near_,far_),60,1e-9)
   &&glNdcDepthToLinear(1,near_,far_)===far_&&glNdcDepthToLinear(-1,near_,far_)===near_
   &&ndcDepthToLinear(glZ(6),near_,far_)<3.1
   &&throws(()=>glNdcDepthToLinear(1.2,near_,far_))
   &&throws(()=>glNdcDepthToLinear(-1.2,near_,far_)));}
 // raster fb.depth(GL NDC z)直连描边墨 0,换算后轮廓检出且中心/角深度对账。
{const W=64,H=64,fb=SR.createFramebuffer(W,H);
 const mvp=perspectiveMatrix(Math.PI/2,1,.5,200);
 const quad=(half,z)=>({positions:[-half,-half,z,half,-half,z,half,half,z,-half,half,z],
   indices:[0,2,1,0,3,2]});
 SR.rasterizeTriangles(fb,quad(60,-60),mvp,{});
 SR.rasterizeTriangles(fb,quad(3,-6),mvp,{});
 const ink=m=>[...m].reduce((a,b)=>a+b,0);
 const lin=fb.depth.map(z=>glNdcDepthToLinear(z,.5,200));
 ok('raster depth direct ink 0, converted ink>0, centre~6 corner~60',
   ink(depthEdgeMask(fb.depth,W,H))===0&&ink(depthEdgeMask(lin,W,H))>0
   &&near(lin[32*W+32],6,.05)&&near(lin[2*W+2],60,1));}
// 未知 cfg 键抛错;共享 cfg(描边+量化联合集)喂两件照常。
{const th=f=>{try{f();return false;}catch{return true;}};
 const shared={edgeThreshold:.15,depthScale:1,ink:[0,0,0],lSteps:12};
 ok('unknown cfg keys throw (stylize), shared cfg still works',
   th(()=>posterizeOklab([.5,.5,.5],{lStep:3}))
   &&th(()=>heightBand(0,[[0,[0,0,0]]],{ditherAm:1}))
   &&th(()=>keyFillBands(0,0,{fillGai:1}))
   &&th(()=>depthEdgeMask(new Float32Array(4),2,2,{threshol:0}))
   &&th(()=>paintShade([.5,.5,.5],[.5,.5,.5],{powe:1}))
   &&th(()=>rimLight([0,0,1],[0,0,1],[1,1,1],{strengt:1}))
   &&th(()=>outlineThenPosterize([.5,.5,.5],6,[6],{edgeThreshol:0}))
   &&!th(()=>posterizeOklab([.5,.5,.5],shared))
   &&!th(()=>outlineThenPosterize([.5,.5,.5],6,[6],shared)));}


// ---- 第4轮J组:模糊探针真 bug 回归 ----
// rim 法线∥视线+分数 power:舍入 f<0 时 pow(负,分数)=NaN(探针 32% 命中)
{const n=[0.0403384231030941,-0.4898973279632628,-0.5251516029238701];
 ok('rim parallel fractional power finite ~0',
   rimLight(n,n,[1,1,1],{power:4.37}).every(v=>Number.isFinite(v)&&near(v,0,1e-12))
   &&rimLight([1e308,1e308,0],[1e308,1e308,0],[1,1,1],{power:4.37})
     .every(v=>Number.isFinite(v)&&near(v,0,1e-12)));}
// shadow 支撑集不交(lit 纯蓝/影色纯红,v=0):lr=0 除零曾 NaN;连续延拓=lit
ok('shadow disjoint support identity not NaN',
  eq3(shadowHueShift([0,0,1],[1,0,0],[1,0,0],0),[0,0,1])
  &&eq3(shadowHueShift([1,0,0],[0,1,0],[0,0,1],0),[1,0,0])
  &&near3(shadowHueShift([0,0,1],[1,0,0],[1,0,0],.001),[0,0,1],1e-12));
// 负深度平坦区曾全墨(阈值变负):钳 ≥0 后两口径+outline 皆不墨
ok('negative flat depth not all ink',
  depthEdgeMask(new Float32Array([-5,-5,-5,-5]),2,2).every(v=>v===0)
  &&depthEdgeMask(new Float32Array([-5,-5,-5,-5]),2,2,{mode:'abs'}).every(v=>v===0)
  &&!eq3(outlineThenPosterize([.5,.5,.5],-5,[-5,-5]),[.03,.03,.035]));
// threshold=0×Inf 天空曾 thr=NaN 吞天际线
ok('threshold 0 skyline still inked',
  depthEdgeMask(new Float32Array([6,Infinity,6,Infinity]),2,2,{threshold:0})[0]===1
  &&eq3(outlineThenPosterize([.5,.5,.5],6,[Infinity],{edgeThreshold:0}),[.03,.03,.035]));

console.log(`stylize-system: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
