// materials/material-router @approx 物品-材质匹配系统:44类材质全库(自然10+建筑12+有机10+扩展12)
// 每类:PBR参数+程序化height/tint贴图+physical扩展+keywords路由。THREE注入,纯函数核可node单测。
// tint约定:nature/built=绝对色sRGB[0,1](map时color设白);organic=线性乘子;
//   extended 逐类声明 tintMode(条目优先于组默认)。physical 中 three 无同名字段的
//   Filament 档参数(reflectance/diffuseTransmission/sub-surface 等)不进构造参数
//   (免 setValues 警告),存 userData.physicalExtras 并挂材质同名属性供宿主消费;
//   masks 场函数生成对应 *Map;translucency>0 注入 onBeforeCompile 背光透射项。
//   (albedo线性=color线性×tint)。合成一律在线性空间,写canvas前只编码一次sRGB
//   (见baseColorPixelSrgb;THREE.Color分量是线性,直写sRGB canvas=双转换读红)。
// 用法:matchMaterial('冰山')→'ice';makeMaterial(THREE,'ice',{seed,surfaceMeters:[w,h],color?})→MeshPhysicalMaterial
//      color=线性染色乘子(非目标色,按目标色传会压暗);要目标色用 targetColor(sRGB 目标
//      albedo 均值,反推乘子);配角压饱和用 desaturate 0..1;事前查 saturationAudit
//      repeat 禁止凭感觉猜:给 surfaceMeters 按 TILE_METERS 反推(假换根因=repeat 与真实尺度脱钩);
//      applyToScene(THREE,scene,'auto',{autoTile:true})按 mesh 名路由+bbox 尺寸自动 tile(保留emissive/transparent)
import {NATURE} from './nature.js';
import {BUILT} from './built.js';
import {ORGANIC} from './organic.js';
import {EXTENDED,SSS_PRESETS,layeredWeathering,weatherMaskFields} from './extended.js';
import {pbrSet,heightField,roughRGBA,pnoise,cavity,normalRGBA} from '../systems/pbr-texture.js';
export {EXTENDED,SSS_PRESETS,SSS_APPROXIMATION,layeredWeathering,
  weatherMaskFields,translucencyTerm} from './extended.js';

export const CATALOG={};
for(const [group,lib,mode] of [['nature',NATURE,'absolute'],['built',BUILT,'absolute'],
    ['organic',ORGANIC,'multiply'],['extended',EXTENDED,'multiply']])
  for(const [name,e] of Object.entries(lib))
    CATALOG[name]={...e,group,tintMode:e.tintMode||mode};
export const CATEGORIES=Object.keys(CATALOG);

// tile 米制标定:一格贴图(1周期)覆盖的真实米数 [宽,高],来源=各 height 场内模数
// (砖 4x8 块/周期≈1m、织物 40 根/周期、羽轴单根等)与 catalog 备注互校;起始预算,held-out 后回写。
export const TILE_METERS={
  sky:[120,60],grass:[2,2],ice:[6,6],snow:[4,4],water:[8,8],leaf:[0.5,0.5],
  sand:[3,3],mud:[2.5,2.5],stone:[3,3],wood:[1.2,2.4],
  wall:[2,2],brick:[1.2,1.2],tile:[1.5,1.5],concrete:[2.5,2.5],asphalt:[4,4],
  marble:[2,2],metal:[0.6,0.6],rust:[1,1],glass:[1,1],plastic:[0.4,0.4],
  rubber:[0.5,0.5],ceramic:[0.6,0.6],
  fabric:[0.3,0.3],skin:[0.25,0.25],hair:[0.2,0.3],fur:[0.3,0.3],leather:[0.5,0.5],
  paper:[0.3,0.4],feather:[0.15,0.3],bone:[0.3,0.3],shell:[0.2,0.2],wax:[0.3,0.3],
  gem:[0.05,0.05],carbonFiber:[0.12,0.12],carPaint:[0.5,0.5],eye:[0.03,0.03],
  teeth:[0.04,0.04],nail:[0.02,0.02],fruitSkin:[0.12,0.12],oilFilm:[0.4,0.4],
  soapBubble:[0.15,0.15],silk:[0.3,0.3],velvet:[0.3,0.3],denim:[0.25,0.25]};
for(const [name,tm] of Object.entries(TILE_METERS)) if(CATALOG[name]) CATALOG[name].tileMeters=tm;

// 表面米数→repeat:四舍五入到整数周期保平铺;下限1(小件整图),上限512防摩尔纹爆表
// variant 可自带 tileMeters(如 fabric tent 面板 0.9m/幅),优先于类级标定
export function repeatFor(name,surfaceMeters,opts={}){
  const tm=opts.tileMeters||CATALOG[name]?.variants?.[opts.variant]?.tileMeters||CATALOG[name]?.tileMeters;
  if(!tm) throw new Error('unknown material category: '+name);
  if(!Array.isArray(surfaceMeters)||surfaceMeters.some(v=>!(v>0)))
    throw new Error('surfaceMeters must be [widthM,heightM] positive');
  const max=opts.maxRepeat??512;
  return surfaceMeters.map((m,i)=>Math.min(max,Math.max(1,Math.round(m/tm[i]))));
}

// 可见性审计:height/tint 对比度采样。光滑设计类(玻璃/金属等)豁免,其余须肉眼可辨
// (hStd>=0.04 或 tintStd>=0.02),否则=换了看不出来=假换。纯函数,node 可测。
const SMOOTH_BY_DESIGN=new Set(['sky','glass','metal','plastic','ceramic','marble','wax','skin','water',
  'eye','teeth','nail','oilFilm','soapBubble','carPaint','silk']); // 扩展类光滑设计:生物抛光面/薄膜,对比度低是本意
export function visibilityAudit(name,seed=0,n=48){
  const names=name?[name]:CATEGORIES,rows=[];
  for(const nm of names){
    const e=CATALOG[nm];if(!e)throw new Error('unknown material category: '+nm);
    const hs=[],ts=[];
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      hs.push(e.height(x/n,y/n,seed));const t=e.tint(x/n,y/n,seed);ts.push((t[0]+t[1]+t[2])/3);}
    const sd=a=>{const mu=a.reduce((s,v)=>s+v,0)/a.length;
      return Math.sqrt(a.reduce((s,v)=>s+(v-mu)*(v-mu),0)/a.length);};
    const hStd=sd(hs),tintStd=sd(ts),smooth=SMOOTH_BY_DESIGN.has(nm);
    rows.push({name:nm,hStd:+hStd.toFixed(4),tintStd:+tintStd.toFixed(4),
      tileMeters:e.tileMeters,smoothByDesign:smooth,
      ok:smooth||hStd>=0.04||tintStd>=0.02});
  }
  return name?rows[0]:rows;
}

// @approx 见 spec/material-extensions.md §11。类级起点,保持原有金属度和透射语义。
// 每行依次为湿润降糙比例、线性吸暗、湿膜覆盖率、磨损粗糙度增量。
const RESPONSE_PROFILES={
  porous:[.55,.42,.25,-.13],fiber:[.28,.35,.06,.12],
  conductor:[.24,.03,.35,.28],sealed:[.32,.08,.5,.2],inert:[0,0,0,0]
};
function responseProfile(name,e){
  if(['sky','water','oilFilm','soapBubble'].includes(name))return 'inert';
  if(name==='metal'||name==='rust')return 'conductor';
  if(['fabric','fur','hair','velvet','silk','denim','paper','feather'].includes(name))return 'fiber';
  if(!e.physical?.clearcoat&&['wood','sand','stone','mud','wall','brick','asphalt','tile',
      'snow','concrete','grass'].includes(name))return 'porous';
  return 'sealed';
}
export function materialResponse(name,opts={}){
  if(!CATEGORIES.includes(name))throw new Error('unknown material category: '+name);
  const {wetness=0,wear=0,variant,noMaps=false}=opts;
  for(const [key,v] of Object.entries({wetness,wear}))
    if(!Number.isFinite(v)||v<0||v>1)throw new RangeError(key+' must be in [0,1]');
  const e=resolveEntry(name,variant),profile=responseProfile(name,e);
  const [smooth,darken,film,abrasion]=RESPONSE_PROFILES[profile];
  const base=clamp01(((noMaps?undefined:e.roughBase)??e.roughness??.8)*(opts.roughnessScale??1));
  const wearDelta=clamp01(base+wear*abrasion)-base;
  const wetDelta=-(base+wearDelta)*wetness*smooth;
  const coat=(e.physical?.clearcoat??0)*(1-wear*film);
  return {name,profile,wetness,wear,wetDelta,wearDelta,
    roughness:clamp01(base+wearDelta+wetDelta),
    albedoScale:1-darken*wetness,
    normalScale:(opts.normalScale??e.normalScale??1)*(1-smooth*wetness*.6),
    clearcoat:coat+(1-coat)*film*wetness,
    fallbacks:noMaps?['scalar-only']:[]};
}
const responseFor=(name,opts)=>opts.wetness===undefined&&opts.wear===undefined
  ?null:materialResponse(name,opts);

// 粗糙度剂量审计(2026-12-22):roughnessMap 实际分布 vs 名义 roughBase。
// roughRGBA 的 cavity 项单向(cavity>=0):cavity-rough 均值系统性高于
// roughBase、cavity-smooth 低于,且图值钳 [0.05,1]——名义值不是均值,
// 调剂量前先查本审计。实测 44 类均值偏移最大 hair +0.084,其余 <=0.06;
// glass 86% 像素钳在地板 0.05(amp 基本浪费,镜面档本意,保留);
// brick/fabric/asphalt/grass 26-32% 钳顶 1(哑光类,粗糙变化被截断)。
// flags:meanShift>0.08 / clipLo>25% / clipHi>25%(起始带 tuned)。
// 纯函数复刻 pbrSet 的高度归一+roughRGBA,不建 canvas,node 可测。
export function roughnessAudit(name=null,opts={}){
  const {seed=0,size=128}=opts;
  const names=name?[name]:CATEGORIES,rows=[];
  for(const nm of names){
    const e=resolveEntry(nm,opts.variant);
    const response=responseFor(nm,{...opts,noMaps:false});
    const base=response?.roughness??((e.roughBase??e.roughness??0.8)*(opts.roughnessScale??1)),amp=e.roughAmp??0.2;
    const h=heightField(size,(u,v,s)=>e.height(u,v,s),seed);
    let mn=9,mx=-9;for(const v of h){mn=Math.min(mn,v);mx=Math.max(mx,v);}
    if(mx>mn)for(let i=0;i<h.length;i++)h[i]=(h[i]-mn)/(mx-mn);
    const rgba=roughRGBA(h,size,{base,amp,mode:e.roughMode,response,seed});
    let s=0,s2=0,lo=1,hi=0,clipLo=0,clipHi=0;const total=size*size;
    for(let i=0;i<total;i++){const v=rgba[i*4]/255;
      s+=v;s2+=v*v;lo=Math.min(lo,v);hi=Math.max(hi,v);
      if(v<=0.051)clipLo++;if(v>=0.999)clipHi++;}
    const mean=s/total;
    const row={name:nm,roughBase:base,roughAmp:amp,roughMode:e.roughMode??'cavity-rough',
      mean:+mean.toFixed(4),meanShift:+(mean-base).toFixed(4),
      sd:+Math.sqrt(Math.max(0,s2/total-mean*mean)).toFixed(4),
      range:[+lo.toFixed(3),+hi.toFixed(3)],
      clipLo:+(clipLo/total).toFixed(4),clipHi:+(clipHi/total).toFixed(4),flags:[]};
    if(Math.abs(row.meanShift)>0.08)row.flags.push('meanShift');
    if(row.clipLo>0.25)row.flags.push('clipLo');
    if(row.clipHi>0.25)row.flags.push('clipHi');
    rows.push(row);
  }
  return name?rows[0]:rows;
}

// hero 色距预检(2026-12-17 umbrella-gate 教训): hero 唯一性不只防同色
// 配角手写色, 材质库 absolute tint 本身就是饱和色(water 蓝/leaf 绿/
// wood 橙), 与 hero 色距 < form 门容差(90)即并入 hero bbox。declare
// 前对计划使用的材质类跑本函数: tint 采样像素落入容差占比 >2% 判冲突,
// 处置=换 hero 色 / 该类染色压饱和 / 缩小容差并预声明。multiply 类
// tint 是乘子非颜色, 跳过并标注(其 albedo 由 opts.color 定, 另行核对)。
export function heroColorClearance(heroHex,{tol=90,categories=null,seed=0,n=48}={}){
  const hex=String(heroHex).replace(/^#/,'');
  const hero=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));
  const names=categories||CATEGORIES,rows=[];
  for(const nm of names){const e=CATALOG[nm];
    if(!e)throw new Error('unknown material category: '+nm);
    if(e.tintMode!=='absolute'){rows.push({name:nm,skipped:'multiply tint, check opts.color'});continue;}
    let hit=0,minD=1e9;
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const t=e.tint(x/n,y/n,seed);
      const d=Math.hypot(t[0]*255-hero[0],t[1]*255-hero[1],t[2]*255-hero[2]);
      if(d<minD)minD=d;if(d<=tol)hit++;}
    const frac=hit/(n*n);
    rows.push({name:nm,fracWithinTol:+frac.toFixed(4),minDist:Math.round(minD),
      conflict:frac>0.02});}
  return{hero:hex,tol,rows,conflicts:rows.filter(r=>r.conflict).map(r=>r.name)};
}

// 路由:文本→类别名。长关键词优先(冰山>冰),英文词边界,无命中null(不猜)
export function matchMaterial(text){
  if(!text) return null;
  const t=String(text).toLowerCase();let best=null,bestLen=0;
  for(const [name,e] of Object.entries(CATALOG)){
    if(t===name) return name;
    for(const kw of e.keywords||[]){
      const k=kw.toLowerCase();
      const hit=/^[a-z ]+$/.test(k)?new RegExp(`(^|[^a-z])${k.replace(/ /g,'\\s+')}([^a-z]|$)`).test(t):t.includes(k);
      if(hit&&k.length>bestLen){best=name;bestLen=k.length;}
    }
  }
  return best;
}
export function matchAll(text){ // 返回全部命中类别(多物品句)
  const t=String(text||'').toLowerCase(),out=[];
  for(const [name,e] of Object.entries(CATALOG))
    if((e.keywords||[]).some(kw=>{const k=kw.toLowerCase();
      return /^[a-z ]+$/.test(k)?new RegExp(`(^|[^a-z])${k.replace(/ /g,'\\s+')}([^a-z]|$)`).test(t):t.includes(k);}))
      out.push(name);
  return out;
}

// 受光饱和保护(帐篷 hiSat 洗成鲑鱼粉的生成件对策):高饱和染色时,白色 sheen
// 掠射光与 env 漫反射把本色冲淡。把 sheenColor 拉向本色(只混 30% 白)、
// sheen 上限随饱和度收紧、envMapIntensity 封顶。低饱和色返回 null 不动参数。
export function saturationGuardParams(colorHex,physical={}){
  const c=typeof colorHex==='number'?colorHex:parseInt(String(colorHex).replace(/^#/,''),16);
  const rgb=[(c>>16)&255,(c>>8)&255,c&255].map(v=>v/255);
  const mx=Math.max(...rgb),mn=Math.min(...rgb);
  const sat=mx>0?(mx-mn)/mx:0;
  if(sat<0.25)return null;
  const sheenRgb=rgb.map(v=>Math.round((v+(1-v)*0.3)*255));
  return{saturation:+sat.toFixed(3),
    sheen:Math.min(physical.sheen??0.55,+(0.62-0.3*sat).toFixed(3)),
    sheenColor:(sheenRgb[0]<<16)|(sheenRgb[1]<<8)|sheenRgb[2],
    envMapIntensityCap:0.5};
}

// sRGB编解码(纯函数,node可测):canvas像素是sRGB编码值,合成须在线性空间。
export const srgbToLinear=c=>c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4);
export const linearToSrgb=c=>c<=0.0031308?c*12.92:1.055*Math.pow(c,1/2.4)-0.055;
// 单像素albedo→canvas sRGB值[0,1]。baseLinear=基准色线性分量(THREE.Color
// 在ColorManagement开启时即线性,禁止直写canvas:采样按sRGB再解码一次,
// 高饱和橙f06414的绿通道0.39→线性0.13直写后读成32/255,橙读成红)。
// multiply:albedo线性=baseLinear×tint(线性乘子);absolute无染色:tint本身
// 已是sRGB绝对色,原样写(不再编码);absolute染色:先解码tint再乘染色
// 线性分量×1.6(补偿均值,opts.color是乘子非目标色)。线性合成的路
// 写前只做一次linear→sRGB编码,采样解码后恰回合成的线性albedo(往返误差
// 仅8bit量化,单测锁高饱和色)。
export function baseColorPixelSrgb(tintMode,tint,baseLinear,hasOverride){
  if(tintMode!=='multiply'&&!hasOverride)return tint.slice();
  return tint.map((t,i)=>{
    const lin=tintMode==='multiply'?baseLinear[i]*t
      :srgbToLinear(t)*baseLinear[i]*1.6;
    return linearToSrgb(Math.min(1,Math.max(0,lin)));
  });
}

// ---- targetColor / desaturate / saturationAudit(2026-12-17 建筑色空间同修)----
// 病灶:absolute 类 opts.color 是线性染色乘子(×1.6 补偿)非目标色,按 sRGB
// 目标传色 albedo 压暗约 1/4(umbrella-gate 首拍近黑);配角染色与 absolute
// tint 本身高饱和时 hiSat/暖色预算失守(lake-tent/umbrella-gate)。新口径:
//   targetColor=sRGB 目标 albedo 均值,逐通道反推线性乘子,使 canvas sRGB
//     像素算术均值=目标(与 first-draft-protocol §12 hero 染色后 canvas
//     均值同口径);往返误差由 predictedMeanSrgb/roundtripError255 明报,
//     色域外目标(乘子钳制/像素裁剪)不假装达成,clamped/clipShare 标注
//   desaturate 0..1:线性空间向 Rec709 亮度混合,配角压饱和(在目标反推
//     之后施加,均值随之向灰移,是压饱和的本意,非往返误差)
//   旧 opts.color 语义逐像素不变(乘子),与 targetColor 同传抛错
const clamp01=v=>Math.min(1,Math.max(0,v));
function checkDesaturate(d){
  if(!(d>=0&&d<=1))throw new RangeError('desaturate must be in [0,1]: '+d);
  return d;
}
// sRGB 色解析:0xRRGGBB / '#rrggbb' / 'rrggbb' / [r,g,b](0..1) → [r,g,b] 0..1
export function parseSrgbColor(input){
  if(Array.isArray(input)){
    if(input.length!==3||input.some(v=>!(v>=0&&v<=1)))
      throw new Error('sRGB array color must be [r,g,b] in [0,1]');
    return input.slice();
  }
  const c=typeof input==='number'?input
    :/^[0-9a-fA-F]{6}$/.test(String(input).replace(/^#/,''))?
      parseInt(String(input).replace(/^#/,''),16):NaN;
  if(!Number.isFinite(c)||c<0||c>0xffffff)
    throw new Error('invalid sRGB color: '+input);
  return[(c>>16)&255,(c>>8)&255,c&255].map(v=>v/255);
}
const srgbToHex=rgb=>rgb.reduce((h,v)=>(h<<8)|Math.round(clamp01(v)*255),0);
// 线性空间向亮度混合压饱和:amount=0 恒等,=1 纯灰(R=G=B=亮度,HSL S=0),
// 亮度本身不变。配角与 hero 同色族时先压饱和再谈色距。
export function desaturateLinear(rgbLinear,amount=0){
  checkDesaturate(amount);
  if(amount===0)return rgbLinear.slice();
  const y=0.2126*rgbLinear[0]+0.7152*rgbLinear[1]+0.0722*rgbLinear[2];
  return rgbLinear.map(v=>v+(y-v)*amount);
}
function resolveEntry(name,variant){
  const e0=CATALOG[name];
  if(!e0)throw new Error('unknown material category: '+name);
  return variant&&e0.variants?.[variant]?{...e0,...e0.variants[variant]}:e0;
}
// tint 的线性场:absolute 先解码 sRGB 绝对色,multiply 本身即线性乘子
const tintFieldLinear=(tintMode,t)=>
  tintMode==='absolute'?t.map(srgbToLinear):t.slice();
// tint 线性场均值(乘子反推的分母侧信息,亦可单独查类目本色均值)
export function tintMeanLinear(name,{seed=0,variant,n=128}={}){
  const e=resolveEntry(name,variant),mean=[0,0,0];
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const f=tintFieldLinear(e.tintMode,e.tint(x/n,y/n,seed));
    for(let i=0;i<3;i++)mean[i]+=f[i]/(n*n);
  }
  return mean;
}
// 单像素 albedo→canvas sRGB,baseColorPixelSrgb 的超集:multiplier 给定时
// albedo 线性=tint 线性场×multiplier(targetColor 反推路,无 ×1.6 补偿);
// 否则与旧函数同义(color 染色/默认色);desaturate 最后在线性空间施加。
// desaturate=0 且无 multiplier 时与 baseColorPixelSrgb 逐像素相等(单测锁)。
export function albedoPixelSrgb(tintMode,tint,
    {baseLinear=null,hasOverride=false,multiplier=null,desaturate=0}={}){
  checkDesaturate(desaturate);
  let lin;
  if(multiplier){
    const f=tintFieldLinear(tintMode,tint);
    lin=f.map((v,i)=>v*multiplier[i]);
  }else if(tintMode!=='multiply'&&!hasOverride){
    if(desaturate===0)return tint.slice();
    lin=tint.map(srgbToLinear);
  }else{
    if(!baseLinear)throw new Error('albedoPixelSrgb: baseLinear required');
    lin=tint.map((t,i)=>tintMode==='multiply'?baseLinear[i]*t
      :srgbToLinear(t)*baseLinear[i]*1.6);
  }
  return desaturateLinear(lin.map(clamp01),desaturate)
    .map(v=>linearToSrgb(clamp01(v)));
}
// targetColor 反推:逐通道二分求线性乘子,使采样像素 sRGB 算术均值=目标。
// 均值对乘子单调不减(含裁剪),二分必收敛;乘子上限 maxMultiplier 防
// tint 某通道均值近 0 时爆炸(leaf 强染蓝类色域外目标),触顶标 clamped,
// 此时 predictedMeanSrgb 与目标的差即真实往返误差,不掩盖。采样网格
// 默认 n=128:砖缝类高频 tint 在 n=64 网格均值偏真实贴图均值达 4/255,
// n=128 与 256 贴图均值差 <=0.2/255(实测 brick/tile/leaf);结果按
// (类目,variant,seed,目标,desaturate,n) 缓存,applyToScene 批量同材质
// 只解一次。返回对象视为只读。
const targetPlanCache=new Map();
export function targetColorMultiplier(name,targetColor,
    {seed=0,variant,n=128,desaturate=0,maxMultiplier=16}={}){
  checkDesaturate(desaturate);
  const e=resolveEntry(name,variant),target=parseSrgbColor(targetColor);
  const cacheKey=[name,variant??'',seed,target.join(','),desaturate,n,
    maxMultiplier].join('|');
  if(targetPlanCache.has(cacheKey))return targetPlanCache.get(cacheKey);
  const raw=[],field=[];
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const t=e.tint(x/n,y/n,seed);
    raw.push(t);field.push(tintFieldLinear(e.tintMode,t));
  }
  const tintMean=[0,1,2].map(i=>
    field.reduce((s,p)=>s+p[i],0)/field.length);
  const multiplier=[0,0,0],clamped=[false,false,false];
  for(let i=0;i<3;i++){
    if(target[i]<=0){multiplier[i]=0;continue;}
    const chan=field.map(p=>p[i]);
    const meanAt=m=>{
      let s=0;
      for(const v of chan)s+=linearToSrgb(clamp01(v*m));
      return s/chan.length;
    };
    if(meanAt(maxMultiplier)<target[i]-1e-4){
      multiplier[i]=maxMultiplier;clamped[i]=true;continue;
    }
    let lo=0,hi=maxMultiplier;
    for(let k=0;k<28;k++){
      const mid=(lo+hi)/2;
      if(meanAt(mid)<target[i])lo=mid;else hi=mid;
    }
    multiplier[i]=(lo+hi)/2;
  }
  let clip=0;
  const meanSrgb=[0,0,0],meanLinear=[0,0,0];
  for(let p=0;p<raw.length;p++){
    if(field[p].some((v,i)=>v*multiplier[i]>1))clip++;
    const px=albedoPixelSrgb(e.tintMode,raw[p],{multiplier,desaturate});
    for(let i=0;i<3;i++){
      meanSrgb[i]+=px[i]/raw.length;
      meanLinear[i]+=srgbToLinear(px[i])/raw.length;
    }
  }
  const predictedMeanSrgb=meanSrgb.map(v=>+(v*255).toFixed(1));
  const plan={name,tintMode:e.tintMode,targetSrgb:target,
    multiplier:multiplier.map(v=>+v.toFixed(4)),clamped,
    tintMeanLinear:tintMean.map(v=>+v.toFixed(4)),
    clipShare:+(clip/raw.length).toFixed(4),desaturate,
    predictedMeanSrgb,
    predictedMeanLinearSrgb:meanLinear.map(v=>
      +(linearToSrgb(clamp01(v))*255).toFixed(1)),
    roundtripError255:+Math.max(...predictedMeanSrgb.map((v,i)=>
      Math.abs(v-target[i]*255))).toFixed(2)};
  if(targetPlanCache.size>256)targetPlanCache.clear();
  targetPlanCache.set(cacheKey,plan);
  return plan;
}
// HSL 饱和度,与 tools/first-draft-gate 的 hiSat(S>0.85)同口径同公式,
// 审计数与帧门数可直接对照,勿换 HSV 口径混比
const hslSaturation=([r,g,b])=>{
  const mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,d=mx-mn;
  return d===0?0:(l>0.5?d/(2-mx-mn):d/(mx+mn));
};
// 饱和审计:计划使用的材质类在给定染色/目标色/压饱和下的 albedo 饱和账。
// categories=null 全 44 类,字符串单类返回单行,数组返回行数组。
// 无 color/targetColor 时按类目默认 albedo(absolute=tint 本色,
// multiply=类目 color×tint);color 走旧乘子染色,targetColor 走反推路。
// 每行报 hiSat(S>0.85)占比与 meanS,及 sRGB 算术均值/线性均值编码值
// (两者差=Jensen 间隙,hero declare 用前者,能量账用后者)。
export function saturationAudit(categories=null,
    {desaturate=0,color,targetColor,seed=0,n=48,variant}={}){
  checkDesaturate(desaturate);
  if(color!==undefined&&targetColor!==undefined)
    throw new Error('color and targetColor are mutually exclusive');
  const names=categories==null?CATEGORIES
    :Array.isArray(categories)?categories:[categories];
  const rows=names.map(name=>{
    const e=resolveEntry(name,variant);
    const plan=targetColor!==undefined
      ?{multiplier:targetColorMultiplier(name,targetColor,
          {seed,variant,n}).multiplier}
      :(color!==undefined||e.tintMode==='multiply')
        ?{baseLinear:parseSrgbColor(color??e.color).map(srgbToLinear),
          hasOverride:color!==undefined}
        :{};
    let hi=0,sumS=0;
    const meanSrgb=[0,0,0],meanLinear=[0,0,0];
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const px=albedoPixelSrgb(e.tintMode,e.tint(x/n,y/n,seed),
        {...plan,desaturate});
      const s=hslSaturation(px);
      sumS+=s;if(s>0.85)hi++;
      for(let i=0;i<3;i++){
        meanSrgb[i]+=px[i]/(n*n);
        meanLinear[i]+=srgbToLinear(px[i])/(n*n);
      }
    }
    return{name,tintMode:e.tintMode,desaturate,
      hiSat:+(hi/(n*n)).toFixed(4),meanS:+(sumS/(n*n)).toFixed(4),
      meanSrgb:meanSrgb.map(v=>+(v*255).toFixed(1)),
      meanLinearSrgb:meanLinear.map(v=>
        +(linearToSrgb(clamp01(v))*255).toFixed(1))};
  });
  return typeof categories==='string'?rows[0]:rows;
}

function baseColorTex(THREE,e,size,seed,repeat,plan={}){
  const{colorOverride,multiplier=null,desaturate=0}=plan;
  const c=document.createElement('canvas');c.width=c.height=size;
  const g=c.getContext('2d'),img=g.createImageData(size,size);
  let baseLinear=null;
  if(!multiplier){
    const base=new THREE.Color(colorOverride??e.color);
    // ColorManagement关时Color(hex)分量仍是sRGB,须先解码成线性再合成;
    // 开启(three r152+默认)时分量已是线性工作空间值。
    baseLinear=THREE.ColorManagement?.enabled===false
      ?[srgbToLinear(base.r),srgbToLinear(base.g),srgbToLinear(base.b)]
      :[base.r,base.g,base.b];
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const t=e.tint(x/size,y/size,seed),i=(y*size+x)*4;
    const rgb=albedoPixelSrgb(e.tintMode,t,{baseLinear,
      hasOverride:colorOverride!==undefined,multiplier,desaturate});
    img.data[i]=Math.min(1,Math.max(0,rgb[0]))*255;
    img.data[i+1]=Math.min(1,Math.max(0,rgb[1]))*255;
    img.data[i+2]=Math.min(1,Math.max(0,rgb[2]))*255;
    img.data[i+3]=255;
  }
  g.putImageData(img,0,0);
  const tex=new THREE.CanvasTexture(c);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
  if(repeat)tex.repeat.set(repeat[0],repeat[1]);
  return tex;
}

// physical 中 three MeshPhysicalMaterial 无同名字段的 Filament 档参数:
// 不进构造参数(setValues 会警告未知键),存 userData.physicalExtras 并挂
// 材质同名属性,宿主 SSS/wrap 着色或其它引擎适配层消费。
const NON_THREE_PHYSICAL=['reflectance','diffuseTransmission',
  'diffuseTransmissionColor','subsurfaceColor'];
// 掩码场→three *Map 属性(图乘标量语义;anisotropyMap 在 three 是方向图,
// 灰度图仅作强度近似,方向靠切线/anisotropyRotation)
const MASK_MAP_PROPS={metalness:'metalnessMap',clearcoat:'clearcoatMap',
  clearcoatRoughness:'clearcoatRoughnessMap',sheenRoughness:'sheenRoughnessMap',
  specularIntensity:'specularIntensityMap',transmission:'transmissionMap',
  thickness:'thicknessMap',iridescence:'iridescenceMap',anisotropy:'anisotropyMap'};
function maskTex(THREE,field,size,seed,repeat){
  const c=document.createElement('canvas');c.width=c.height=size;
  const g=c.getContext('2d'),img=g.createImageData(size,size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const v=Math.min(1,Math.max(0,field(x/size,y/size,seed)))*255;
    const i=(y*size+x)*4;
    img.data[i]=img.data[i+1]=img.data[i+2]=v;img.data[i+3]=255;
  }
  g.putImageData(img,0,0);
  const tex=new THREE.CanvasTexture(c);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.anisotropy=4;
  if(THREE.NoColorSpace!==undefined)tex.colorSpace=THREE.NoColorSpace; // 线性数据图,不做 sRGB 解码
  if(repeat)tex.repeat.set(repeat[0],repeat[1]);
  return tex;
}
const translucencyOf=e=>typeof e.translucency==='number'
  ?{amount:e.translucency}:e.translucency;
// 背光透射注入:与 extended.translucencyTerm 同式(相位×wrap×厚度衰减),
// 只用 physical 着色器必有的 normal/vViewPosition/outgoingLight 与
// directionalLights[0](NUM_DIR_LIGHTS 守卫)。锚点缺失不抛错,
// userData.translucencyInjected=false 明报(null=尚未编译)。
function injectTranslucency(THREE,mat,name,tl){
  mat.userData.translucencyInjected=null;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.uWfTranslucency={value:tl.amount};
    shader.uniforms.uWfTranslucencyThickness={value:tl.thickness??.03};
    shader.uniforms.uWfTranslucencyColor={value:new THREE.Color(tl.color??0xffffff)};
    const anchor=['#include <opaque_fragment>','#include <output_fragment>']
      .find(a=>shader.fragmentShader.includes(a));
    if(!anchor){mat.userData.translucencyInjected=false;return;}
    shader.fragmentShader=
      'uniform float uWfTranslucency;\nuniform float uWfTranslucencyThickness;\n'
      +'uniform vec3 uWfTranslucencyColor;\n'
      +shader.fragmentShader.replace(anchor,
        `#if NUM_DIR_LIGHTS > 0
  {
    vec3 wfL = directionalLights[0].direction;
    float wfNoL = dot(normalize(normal), wfL);
    float wfVoL = dot(normalize(vViewPosition), wfL);
    float wfPhase = pow(clamp((1.0 - wfVoL) * 0.5, 0.0, 1.0), 3.0);
    float wfWrap = clamp((uWfTranslucency - wfNoL) / (1.0 + uWfTranslucency), 0.0, 1.0);
    float wfAtt = exp(-uWfTranslucencyThickness * 30.0);
    outgoingLight += uWfTranslucencyColor
      * (uWfTranslucency * wfPhase * (0.3 + 0.7 * wfWrap) * wfAtt)
      * directionalLights[0].color;
  }
#endif
`+anchor);
    mat.userData.translucencyInjected=true;
  };
  mat.customProgramCacheKey=()=>'wf-translucency:'+name;
}

// 独立涂层路线。底漆色和露底色为 sRGB，混合在线性空间进行。
// 三张周期贴图共用 UV、凹陷和磨损场。物理图 R/G/B 分别存清漆、粗糙度、金属度。
export function makeLayeredMaterial(T,name,{size=128,seed=0,repeat=[1,1],
    color=CATALOG[name]?.color,substrate=0xb58e60,roughness=CATALOG[name]?.roughness??.65,
    metalness=CATALOG[name]?.metalness??0,substrateMetalness=1,coat=0,
    wear=0,dust=0,wet=0,oxidation=0,snow=0,upFacing=1,strength=1}={}){
  const e=CATALOG[name];
  if(!e?.height||e.physical?.transmission)throw new Error('layered surface requires opaque height preset');
  if(!T.MeshPhysicalMaterial||!T.DataTexture)throw new Error('layered surface requires physical maps');
  if(!Number.isInteger(size)||size<16||!Number.isFinite(seed)||!Number.isFinite(strength)||strength<0
    ||!Array.isArray(repeat)||repeat.length!==2||!repeat.every(v=>Number.isFinite(v)&&v>0))
    throw new RangeError('invalid surface sampling');
  const drivers={roughness,metalness,substrateMetalness,coat,wear,dust,wet,oxidation,snow,upFacing};
  for(const [key,x] of Object.entries(drivers))
    if(!Number.isFinite(x)||x<0||x>1)throw new RangeError('invalid surface '+key);
  const base=parseSrgbColor(color).map(srgbToLinear),metal=parseSrgbColor(substrate).map(srgbToLinear);
  const h=heightField(size,e.height,seed),pits=cavity(h,size),fields=weatherMaskFields(seed);
  const albedo=new Uint8Array(4*h.length),physical=new Uint8Array(albedo.length);
  for(let i=0;i<h.length;i++){
    const u=(i%size)/size,v=Math.floor(i/size)/size;
    const patch=pnoise(u,v,3,seed+73)-.5,grain=pnoise(u,v,Math.floor(size/4),seed+97)-.5;
    const valley=clamp01(pits[i]*5);
    const chip=clamp01((wear+patch*.75+grain*.32+(h[i]-.5)*.24-.77)*5)*Math.min(1,wear*4)*(1-valley);
    const tint=base.map((c,k)=>(c+(metal[k]-c)*chip)*(1+patch*.32+grain*.13));
    const layer=layeredWeathering({colorScale:tint,roughness:roughness+grain*.15-patch*.1+.09*chip,
      metalness:metalness+(substrateMetalness-metalness)*chip,clearcoat:coat*(1-chip)},{
      dust:dust*(.55*fields.dust(u,v)+.45*valley),wet:wet*fields.wet(u,v),
      snow:snow*fields.snow(u,v),upFacing,oxidation:oxidation*fields.oxidation(u,v)});
    const j=i*4;
    for(let k=0;k<3;k++)albedo[j+k]=Math.round(linearToSrgb(clamp01(layer.colorScale[k]))*255);
    physical[j]=Math.round(layer.clearcoat*255);
    physical[j+1]=Math.round(layer.roughness*255);
    physical[j+2]=Math.round(layer.metalness*255);
    albedo[j+3]=physical[j+3]=255;
    h[i]+=.06*grain*layer.normalScale-.055*chip;
  }
  function texture(bytes){
    const t=new T.DataTexture(bytes,size,size,T.RGBAFormat);
    t.flipY=true;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(...repeat);
    t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;
    t.anisotropy=4;t.needsUpdate=true;
    return t;
  }
  const mat=makeMaterial(T,name,{noMaps:true,color:0xffffff,metalness:1});
  mat.map=texture(albedo);mat.map.colorSpace=T.SRGBColorSpace;
  mat.normalMap=texture(new Uint8Array(normalRGBA(h,size,strength)));
  mat.roughness=1;mat.metalnessMap=mat.roughnessMap=texture(physical);
  mat.clearcoat=coat||wet?1:0;
  if(mat.clearcoat)mat.clearcoatMap=mat.roughnessMap;
  mat.userData.repeat=repeat.slice();
  mat.userData.surface={...drivers,color,substrate,size,seed,strength};
  return mat;
}

// 建材质:opts{seed,size,surfaceMeters:[w,h](按tileMeters反推repeat,优先于猜),repeat(显式覆盖),
//   color(线性染色乘子,非目标色),targetColor(sRGB目标albedo均值,反推乘子,与color互斥),
//   desaturate(0..1线性压饱和,配角用),variant,flatShading,transparent,opacity,emissive,emissiveIntensity,
//   envMapIntensity,roughnessScale,normalScale,noMaps,wetness/ wear (0..1),
//   masks({field:场函数} 覆盖/补充类目 masks,值 null 禁用该场;noMaps 时仅显式 opts.masks 生成),
//   metalness(标量覆盖;有 metalness 掩码且未给时标量抬到 1 让图承载),
//   translucencyInjection(false 关背光透射注入,默认类目 translucency>0 时开),
//   side('double'|'front',默认取类目 side 如 grass/leaf 双面),
//   saturationGuard(默认取类目开关如 fabric,高饱和色防 sheen 洗色)}
export function makeMaterial(THREE,name,opts={}){
  const e0=CATALOG[name];if(!e0)throw new Error('unknown material category: '+name);
  const e=opts.variant&&e0.variants?.[opts.variant]?{...e0,...e0.variants[opts.variant]}:e0;
  const seed=opts.seed??0,size=opts.size??256;
  if(opts.color!==undefined&&opts.targetColor!==undefined)
    throw new Error('opts.color and opts.targetColor are mutually exclusive');
  const desaturate=checkDesaturate(opts.desaturate??0);
  const targetPlan=opts.targetColor!==undefined
    ?targetColorMultiplier(name,opts.targetColor,
      {seed,variant:opts.variant,desaturate,n:Math.min(size,128)}):null;
  // 实际 albedo 名义色:targetColor 优先,其次旧 color,再次类目色;
  // desaturate 后色供饱和保护与 noMaps 平色路共用(压饱和后 sheen 账按新色)
  const nominalColor=opts.targetColor??opts.color??e.color;
  const effectiveColorHex=(opts.targetColor!==undefined||desaturate>0)
    ?srgbToHex(desaturateLinear(
      parseSrgbColor(nominalColor).map(srgbToLinear),desaturate)
      .map(linearToSrgb))
    :nominalColor;
  const repeat=opts.repeat??(opts.surfaceMeters?repeatFor(name,opts.surfaceMeters,opts):undefined);
  const response=responseFor(name,opts);
  const physical={...(e.physical||{})};
  const medium=opts.medium;
  const preset=medium?.sss&&Object.hasOwn(SSS_PRESETS,medium.sss)?SSS_PRESETS[medium.sss]:null;
  if(medium){
    if(medium.sss&&!preset)throw new Error('unknown SSS preset');
    const limits={ior:[1,2.42],thickness:[0,Infinity],transmission:[0,1],attenuationDistance:[Number.MIN_VALUE,Infinity]};
    for(const [key,[lo,hi]] of Object.entries(limits)){
      const value=medium[key]??preset?.[key];
      if(value===undefined)continue;
      if(!Number.isFinite(value)||value<lo||value>hi)throw new RangeError('invalid medium '+key);
      physical[key]=value;
    }
    if((medium.attenuationColor??preset?.attenuationColor)!==undefined)
      physical.attenuationColor=medium.attenuationColor??preset.attenuationColor;
    if(physical.transmission>0&&(opts.metalness??e.metalness)>0)
      throw new Error('transmission requires dielectric surface');
  }
  if(response&&(response.clearcoat||physical.clearcoat)){
    physical.clearcoat=response.clearcoat;
    physical.clearcoatRoughness??=.12;
  }
  // leaf 的 diffuseTransmission 在 router 侧补齐(nature.js 不改):Filament 档
  // 漫透射参数,three 无同名字段,经 physicalExtras 供宿主 wrap/SSS 着色消费
  if(name==='leaf'&&physical.diffuseTransmission===undefined){
    physical.diffuseTransmission=.5;
    physical.diffuseTransmissionColor=e.translucency?.color??0x7fb84a;
  }
  const physicalExtras={};
  for(const k of NON_THREE_PHYSICAL)
    if(k in physical){physicalExtras[k]=physical[k];delete physical[k];}
  // dispersion three r162+ 才有字段,r160 实渲警告实证(2026-12-22):
  // 旧版降级 physicalExtras,不警告、不静默丢
  if('dispersion' in physical&&!(+THREE.REVISION>=162)){
    physicalExtras.dispersion=physical.dispersion;delete physical.dispersion;}
  const params={
    color:0xffffff,metalness:e.metalness??0,roughness:1, // 图含roughBase,标量须1
    envMapIntensity:opts.envMapIntensity??e.envMapIntensity??1,
    ...physical, // specularColor/specularIntensity/transmission/iridescence 等 three 字段透传
  };
  const side=opts.side??e.side;
  if(side==='double')params.side=THREE.DoubleSide;
  else if(side==='front')params.side=THREE.FrontSide;
  let guard=null;
  if(opts.saturationGuard??e.saturationGuard){
    guard=saturationGuardParams(effectiveColorHex,physical);
    if(guard){params.sheen=guard.sheen;params.sheenColor=guard.sheenColor;
      if(opts.envMapIntensity===undefined)
        params.envMapIntensity=Math.min(params.envMapIntensity,guard.envMapIntensityCap);}
  }
  if(opts.flatShading)params.flatShading=true;
  if(opts.vertexColors)params.vertexColors=true;
  // physical 声明的 transparent/opacity 须尊重(油膜/肥皂泡);opts 显式给才覆盖
  if(opts.transparent!==undefined){params.transparent=opts.transparent;
    params.opacity=opts.opacity??params.opacity??1;}
  else if(opts.opacity!==undefined)params.opacity=opts.opacity;
  if(params.opacity!==undefined&&params.transparent===undefined)params.transparent=true;
  if(opts.emissive!==undefined){params.emissive=opts.emissive;params.emissiveIntensity=opts.emissiveIntensity??1;}
  const standard=!THREE.MeshPhysicalMaterial;
  if(standard){
    if(!THREE.MeshStandardMaterial)throw new Error('PBR material constructor required');
    for(const k of new Set([...Object.keys(physical),'sheen','sheenColor'])){
      if(k==='transparent'||k==='opacity'||!(k in params))continue;
      physicalExtras[k]=params[k];delete params[k];
    }
    response?.fallbacks.push('standard-only');
  }
  const Material=THREE.MeshPhysicalMaterial??THREE.MeshStandardMaterial;
  const mat=new Material(params);
  mat.name='matlib:'+name;
  if(!opts.noMaps&&e.height&&e.tint){
    mat.map=baseColorTex(THREE,e,size,seed,repeat,
      {colorOverride:opts.color,multiplier:targetPlan?.multiplier,desaturate});
    const set=pbrSet(THREE,{preset:e.height,size,seed,strength:2.5,
      response,roughBase:response?.roughness??((e.roughBase??e.roughness??0.8)*(opts.roughnessScale??1)),
      roughAmp:e.roughAmp??0.2,roughMode:e.roughMode,repeat});
    mat.normalMap=set.normalMap;mat.roughnessMap=set.roughnessMap;mat.aoMap=set.aoMap;
    const ns=response?.normalScale??opts.normalScale??e.normalScale??1;mat.normalScale?.set(ns,ns);
  }else{
    mat.color=new THREE.Color(effectiveColorHex);
    mat.roughness=response?.roughness??((e.roughness??0.8)*(opts.roughnessScale??1));
  }
  if(response){
    if(response.albedoScale!==1){
      if(mat.color?.multiplyScalar)mat.color.multiplyScalar(response.albedoScale);
      else response.fallbacks.push('albedo-scale-unavailable');
    }
    mat.userData.materialResponse=response;
  }
  // 掩码图:类目 masks 与 opts.masks 合并(opts 优先,null 禁用);未知字段/
  // 非函数不抛错,记 masksSkipped 明报。noMaps 时仅显式 opts.masks 生成。
  const maskFields={...(e.masks||{}),...(opts.masks||{})};
  const masksApplied=[],masksSkipped=[];
  if(Object.keys(maskFields).length&&(!opts.noMaps||opts.masks)){
    for(const [field,fn] of Object.entries(maskFields)){
      const prop=MASK_MAP_PROPS[field];
      if(!prop||(standard&&field!=='metalness')||typeof fn!=='function'){masksSkipped.push(field);continue;}
      mat[prop]=maskTex(THREE,fn,size,seed,repeat);
      masksApplied.push(field);
    }
    // metalnessMap 乘标量:标量<1 封顶图值(rust 裸金属须到 1),未显式给时抬到 1
    if(masksApplied.includes('metalness')&&opts.metalness===undefined)mat.metalness=1;
  }else masksSkipped.push(...Object.keys(maskFields));
  if(opts.metalness!==undefined)mat.metalness=opts.metalness;
  mat.userData.masksApplied=masksApplied;
  mat.userData.masksSkipped=masksSkipped;
  mat.userData.physicalExtras=physicalExtras;
  if(!standard)for(const [k,v] of Object.entries(physicalExtras))mat[k]=v;
  mat.userData.materialCategory=name;
  mat.userData.variant=opts.variant??null;
  mat.userData.tileMeters=e.tileMeters??null;
  mat.userData.repeat=repeat??[1,1];
  mat.userData.surfaceMeters=opts.surfaceMeters??null;
  mat.userData.translucency=e.translucency??null; // 宿主 wrap/SSS 着色契约
  // 背光透射执行:translucency>0 注入 onBeforeCompile(锚点缺失回调内明报 false)
  const tl=preset?{amount:preset.wrap,color:preset.subsurfaceColor,thickness:physical.thickness}:translucencyOf(e);
  if(preset){mat.userData.translucency=tl;mat.userData.sss=medium.sss;}
  mat.userData.translucencyInjected=false;
  if(tl?.amount>0&&opts.translucencyInjection!==false)
    injectTranslucency(THREE,mat,name,tl);
  mat.userData.saturationGuard=guard;
  mat.userData.targetColor=opts.targetColor??null;
  mat.userData.desaturate=desaturate;
  mat.userData.targetColorPlan=targetPlan;
  return mat;
}

// 按mesh名批量匹配换材质:map={关键词:类别}或'auto'(用mesh.name路由)。保留原emissive/transparent/opacity/vertexColors跳过
export function applyToScene(THREE,root,map='auto',opts={}){
  const report=[];
  root.traverse(o=>{
    if(!o.isMesh||Array.isArray(o.material))return;
    const old=o.material;
    if(old?.vertexColors){report.push({mesh:o.name,skip:'vertexColors'});return;}
    let cat=null;
    if(map==='auto')cat=matchMaterial(o.name);
    else for(const [kw,c] of Object.entries(map))if(o.name&&o.name.includes(kw)){cat=c;break;}
    if(!cat){report.push({mesh:o.name,skip:'no-match'});return;}
    // autoTile:用几何 bbox 两大边×scale 作表面米数反推 repeat,不猜
    let surfaceMeters=opts.surfaceMeters;
    if(opts.autoTile&&!opts.repeat&&!surfaceMeters&&o.geometry){
      if(!o.geometry.boundingBox)o.geometry.computeBoundingBox?.();
      const bb=o.geometry.boundingBox;
      if(bb){const s=[Math.abs(bb.max.x-bb.min.x)*Math.abs(o.scale?.x??1),
                      Math.abs(bb.max.y-bb.min.y)*Math.abs(o.scale?.y??1),
                      Math.abs(bb.max.z-bb.min.z)*Math.abs(o.scale?.z??1)]
                      .sort((a,b)=>b-a);
        if(s[0]>0&&s[1]>0)surfaceMeters=[s[0],s[1]];}
    }
    o.material=makeMaterial(THREE,cat,{...opts,surfaceMeters,
      // 旧材质不透明时不传 opacity=1,否则盖掉油膜/肥皂泡类目声明的 opacity
      transparent:old.transparent||undefined,
      opacity:old.transparent?old.opacity:undefined,
      emissive:old.emissive&&old.emissiveIntensity>0?old.emissive.getHex():undefined,
      emissiveIntensity:old.emissiveIntensity,flatShading:old.flatShading||undefined});
    report.push({mesh:o.name,category:cat,surfaceMeters:surfaceMeters??null,
      repeat:o.material.userData.repeat,
      ...(o.material.userData.materialResponse?{materialResponse:o.material.userData.materialResponse}:{})});
  });
  return report;
}

// 在已有网格上保留顶点色与双面绘制。调用方负责释放旧材质和新贴图。
// 读取当前绑定而非生成意图，换材质或丢贴图后须重新取证。
export function bindSurface(T, mesh, materialClass, surfaceMeters, options={}) {
  if (!mesh.geometry?.attributes?.uv || Array.isArray(mesh.material))
    throw Error('bindSurface requires UVs and one material');
  if (!Array.isArray(surfaceMeters) || surfaceMeters.length!==2 ||
      !surfaceMeters.every(x=>Number.isFinite(x)&&x>0)) throw Error('invalid surfaceMeters');
  const old=mesh.material;
  const mat=makeMaterial(T,materialClass,{...options,surfaceMeters,noMaps:false});
  if (!mat.map || !mat.normalMap || !mat.roughnessMap) {
    for(const t of [mat.map,mat.normalMap,mat.roughnessMap,mat.aoMap])t?.dispose();
    mat.dispose();
    throw Error('preset lacks physical maps');
  }
  mat.side=old.side;
  mat.vertexColors=old.vertexColors;
  mat.userData.calibration={materialClass,surfaceMeters:[...surfaceMeters],
    variant:options.variant,calibrationRef:'adapters/threejs/materials/material-router.js#'+materialClass};
  mesh.material=mat;
  return mat;
}

export function surfaceEvidence(mesh,{id=mesh.name,role='hero',screenShare}={}) {
  const m=mesh.material,c=m?.userData?.calibration;
  if (!id || !c || !CATALOG[c.materialClass]) throw Error('unbound material '+id);
  const bound=t=>!!(mesh.geometry.attributes.uv && t?.isTexture && t.image?.width>0 && t.image.height>0);
  const maps={baseColor:bound(m.map),normal:bound(m.normalMap),
    roughness:bound(m.roughnessMap),ao:bound(m.aoMap)};
  const params={metalness:m.metalness,envMapIntensity:m.envMapIntensity,normalScale:m.normalScale?.x};
  if (maps.roughness) {
    const canvas=m.roughnessMap.image;
    const bytes=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    let sum=0;
    for(let i=1;i<bytes.length;i+=4)sum+=bytes[i];
    params.roughness=m.roughness*sum/(255*canvas.width*canvas.height);
  }
  return {id,role,screenShare,...c,source:'procedural',maps,params,repeat:m.map?.repeat.toArray()};
}
