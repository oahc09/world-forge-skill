// systems/stylize-system @approx 风格化NPR链纯函数核:Oklab明度/色度分离量化+有序抖动/高度色带/toon双光带/色相偏移阴影/深度描边/厚涂笔触/菲涅尔边光/链序封装
// 规格 spec/astra-gallery-mechanisms.md §7;本文件只放纯函数核与用法示例。
// 纪律:颜色一律线性光[r,g,b]0..1;函数对单像素,批量用Array.map;参数皆起始带(tuned);零依赖可node单测,未实渲验证。
const clamp01=v=>v<0?0:v>1?1:v;
const fin=v=>Number.isFinite(v);
const isRGB=c=>Array.isArray(c)&&c.length===3&&c.every(fin);
// 线性光 luma 权重(Rec.709 标准定义值),阴影保亮度重标定用
const LUMA=[.2126,.7152,.0722];
const luma=c=>LUMA[0]*c[0]+LUMA[1]*c[1]+LUMA[2]*c[2];
// 未知 cfg 键抛错(2026-12-19 第3轮G组):拼错键名曾全静默忽略。只查 cfg/opts,
// 不查颜色/邻域等数据入参。outlineThenPosterize 的 cfg 是描边键与量化键的
// 联合集(共享 cfg 是既有用法),按联合白名单查,转发 posterize 前剥掉描边键。
const noUnknownCfg=(cfg,keys,name)=>{
  for(const k of Object.keys(cfg||{}))
    if(!keys.includes(k))throw new Error(name+' 未知 cfg 键 '+k+'(已知:'+keys.join('/')+')'); };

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
export function linearToOklab(rgb){
  if(!isRGB(rgb))throw new Error('linearToOklab rgb 须有限三元组');
  return mul3(OK_M2,mul3(OK_M1,rgb).map(Math.cbrt)); }
export function oklabToLinear(lab){
  if(!isRGB(lab))throw new Error('oklabToLinear lab 须有限三元组');
  return mul3(OK_M1I,mul3(OK_M2I,lab).map(v=>v*v*v)); }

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
  if(!fin(phase))throw new Error('bayerThreshold phase 须有限'); // NaN 曾返 undefined 污染整链
  const p=((phase%1)+1)%1;
  return B4[Math.min(15,Math.floor(p*16))]; }

// ---------- Oklab 后量化(§7;明度/色度分离量化,抖动加在量化前) ----------
// lSteps/cSteps 非对称、ditherAmpL>ditherAmpC 非对称(明度抖动略大):色彩不发灰。
// 量化放描边之后(见 outlineThenPosterize)以保线锐利。
// cSteps 标定(2026-12-19 第2轮D组色块矩阵探针:24 色相×C∈[.02,.32] 扫描):
// 色度量化网格铺满 [0,1],但真实色度只占 C≲0.35,步长 stepC=1/(cSteps-1)
// 相对典型色度很粗——cSteps=11(stepC=.10)时 C<.05 的淡色整片量成灰
// (扫描 380 色中 84 色灰化)、其余色度误差均值 .026;C=18(stepC=.059)仍
// 24 色灰化、淡色带(C .03–.08)平均膨胀 ×1.17。判据公式:不灰化要求
// 半步长小于要保住的最小色度,stepC/2<Cmin ⇔ cSteps>1+1/(2·Cmin);
// 取 Cmin=.02(刚可辨的淡色)→ cSteps≥27。默认 28(stepC=.037,探针灰化 0、
// 色度误差均值 .009),起始带 26–40:带下端只保 C≳.03,强风格化(故意压
// 色度分档)才下探到带外,且须接受淡色发灰。lSteps 默认 12 不变(明度
// 分带是风格主体,步长 1/11)。
// 参数语义(2026-12-19 修订,破坏性):ditherAmpL/C 以「量化步长」为单位,不是 Oklab
// 绝对单位——实际抖动量=amp×step×(bayer-.5),峰峰值=amp 步。旧版 .4 是绝对
// 单位(≈4.4 步峰峰,平灰成噪声带),要复现旧幅度须 amp=旧值/step
// (如 lSteps=12 时 .4→4.4),不推荐。amp>1 即过抖。
// dither 幅度标定(同轮探针:平色扫掠):平色区棋盘分裂的色阶占比≈amp 本身
// (ampL=.4→40% 的平灰色阶分裂成两级棋盘,跳变=1 整步 L≈.091,平色区
// 噪感明显;.25→24%,.15→15%);色度侧同理(ampC=.25→饱和平色 23% 分裂,
// .15→13%)。默认 ampL=.25/ampC=.15,起始带 ampL .1–.3、ampC .05–.2 且
// ampC<ampL:按能容忍的平色分裂占比选 amp(≈分裂占比),不是写死数。
// 无彩色守卫:色度抖动按 min(1,C/stepC) 门控——C=0 零注入(否则 hue=0 假色度
// 沿 +a 轴注入,平灰红偏),C≥1 步全量,之间线性;近灰色相本就不稳定,不该抖。
const quant=(x,steps)=>Math.min(steps-1,Math.max(0,Math.floor(x*(steps-1)+.5)))/(steps-1);
const POSTERIZE_KEYS=['lSteps','cSteps','ditherAmpL','ditherAmpC','ditherPhase'];
// 描边键与量化键共用一个 cfg 对象是既有用法(单测 chain==manual 即同 cfg 喂两件),
// 故 posterizeOklab 对描边键只认不读、outlineThenPosterize 对量化键透传,白名单取联合集。
const OUTLINE_KEYS=['edgeThreshold','depthScale','ink','edgeMode'];
export function posterizeOklab(rgb,opts={}){
  noUnknownCfg(opts,[...POSTERIZE_KEYS,...OUTLINE_KEYS],'posterizeOklab');
  const {lSteps=12,cSteps=28,ditherAmpL=.25,ditherAmpC=.15,ditherPhase=0}=opts;
  if(!Number.isInteger(lSteps)||lSteps<2||!Number.isInteger(cSteps)||cSteps<2
    ||!fin(ditherAmpL)||ditherAmpL<0||!fin(ditherAmpC)||ditherAmpC<0||!isRGB(rgb))
    throw new Error('posterizeOklab steps 整数>=2,amp>=0 有限,rgb 有限三元组');
  const b=bayerThreshold(ditherPhase)-.5;
  const lab=linearToOklab(rgb);
  const stepL=1/(lSteps-1),stepC=1/(cSteps-1);
  const L=quant(lab[0]+ditherAmpL*stepL*b,lSteps);
  const C=Math.hypot(lab[1],lab[2]);
  const cGate=Math.min(1,C/stepC);
  const Cq=quant(Math.max(0,C+ditherAmpC*stepC*cGate*b),cSteps);
  const hue=C>1e-9?Math.atan2(lab[2],lab[1]):0;
  return oklabToLinear([L,Math.cos(hue)*Cq,Math.sin(hue)*Cq]).map(v=>clamp01(v)); }

// ---------- 离散高度色带(§7;边界有序抖动) ----------
// stops=[[y,rgb],...] y 升序;低于首档取首档。抖动抖「边界高度」不是颜色插值——色带是硬的。
// 边界语义:无抖动时 y 恰在边界归下档;ditherAmp 为边界高度抖动量(与档距同单位)。
export function heightBand(y,stops,opts={}){
  noUnknownCfg(opts,['ditherAmp','ditherPhase'],'heightBand');
  const {ditherAmp=0,ditherPhase=0}=opts;
  if(!Array.isArray(stops)||stops.length<1)throw new Error('heightBand stops>=1');
  // y=NaN 曾静默落首档、stops 乱序静默错档:都抛错不猜
  if(!fin(y)||!fin(ditherAmp)||stops.some(st=>!fin(st[0])||!isRGB(st[1])))
    throw new Error('heightBand y/ditherAmp/stops 非法');
  for(let k=1;k<stops.length;k++)
    if(!(stops[k][0]>stops[k-1][0]))throw new Error('heightBand stops y 须严格升序');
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
  if(!fin(x)||!thresholds.every(fin)||!values.every(fin))
    throw new Error('toonRamp x/thresholds/values 须有限'); // x=NaN 曾静默落首档
  for(let k=1;k<thresholds.length;k++)
    if(!(thresholds[k]>thresholds[k-1]))throw new Error('toonRamp thresholds ascending');
  let i=0;
  while(i<thresholds.length&&x>=thresholds[i])i++;
  return values[i]; }
const smooth01=x=>{const t=clamp01(x);return t*t*(3-2*t);};
// 固定 key/fill 双方向光带(三档 key+平滑 fill);双面法线翻转由调用方在算 ndl 前做(n·eye<0 翻)
export function keyFillBands(ndlKey,ndlFill,opts={}){
  noUnknownCfg(opts,['keyThresholds','keyValues','fillGain'],'keyFillBands');
  const {keyThresholds=[.3,.65],keyValues=[.55,.8,1],fillGain=.35}=opts;
  if(!fin(ndlFill)||!fin(fillGain))throw new Error('keyFillBands ndlFill/fillGain 须有限');
  return toonRamp(ndlKey,keyThresholds,keyValues)+fillGain*smooth01((ndlFill+1)/2); }
// 同一材质卡通↔写实连续混合;标量或逐通道数组皆可,k 钳 [0,1]
export function styleBlend(toonLit,pbrLit,k){
  if(!fin(k))throw new Error('styleBlend k 须有限');
  const t=clamp01(k);
  // 标量×数组曾静默 NaN(md 示例本身踩过):两侧形态须一致
  if(Array.isArray(toonLit)||Array.isArray(pbrLit)){
    if(!Array.isArray(toonLit)||!Array.isArray(pbrLit)||toonLit.length!==pbrLit.length
      ||!toonLit.every(fin)||!pbrLit.every(fin))
      throw new Error('styleBlend 两侧须同为有限标量或等长有限数组');
    return toonLit.map((v,i)=>v*(1-t)+pbrLit[i]*t); }
  if(!fin(toonLit)||!fin(pbrLit))throw new Error('styleBlend 入参须有限');
  return toonLit*(1-t)+pbrLit*t; }

// ---------- 阴影=色相偏移而非变黑(§7) ----------
// visibility 1=受光,0=全影;深影偏 cool(天光),浅影偏 warm(反弹光),输出按原 luma 重标定。
export function shadowHueShift(litColor,shadowWarm,shadowCool,visibility){
  if(!isRGB(litColor)||!isRGB(shadowWarm)||!isRGB(shadowCool)||!fin(visibility))
    throw new Error('shadowHueShift 颜色须有限三元组,visibility 有限');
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
  // 支撑集不交(lit 纯蓝、影色纯红,v=0 时 tint 蓝通道=0):out 全零、lr=0,
  // 除零曾产 NaN。乘性 tint 无法把色相搬到 lit 没有的通道上,保 luma 无解;
  // v→0+ 极限即 lit 本身(重标定后恒等),故连续延拓返 lit,不猜新色相。
  if(!(lr>0))return [...litColor];
  return out.map(c=>c/lr); }

// ---------- 深度描边(§7) ----------
// depth 为行主序 w*h 线性深度(远=大,单位与场景一致)。右/下邻域深度差 >
// 阈值×(1+depth·depthScale):深度越大阈值越大→同样相对阶跃在任何距离都
// 检出,远处线宽不膨胀。depthScale=1 假设深度以「1 个单位」为近处参考尺度
// (如米制场景);深度整体缩放 s 倍时 depthScale 同步除以 s,相对语义不变。
// threshold 是相对量,无跨场景通用值——起始带由两个场景量夹出(2026-12-19
// 第2轮D组探针):下界 g=连续表面逐像素相对梯度 max(Δd/(1+d·depthScale))
// (地面斜面 2→42m:256 行时 g≈.052、512 行 .026、1080 行 .012,阈值≤g
// 则斜面成墨;旧默认 .01 正因此墨占 57%),上界 j=要描的最小轮廓相对阶跃
// (bg-d)/(1+d·depthScale)(近轮廓 6→10m j≈.57、远低对比 50→60m j≈.20、
// 3→3.6m j≈.15,阈值≥j 则该轮廓漏描)。取 g<threshold<j;典型场景
// g≈.01–.05、j≈.15–.9,起始带 .08–.3、默认 .15(探针:地面干净、
// 50→60m 远轮廓仍检出;.2 会漏掉它,只描强轮廓才取带上端)。
// 深度三域(跨件约定,登记 spec §15 第6项;同名 depth 不是一回事):
//   线性视距(远=大,米制场景即米)——本件描边/雾的输入域;
//   [0,1] 深度纹理值(three.js/WebGPU)——ndcDepthToLinear 转线性;
//   GL NDC z∈[-1,1](detail/software-raster 的 fb.depth,clear=1)——
//     glNdcDepthToLinear 转线性,多一层 (z+1)/2 映射。
// 直连陷阱(2026-12-19 第3轮G组探针,near=.5/far=200,6m 物体/60m 背景):
//   任一 NDC 域直喂描边墨量恒 0(NDC 阶跃随距离衰减两个量级,阈值项
//   threshold×(1+ndc)≈.15–.3 恒大于阶跃);GL z 直喂 ndcDepthToLinear
//   更阴险——z<0 抛错,但 z≥0 静默错值(6m 报 3.05m、60m 报 35.3m,
//   约错一半),不报错地把轮廓相对阶跃算错。先按来源域选换算件再描边。
export function ndcDepthToLinear(ndc,near,far){
  // [0,1] 深度(three.js/WebGPU 深度纹理口径)→ 线性视距;ndc=1(远平面/天空)
  // 返回 far,描边时与有限邻域的阶跃仍可检出天际线。
  if(!fin(ndc)||ndc<0||ndc>1||!fin(near)||!(near>0)||!fin(far)||!(far>near))
    throw new Error('ndcDepthToLinear ndc∈[0,1],0<near<far 有限');
  return near*far/(far-ndc*(far-near)); }
export function glNdcDepthToLinear(z,near,far){
  // GL NDC z∈[-1,1](software-raster fb.depth 口径,clear=1 即远平面)→ 线性视距。
  if(!fin(z)||z<-1||z>1)
    throw new Error('glNdcDepthToLinear z∈[-1,1] 有限(near/far 守卫同 ndcDepthToLinear)');
  return ndcDepthToLinear((z+1)/2,near,far); }
// 墨线双口径(同参数墨量差 4 倍的根因,第3轮G组探针:64×64,24×24 物体
// 6m/背景 60m,默认阈值):两因子各 ×2,不是阈值标定差,调 threshold 对不齐。
//   'forward' 口径(depthEdgeMask 默认):只看右/下邻域且只认邻域更深
//     (有向差),墨只落在近侧像素的右/下两边,探针墨量 47;
//   'abs' 口径(outlineThenPosterize 默认):|差| 对调用方给的邻域全判,
//     给右/下邻域墨量 95(≈2×,背景侧也落墨),给四邻域 188(≈4×,
//     四边×两侧;八邻域 192,多出四角)。低对比轮廓 abs 远侧阈值按背景
//     深度算更严(50→58m 近侧墨、远侧不墨),倍数随对比度变,非恒定 4。
// 统一走法(默认不变,opt-in 对齐):depthEdgeMask 传 mode:'abs' 与
// outline 四邻域逐像素等价;outline 传 edgeMode:'forward' 并只给右/下
// 邻域与 depthEdgeMask 默认逐像素等价(末行/末列 mask 永不落墨,outline
// 调用方在末行/末列须不给邻域或全给自身深度,才与 mask 同)。选口径是线宽/位置的风格
// 决定:forward=1px 近侧细线,abs 四邻域≈2px 全周粗线。
const edgeHit=(d,nd,thr,mode)=>mode==='abs'?Math.abs(nd-d)>thr:nd-d>thr;
// 阈值钳 ≥0(第4轮J组):depth 须 ≥0 线性视距,负深度是错域(多半 NDC 直喂);
// 旧式 threshold*(1+d*depthScale) 在 d<-1/depthScale 时为负,平坦区差 0>负阈值
// 全墨。钳后平坦负深度不墨、d≥-1/depthScale 逐位不变(NDC 直喂陷阱口径不破),
// 但负深度结果仍无意义,先按域换算。threshold=0 时显式 0,免 0*Inf(天空)=NaN
// 把天际线阶跃也吞掉;d=NaN 时 thr=NaN,比较恒假=静默无边(既有口径)。
const edgeThr=(threshold,d,depthScale)=>
  threshold>0?threshold*Math.max(0,1+d*depthScale):0;
export function depthEdgeMask(depth,w,h,opts={}){
  noUnknownCfg(opts,['threshold','depthScale','mode'],'depthEdgeMask');
  const {threshold=.15,depthScale=1,mode='forward'}=opts;
  // w/h 须整数(2.5 曾产出长度截断的掩码);depth 值本身不验:Inf=天空远平面是合法输入,
  // 与有限邻域的差为 Inf 检出天际线;NaN 深度像素静默无边(调用方清 NaN);
  // 负深度属错域不抛错(保 NDC 直喂陷阱口径),阈值钳 ≥0 防平坦全墨,见 edgeThr。
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||!depth||depth.length<w*h
    ||!fin(threshold)||threshold<0||!fin(depthScale)||depthScale<0
    ||(mode!=='forward'&&mode!=='abs'))
    throw new Error("depthEdgeMask needs depth[w*h],w/h 整数,threshold/depthScale>=0 有限,mode∈{'forward','abs'}");
  const m=new Float32Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,d=depth[i],thr=edgeThr(threshold,d,depthScale);
    // forward 只查右/下且末行/末列永不落墨(与旧版逐位一致,不借统一之名改默认);
    // abs 查四邻域,缺邻域(图边界)视为无边,与 outline 边界钳制给法等价。
    if(mode==='forward'
      ?(x+1<w&&y+1<h&&(edgeHit(d,depth[i+1],thr,mode)||edgeHit(d,depth[i+w],thr,mode)))
      :((x+1<w&&edgeHit(d,depth[i+1],thr,mode))
        ||(y+1<h&&edgeHit(d,depth[i+w],thr,mode))
        ||(x>0&&edgeHit(d,depth[i-1],thr,mode))
        ||(y>0&&edgeHit(d,depth[i-w],thr,mode))))m[i]=1; }
  return m; }

// ---------- 厚涂笔触(§7;brushRGB 通道语义:R=明度扰动,G/B=冷暖偏移) ----------
// 全场材质共享同一张笔触图是风格一致性的来源;中性笔刷 (.5,.5,.5) 恒等。
// power 放大幅度(起始带);输出可能为负(色域外),裁剪是调用方的显式决定。
export function paintShade(rgb,brushRGB,opts={}){
  noUnknownCfg(opts,['power'],'paintShade');
  const {power=1}=opts;
  if(!isRGB(rgb)||!isRGB(brushRGB)||!fin(power))throw new Error('paintShade 入参非法');
  const v=1+power*(brushRGB[0]-.5);
  const w=power*(brushRGB[1]-brushRGB[2]);
  return [rgb[0]*v+w*.5,rgb[1]*v,rgb[2]*v-w*.5]; }

// ---------- 菲涅尔边光(§7) ----------
export function rimLight(normal,viewDir,color,opts={}){
  noUnknownCfg(opts,['power','strength'],'rimLight');
  const {power=2.5,strength=1}=opts;
  if(!isRGB(normal)||!isRGB(viewDir)||!isRGB(color)||!fin(power)||power<0||!fin(strength))
    throw new Error('rimLight 入参非法(power>=0;负 power 正对时曾返 Inf)');
  const nl=Math.hypot(...normal),vl=Math.hypot(...viewDir);
  if(!(nl>0)||!(vl>0))throw new Error('rimLight needs non-zero vectors');
  // 先归一再点乘:未归一 dot 与 nl*vl 在大分量下双双溢出 Inf/Inf=NaN;
  // 法线∥视线时 |dot| 舍入可略超 1,f 为负小量,pow(负,分数 power)=NaN
  // (第3轮模糊探针 32% 命中)——clamp01 把 f 钉回 [0,1]。
  const dot=normal.reduce((s,c,i)=>s+(c/nl)*(viewDir[i]/vl),0);
  const f=clamp01(1-Math.abs(dot));
  return color.map(c=>c*strength*Math.pow(f,power)); }

// ---------- 链序封装(§7;先描边后量化——墨线在量化前落定,不被抖动/色阶吃掉,保线锐利) ----------
// edgeThreshold 相对量级同 depthEdgeMask.threshold:起始带 .08–.3、默认 .15
// (带公式与深度三域见上;depth/neighboursDepth 须线性深度)。
// cfg 是描边键(edgeThreshold/depthScale/ink/edgeMode)与量化键的联合集,
// 共享一个 cfg 对象是既有用法;转发 posterizeOklab 前剥掉描边键。
// edgeMode 默认 'abs'(旧行为:|差| 对所给邻域全判);'forward' 为有向差,
// 只给右/下邻域时与 depthEdgeMask 默认口径逐像素等价(双口径对账见上)。
export function outlineThenPosterize(rgb,depth,neighboursDepth,cfg={}){
  noUnknownCfg(cfg,[...OUTLINE_KEYS,...POSTERIZE_KEYS],'outlineThenPosterize');
  // depth 允许 Inf(天空,thr=Inf 不描边);NaN/负 threshold 曾让平坦区全墨
  if(typeof depth!=='number'||Number.isNaN(depth)||!Array.isArray(neighboursDepth)
    ||neighboursDepth.some(d=>typeof d!=='number'||Number.isNaN(d))
    ||(cfg.edgeThreshold!==undefined&&(!fin(cfg.edgeThreshold)||cfg.edgeThreshold<0))
    ||(cfg.depthScale!==undefined&&(!fin(cfg.depthScale)||cfg.depthScale<0))
    ||(cfg.ink!==undefined&&!isRGB(cfg.ink))
    ||(cfg.edgeMode!==undefined&&cfg.edgeMode!=='abs'&&cfg.edgeMode!=='forward'))
    throw new Error('outlineThenPosterize 入参非法');
  const thr=edgeThr(cfg.edgeThreshold??.15,depth,cfg.depthScale??1);
  for(const nd of neighboursDepth)
    if(edgeHit(depth,nd,thr,cfg.edgeMode??'abs'))return [...(cfg.ink??[.03,.03,.035])];
  const {edgeThreshold,depthScale,ink,edgeMode,...posterCfg}=cfg;
  return posterizeOklab(rgb,posterCfg); }
