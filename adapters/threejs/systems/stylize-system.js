// systems/stylize-system @approx 风格化NPR链纯函数核:Oklab明度/色度分离量化+有序抖动/高度色带/toon双光带/色相偏移阴影/深度描边/厚涂笔触/菲涅尔边光/链序封装
// 规格 spec/astra-gallery-mechanisms.md §7;本文件只放纯函数核与用法示例。
// 纪律:颜色一律线性光[r,g,b]0..1;函数对单像素,批量用Array.map;参数皆起始带(tuned);零依赖可node单测,未实渲验证。
const clamp01=v=>v<0?0:v>1?1:v;
// 线性光 luma 权重(Rec.709 标准定义值),阴影保亮度重标定用
const LUMA=[.2126,.7152,.0722];
const luma=c=>LUMA[0]*c[0]+LUMA[1]*c[1]+LUMA[2]*c[2];

// ---------- Oklab(§7;Björn Ottosson 公开色彩空间定义=公共数学) ----------
// 线性sRGB -> LMS -> 立方根 -> Oklab。与 detail/color-kernels 的 CIE Lab 并列不重复:
// 那边 Lab 供验收 ΔE2000,这边 Oklab 供实时量化(感知均匀,L/C 天然分离,无需查表)。
const OK_M1=[.4122214708,.5363325363,.0514459929,.2119034982,.6806995451,.1073969566,
  .0883024619,.2817188376,.6299787005];
const OK_M2=[.2104542553,.7936177850,-.0040720468,1.9779984951,-2.4285922050,.4505937099,
  .0259040371,.7827717662,-.8086757660];
// 逆矩阵不抄 10 位舍入表(Ottosson 正/逆表各自舍入,对合误差 ~2.6e-7):
// 载入时对正矩阵求精确逆(伴随矩阵=公共数学),往返降到 float64 舍入级。
function inv3(m){
  const [a,b,c,d,e,f,g,h,i]=m;
  const A=e*i-f*h,B=-(d*i-f*g),C=d*h-e*g,det=a*A+b*B+c*C;
  return [A/det,-(b*i-c*h)/det,(b*f-c*e)/det,
    B/det,(a*i-c*g)/det,-(a*f-c*d)/det,
    C/det,-(a*h-b*g)/det,(a*e-b*d)/det]; }
const OK_M2I=inv3(OK_M2),OK_M1I=inv3(OK_M1);
const mul3=(m,v)=>[m[0]*v[0]+m[1]*v[1]+m[2]*v[2],m[3]*v[0]+m[4]*v[1]+m[5]*v[2],
  m[6]*v[0]+m[7]*v[1]+m[8]*v[2]];
export function linearToOklab(rgb){ return mul3(OK_M2,mul3(OK_M1,rgb).map(Math.cbrt)); }
export function oklabToLinear(lab){ return mul3(OK_M1I,mul3(OK_M2I,lab).map(v=>v*v*v)); }

// ---------- 有序抖动阈值(bayer 递归定义=公共数学) ----------
// B(2n)=[[4B,4B+2],[4B+3,4B+1]];归一化除以 n²,值域 [0,1)
export function bayerMatrix(n){
  if(n!==2&&n!==4&&n!==8)throw new Error('bayerMatrix n in {2,4,8}');
  const Q=[[0,2],[3,1]];
  let m=[[0]],s=1;
  while(s<n){
    const q=m,m2=[];
    for(let y=0;y<2*s;y++){ m2[y]=[];
      for(let x=0;x<2*s;x++)m2[y][x]=4*q[y%s][x%s]+Q[y<s?0:1][x<s?0:1]; }
    m=m2; s*=2; }
  const k=1/(n*n);
  return m.map(row=>row.map(v=>v*k)); }
const B4=(()=>{ const flat=[];
  for(const row of bayerMatrix(4))for(const v of row)flat.push(v);
  return flat; })();
// ditherPhase∈[0,1):调用方按像素传 (x&3)+((y&3)<<2) 的 /16,经标量保住 bayer 的 2D 有序结构
export function bayerThreshold(phase=0){
  const p=((phase%1)+1)%1;
  return B4[Math.min(15,Math.floor(p*16))]; }

// ---------- Oklab 后量化(§7;明度/色度分离量化,抖动加在量化前) ----------
// lSteps/cSteps 非对称、ditherAmpL>ditherAmpC 非对称(明度抖动略大):色彩不发灰。
// 量化放描边之后(见 outlineThenPosterize)以保线锐利。
const quant=(x,steps)=>Math.min(steps-1,Math.max(0,Math.floor(x*(steps-1)+.5)))/(steps-1);
export function posterizeOklab(rgb,{lSteps=12,cSteps=18,ditherAmpL=.4,ditherAmpC=.25,ditherPhase=0}={}){
  if(!(lSteps>=2)||!(cSteps>=2))throw new Error('posterizeOklab steps>=2');
  const b=bayerThreshold(ditherPhase)-.5;
  const lab=linearToOklab(rgb);
  const L=quant(lab[0]+ditherAmpL*b,lSteps);
  const C=Math.hypot(lab[1],lab[2]);
  const Cq=quant(Math.max(0,C+ditherAmpC*b),cSteps);
  const hue=C>1e-9?Math.atan2(lab[2],lab[1]):0;
  return oklabToLinear([L,Math.cos(hue)*Cq,Math.sin(hue)*Cq]).map(v=>clamp01(v)); }

// ---------- 离散高度色带(§7;边界有序抖动) ----------
// stops=[[y,rgb],...] y 升序;低于首档取首档。抖动抖「边界高度」不是颜色插值——色带是硬的。
// 边界语义:无抖动时 y 恰在边界归下档;ditherAmp 为边界高度抖动量(与档距同单位)。
export function heightBand(y,stops,{ditherAmp=0,ditherPhase=0}={}){
  if(!Array.isArray(stops)||stops.length<1)throw new Error('heightBand stops>=1');
  let i=0;
  if(stops.length>1){
    const b=bayerThreshold(ditherPhase)-.5;
    for(let k=1;k<stops.length;k++)
      if(y>stops[k][0]+ditherAmp*b)i=k; }
  return [...stops[i][1]]; }

// ---------- toon 光带(§7) ----------
// x<thresholds[0]->values[0];…;≥末阈值->values[末]
export function toonRamp(x,thresholds,values){
  if(!Array.isArray(thresholds)||!Array.isArray(values)||values.length!==thresholds.length+1)
    throw new Error('toonRamp values.length=thresholds.length+1');
  for(let k=1;k<thresholds.length;k++)
    if(!(thresholds[k]>thresholds[k-1]))throw new Error('toonRamp thresholds ascending');
  let i=0;
  while(i<thresholds.length&&x>=thresholds[i])i++;
  return values[i]; }
const smooth01=x=>{const t=clamp01(x);return t*t*(3-2*t);};
// 固定 key/fill 双方向光带(三档 key+平滑 fill);双面法线翻转由调用方在算 ndl 前做(n·eye<0 翻)
export function keyFillBands(ndlKey,ndlFill,{keyThresholds=[.3,.65],keyValues=[.55,.8,1],fillGain=.35}={}){
  return toonRamp(ndlKey,keyThresholds,keyValues)+fillGain*smooth01((ndlFill+1)/2); }
// 同一材质卡通↔写实连续混合;标量或逐通道数组皆可,k 钳 [0,1]
export function styleBlend(toonLit,pbrLit,k){
  const t=clamp01(k);
  if(Array.isArray(toonLit))return toonLit.map((v,i)=>v*(1-t)+pbrLit[i]*t);
  return toonLit*(1-t)+pbrLit*t; }

// ---------- 阴影=色相偏移而非变黑(§7) ----------
// visibility 1=受光,0=全影;深影偏 cool(天光),浅影偏 warm(反弹光),输出按原 luma 重标定。
export function shadowHueShift(litColor,shadowWarm,shadowCool,visibility){
  const v=clamp01(visibility);
  if(v>=1)return [...litColor];
  const target=[0,1,2].map(i=>shadowWarm[i]+(shadowCool[i]-shadowWarm[i])*(1-v));
  const lt=luma(target);
  if(!(lt>0))throw new Error('shadowHueShift shadow colors need luma>0');
  const l0=luma(litColor);
  if(!(l0>0))return [...litColor];
  const tint=target.map(t=>1+(1-v)*(t/lt-1));
  const out=litColor.map((c,i)=>c*tint[i]);
  const lr=luma(out)/l0;
  return out.map(c=>c/lr); }

// ---------- 深度描边(§7) ----------
// depth 为行主序 w*h 线性深度(远=大)。右/下邻域深度差 > 阈值×(1+depth·depthScale):
// 深度越大阈值越大→同样相对阶跃在任何距离都检出,远处线宽不膨胀。
export function depthEdgeMask(depth,w,h,{threshold=.01,depthScale=1}={}){
  if(!(w>0&&h>0)||depth.length<w*h)throw new Error('depthEdgeMask needs depth[w*h]');
  const m=new Float32Array(w*h);
  for(let y=0;y<h-1;y++)for(let x=0;x<w-1;x++){
    const i=y*w+x,d=depth[i];
    if(Math.max(depth[i+1]-d,depth[i+w]-d)>threshold*(1+d*depthScale))m[i]=1; }
  return m; }

// ---------- 厚涂笔触(§7;brushRGB 通道语义:R=明度扰动,G/B=冷暖偏移) ----------
// 全场材质共享同一张笔触图是风格一致性的来源;中性笔刷 (.5,.5,.5) 恒等。
// power 放大幅度(起始带);输出可能为负(色域外),裁剪是调用方的显式决定。
export function paintShade(rgb,brushRGB,{power=1}={}){
  const v=1+power*(brushRGB[0]-.5);
  const w=power*(brushRGB[1]-brushRGB[2]);
  return [rgb[0]*v+w*.5,rgb[1]*v,rgb[2]*v-w*.5]; }

// ---------- 菲涅尔边光(§7) ----------
export function rimLight(normal,viewDir,color,{power=2.5,strength=1}={}){
  const nl=Math.hypot(...normal),vl=Math.hypot(...viewDir);
  if(!(nl>0)||!(vl>0))throw new Error('rimLight needs non-zero vectors');
  const f=1-Math.abs(normal.reduce((s,c,i)=>s+c*viewDir[i],0)/(nl*vl));
  return color.map(c=>c*strength*Math.pow(f,power)); }

// ---------- 链序封装(§7;先描边后量化——墨线在量化前落定,不被抖动/色阶吃掉,保线锐利) ----------
export function outlineThenPosterize(rgb,depth,neighboursDepth,cfg={}){
  const thr=(cfg.edgeThreshold??.01)*(1+depth*(cfg.depthScale??1));
  for(const nd of neighboursDepth)
    if(Math.abs(nd-depth)>thr)return [...(cfg.ink??[.03,.03,.035])];
  return posterizeOklab(rgb,cfg); }
