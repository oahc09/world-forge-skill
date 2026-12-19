// stylize-system 纯函数核单测: node tests/stylize-system.test.mjs
import { linearToOklab, oklabToLinear, bayerMatrix, bayerThreshold,
  posterizeOklab, heightBand, toonRamp, keyFillBands, styleBlend,
  shadowHueShift, depthEdgeMask, paintShade, rimLight, outlineThenPosterize
} from '../adapters/threejs/systems/stylize-system.js';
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

// ---- 守卫负对照 ----
ok('guards: bayer n / steps / toon len+order / band stops / mask size / zero luma',
  throws(()=>bayerMatrix(3))&&throws(()=>posterizeOklab([0,0,0],{lSteps:1}))
  &&throws(()=>toonRamp(.5,[.5],[.1,.2,.3]))&&throws(()=>toonRamp(.5,[.6,.3],[.1,.2,.3]))
  &&throws(()=>heightBand(0,[]))&&throws(()=>depthEdgeMask(new Float32Array(3),4,3))
  &&throws(()=>shadowHueShift([.5,.5,.5],[0,0,0],[0,0,0],.5))
  &&throws(()=>rimLight([0,0,0],[0,0,1],[1,1,1])));

console.log(`stylize-system: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
