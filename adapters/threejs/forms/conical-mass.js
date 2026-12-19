// forms/conical-mass @approx 锥形团块破锥件:火山/干草垛/岩塔/锥松团块。
// 病灶(fjord/estuary/lake-harbor 三题评审原话):远山/锥松读"光滑三角锥,
// 只是大小颜色错开"——正圆锥=等半径剖面+直边剪影+峰顶居中,贴纹理救不回。
// 破锥五件(全在形体层,零贴图):
//  1) 峰顶偏心:apex 偏移 0.10-0.22R,左右坡长不等;
//  2) 肩部台阶:剖面指数随方位变+1-2 道肩部平台(剖面导数突变),
//     剪影出折点不是一条斜线;
//  3) 径向叶瓣:3-5 瓣低频方位调制半径(瓣幅 12-24%),平面非正圆;
//  4) 冲沟同源:沟道方位场同时刻半径/压暗/植被色,沟向坡脚汇聚;
//  6) 表面着色同源(conicalSurface 单一事实源):同一 patch/rib/gully 场
//     同时驱动半径位移、岩层分带(有效高程被沟下切扭曲)、沟暗、
//     棱脊提亮、裙边碎石、植被与雪舌——着色与形体对位,不是贴花。
//     volcano-camp 实证:只破形体、表面平色时评审仍读光滑三角锥。
//  7) 形体语言去重(shapeLanguageAudit):同图锥族件(火山/帐篷/草垛/
//     锥松/篝火锥)数量与视觉重量份额上限,须有异族配重(横板/圆柱/
//     拱/穹顶/团块),三角套三角在 declare 阶段拦截。
//  5) 裙边外张:坡脚凹剖面外扩裙+碎石/草簇锚点半径表,防直插平地。
// 纯函数核(conicalPlan/conicalRadius/conicalAudit)确定性可单测,
// 审计含正圆锥负对照(同口径 straightRatio/半径方差)。
// THREE 注入;原点地面中心,底部埋入地下。顶点色 sRGB 创作线性写入。
import{rng,lerp,clamp,stdMat}from'./kit.js';
import{fbm2,ridgedFbm2,srgbToLinear,hexRgb,silhouetteAudit}from'./distant-ridge.js';
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};

export function conicalPlan(o={}){
  const variant=['volcano','haystack','spire','mound'].includes(o.variant)
    ?o.variant:'volcano';
  const height=clamp(o.height??(variant==='spire'?9:variant==='haystack'?3.2:14),.8,80);
  const radius=clamp(o.radius??height*(variant==='spire'?.34:variant==='haystack'?.85:.95),
    .4,90);
  const seed=o.seed??1,R=rng(seed*104729+7);
  const lobes=3+Math.floor(R()*3);              // 3-5 瓣
  const lobePhase=R()*Math.PI*2;
  const lobeAmp=.18+R()*.13;                    // 瓣幅 13-24%
  const apexOff=.06+R()*.08;                    // 峰顶偏心 /R(钩回收后收窄)
  const apexDir=R()*Math.PI*2;
  const shoulders=[];                           // 肩部平台(相对高)
  const nSh=variant==='haystack'?1:2;
  for(let i=0;i<nSh;i++)shoulders.push({
    at:.34+R()*.38,width:.05+R()*.06,strength:.5+R()*.5,
    az:R()*Math.PI*2,azSpan:1.6+R()*1.8});
  const gullies=[];                             // 冲沟方位表
  const nG=5+Math.floor(R()*4);
  for(let i=0;i<nG;i++)gullies.push({az:R()*Math.PI*2,
    width:.20+R()*.26,depth:.18+R()*.20});
  return{variant,height,radius,seed,lobes,lobePhase,lobeAmp,apexOff,apexDir,
    shoulders,gullies,
    profilePow:variant==='haystack'?1.08:variant==='spire'?0.85:0.94,
    crater:variant==='volcano'?.07:variant==='haystack'?.06:0,
    skirt:clamp(o.skirt??.32,0,.7),
    detail:clamp(o.detail??.8,.25,1),
    palette:o.palette??(variant==='haystack'?'straw':'rock')};
}
// 方位角差(环绕)
const azDiff=(a,b)=>{let d=(a-b)%(Math.PI*2);
  if(d>Math.PI)d-=Math.PI*2;if(d<-Math.PI)d+=Math.PI*2;return d;};
// 冲沟强度 0-1:沟心方位高斯×高度带(中坡最深,峰顶/裙边收)
export function gullyAt(plan,az,t){
  let g=0;
  for(const gu of plan.gullies){
    const d=azDiff(az,gu.az);
    g=Math.max(g,gu.depth*Math.exp(-(d*d)/(gu.width*gu.width)));
  }
  return g*smooth(t/.18)*(1-smooth((t-.82)/.18));
}
// 表面场(单一事实源):patch=半径位移同一噪声,rib=棱脊场,
// gully=冲沟场;岩层分带走有效高程 effT(被 patch 扭曲、被沟下切),
// 雪舌沿沟下延、植被沿沟与裙边汇聚、碎石在裙边沟口堆积。
// 着色只许读本函数,不许另起噪声——另起即贴花,形色错位。
export function conicalSurface(plan,az,t,o={}){
  t=clamp(t,0,1);
  const gully=gullyAt(plan,az,t);
  const patch=fbm2(Math.cos(az)*2.6+plan.seed,Math.sin(az)*2.6+t*3.4,
    {octaves:3,seed:plan.seed+31});
  const rib=ridgedFbm2(Math.cos(az)*4.2+plan.seed*.7,
    Math.sin(az)*4.2+t*5.0,{octaves:3,seed:plan.seed+53});
  const effT=t+patch*.09+(rib-.5)*.06-gully*.16; // 分带强扭曲防规整环带
  const bands=plan.variant==='spire'?11:plan.variant==='haystack'?7
    :plan.variant==='mound'?6:7;
  const phase=Math.max(effT,0)*bands;
  const band=Math.floor(phase),frac=phase-band;
  const bandTone=band%2?1:-1;                    // 相邻岩层明暗交替
  const ledge=1-smooth(frac/.16);                 // 层底檐影(分带下缘)
  const snowline=clamp(o.snowline??.78,.3,1.05);
  const vegAmt=clamp(o.veg??.45,0,1);
  // 雪舌:沟内积雪下延——雪的有效高程与岩层相反,沟越深雪线越低
  const snowK=smooth(((t+patch*.035+gully*.14)-(snowline+patch*.04))/.09);
  const vegK=vegAmt*clamp(gully*2.4+(1-t)*.55+patch*.45-.05,0,1)
    *(1-smooth((t-.55)/.3))*(1-snowK);
  const scree=clamp((1-smooth(t/.24))*(.35+gully*1.8+Math.max(patch,0)*.5),0,1);
  // 明暗:棱脊亮/沟暗/层间交替/檐影,均值约守恒
  const shade=clamp(.88+(rib-.5)*.34-gully*1.05+bandTone*.045-ledge*.11
    +patch*.10,.38,1.28);
  return{gully,patch,rib,effT,band,frac,bandTone,ledge,snowK,vegK,scree,shade};
}
// 表面审计:着色对比度+沟暗相关+分带数,负对照=平色(shade 恒定 std=0)
export function conicalSurfaceAudit(plan,o={}){
  const gs=[],ss=[],bands=new Set();
  for(let j=0;j<=24;j++)for(let i=0;i<48;i++){
    const f=conicalSurface(plan,i/48*Math.PI*2,j/24,o);
    gs.push(f.gully);ss.push(f.shade);bands.add(f.band);}
  const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
  const mg=mean(gs),ms=mean(ss);
  let cov=0,vg=0,vs=0;
  for(let i=0;i<gs.length;i++){cov+=(gs[i]-mg)*(ss[i]-ms);
    vg+=(gs[i]-mg)**2;vs+=(ss[i]-ms)**2;}
  const corr=cov/Math.sqrt(vg*vs||1);
  const shadeStd=Math.sqrt(vs/ss.length);
  return{shadeStd:+shadeStd.toFixed(3),gullyShadeCorr:+corr.toFixed(3),
    bands:bands.size,
    verdict:(shadeStd>.07&&corr<-.30&&bands.size>=5)
      ?'SURFACE_HOMOLOGOUS':'SURFACE_FLAT'};
}
// 半径(米):t=相对高 0(脚)..1(顶),az 方位。
// 剖面=(1-t)^pow(方位调制 pow)+肩部平台压平+叶瓣+沟刻+裙边外张。
export function conicalRadius(plan,t,az){
  t=clamp(t,0,1);
  const pow=plan.profilePow*(1+.48*Math.cos(az-plan.apexDir));
  let r=Math.pow(1-t,pow);
  // 肩部:平台带内剖面导数压平(半径向平台值收拢),只在肩部方位扇区
  for(const sh of plan.shoulders){
    const azK=Math.max(0,1-Math.abs(azDiff(az,sh.az))/(sh.azSpan/2));
    const band=Math.exp(-Math.pow((t-sh.at)/sh.width,2));
    const plat=Math.pow(1-sh.at,pow);
    r=lerp(r,plat,band*azK*sh.strength*.9);
  }
  // 叶瓣:低频方位调制,中下坡最强(峰顶收圆防星芒)
  const lobe=1+plan.lobeAmp*Math.cos(plan.lobes*az+plan.lobePhase)
    *(1-t*.55)+plan.lobeAmp*.45*Math.cos((plan.lobes+2)*az-plan.lobePhase*1.7)
    *(1-t);
  r*=lobe;
  // 中频噪声+棱脊破面:与着色同一 patch/rib 场(同源,非贴图)
  const sf=conicalSurface(plan,az,t);
  r*=1+sf.patch*.24*(1-t*.45)+(sf.rib-.5)*.07*(1-t*.5);
  // 冲沟刻蚀(与沟暗/植被/雪舌同一 gully 场)
  r*=1-sf.gully*1.15;
  // 裙边:坡脚外张凹裙
  r+=plan.skirt*Math.pow(clamp(1-t/.16,0,1),1.6);
  r=lerp(r,plan.crater??0,smooth((t-.88)/.12)*.88); // 火山口/垛顶截平收拢,尖顶是锥签名
  return Math.max(r,0.012)*plan.radius;
}
// 峰顶中心偏移(米):随 t 线性长出,顶端最大
export function apexCenter(plan,t){
  // 峰尖钩回收:偏移中段长出、近顶回落 55%,尖端不外翻读巫师帽
  const tt=clamp(t,0,1);
  const k=plan.apexOff*plan.radius*Math.pow(tt,1.4)
    *(1-.55*smooth((tt-.72)/.28));
  return[Math.cos(plan.apexDir)*k,Math.sin(plan.apexDir)*k];
}
// 剪影采样:给定观察方位,左右轮廓半径序列(顶->脚),喂 silhouetteAudit
export function conicalSilhouette(plan,viewAz=0,n=129){
  const left=[],right=[];
  for(let i=0;i<n;i++){
    const t=1-i/(n-1);
    left.push(conicalRadius(plan,t,viewAz+Math.PI/2));
    right.push(conicalRadius(plan,t,viewAz-Math.PI/2));
  }
  return{left,right};
}
// 审计:破锥量 vs 正圆锥负对照(同 height/radius 的直剖面)
export function conicalAudit(plan){
  const sil=conicalSilhouette(plan,0.6);
  const prof=[...sil.left.slice().reverse(),...sil.right];
  const a=silhouetteAudit(prof.map(v=>v/plan.radius));
  // 中坡半径方位方差(正圆=0)
  const mid=[];for(let i=0;i<72;i++)
    mid.push(conicalRadius(plan,.45,i/72*Math.PI*2)/plan.radius);
  const mean=mid.reduce((x,y)=>x+y,0)/mid.length;
  const radCV=Math.sqrt(mid.reduce((x,y)=>x+(y-mean)**2,0)/mid.length)/mean;
  // 剖面折点:二阶差分峰值(肩部台阶;直锥≈0)
  const side=[];for(let i=0;i<=64;i++)
    side.push(conicalRadius(plan,i/64,plan.shoulders[0]?.az??0)/plan.radius);
  let kink=0;for(let i=1;i<64;i++)
    kink=Math.max(kink,Math.abs(side[i-1]-2*side[i]+side[i+1]));
  // 负对照:正圆锥同采样
  const cone=[];for(let i=0;i<129;i++){const t=1-i/128;cone.push(1-t);}
  const coneProf=[...cone.slice().reverse(),...cone];
  const ca=silhouetteAudit(coneProf);
  // 对正圆锥剖面的偏离(半径口径):直锥=0,破锥 RMS 须 >0.035
  let dev=0;for(let i=0;i<=64;i++){const t=i/64;
    dev+=(conicalRadius(plan,t,0.6)/plan.radius-(1-t))**2;}
  const coneDev=Math.sqrt(dev/65);
  return{coneDev:+coneDev.toFixed(3),
    straightRatio:+a.straightRatio.toFixed(3),
    coneStraightRatio:+ca.straightRatio.toFixed(3),
    radiusCV:+radCV.toFixed(3),profileKink:+kink.toFixed(4),
    apexOff:plan.apexOff,lobes:plan.lobes,
    verdict:(coneDev>.035&&a.straightRatio<ca.straightRatio*.88&&radCV>.05&&kink>.004)
      ?'BROKEN_CONE':'STILL_CONE'};
}
const PALETTES={
  rock:{base:[.63,.59,.53],dark:[.40,.38,.36],band:[.75,.65,.51],scree:[.68,.64,.58],top:[.82,.84,.87],veg:[.26,.44,.26]},
  straw:{base:[.72,.58,.30],dark:[.44,.32,.14],band:[.82,.66,.34],scree:[.62,.52,.34],top:[.86,.72,.42],veg:[.45,.48,.22]},
  grass:{base:[.30,.44,.24],dark:[.15,.26,.13],band:[.42,.52,.28],scree:[.48,.46,.36],top:[.57,.62,.40],veg:[.14,.36,.16]},
};
export function conicalMass(THREE,o={}){
  const plan=conicalPlan(o);
  const pal=PALETTES[plan.palette]||PALETTES.rock;
  const snowline=clamp(o.snowline??.78,.3,1.05);
  const veg=clamp(o.veg??.45,0,1);
  const surf=clamp(o.surface??1,0,1); // 0=平色负对照(隔离变量用)
  const seg=Math.round(lerp(72,144,plan.detail));
  const rings=Math.round(lerp(44,80,plan.detail)); // 分带须环密度支撑
  const pos=[],col=[],uv=[],idx=[];
  for(let j=0;j<=rings;j++){
    const t=j/rings,y=-plan.height*.04+t*plan.height*1.04;
    const[cx,cz]=apexCenter(plan,t);
    for(let i=0;i<=seg;i++){
      const az=i/seg*Math.PI*2;
      const r=conicalRadius(plan,t,az);
      const x=cx+Math.cos(az)*r,z=cz+Math.sin(az)*r;
      pos.push(x,y,z);uv.push(i/seg,t);
      // 顶点色只读 conicalSurface 同一场:surface=0 为平色负对照
      const sf=conicalSurface(plan,az,t,{snowline,veg});
      const bandK=surf*(sf.bandTone>0?.48:.10);
      let c=pal.base.map((v,k)=>lerp(v,pal.band[k],bandK));
      c=c.map((v,k)=>lerp(v,pal.dark[k],
        surf*clamp(sf.gully*2.6+sf.ledge*.45,0,1)*.80));
      c=c.map((v,k)=>lerp(v,pal.scree[k],surf*sf.scree*.55));
      c=c.map((v,k)=>lerp(v,pal.veg[k],clamp(sf.vegK,0,1)*.88));
      c=c.map((v,k)=>lerp(v,pal.top[k],sf.snowK));
      const shade=lerp(.94,sf.shade,surf);
      col.push(...c.map(v=>srgbToLinear(clamp(v*shade,0,1))));
    }
  }
  const row=seg+1;
  for(let j=0;j<rings;j++)for(let i=0;i<seg;i++){
    const a=j*row+i,b=a+row;idx.push(a,b,a+1,a+1,b,b+1);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  geo.setIndex(idx);geo.computeVertexNormals();
  const m=new THREE.Mesh(geo,stdMat(THREE,0xffffff,.96,{vertexColors:true}));
  m.name='conical-mass';m.castShadow=true;m.receiveShadow=true;
  const g=new THREE.Group();g.add(m);
  g.userData.plan=plan;g.userData.audit=conicalAudit(plan);
  g.userData.surfaceAudit=conicalSurfaceAudit(plan,{snowline,veg});
  return g;
}

// ---- 形体语言去重:同图剪影族审计(declare 阶段) ----
// 锥族签名:三角剪影。单件破锥救不了全图三角套三角(volcano-camp:
// 火山+帐篷+草垛+篝火锥四锥同框,评审判全图三角)。
export const SHAPE_FAMILIES={
  volcano:'conical',haystack:'conical',spire:'conical',mound:'conical',
  tent:'conical',pine:'conical',cone:'conical',fire:'conical',
  campfire:'conical',umbrella:'conical',teepee:'conical',
  ridge:'ridge','mountain-range':'ridge',cliff:'ridge',
  dome:'dome',igloo:'dome',barn:'slab',building:'slab',box:'slab',
  terrace:'slab',wall:'slab',tower:'cylinder',lighthouse:'cylinder',
  silo:'cylinder',windmill:'cylinder',arch:'arch',bridge:'arch',
  canopy:'blob',boulder:'blob',boat:'hull',ship:'hull'};
export function shapeLanguageAudit(items=[]){
  const rows=items.map(it=>({kind:it.kind??'?',
    family:it.family??SHAPE_FAMILIES[it.kind]??'other',
    weight:it.weight??Math.sqrt(Math.max(it.area??.01,0))}));
  const total=rows.reduce((a,r)=>a+r.weight,0)||1;
  const byFam={};
  for(const r of rows)byFam[r.family]=(byFam[r.family]||0)+r.weight/total;
  const conical=rows.filter(r=>r.family==='conical');
  const conicalShare=byFam.conical||0;
  const counterFamilies=Object.entries(byFam)
    .filter(([f,sh])=>f!=='conical'&&sh>=.08).map(([f])=>f);
  const suggestions=[];
  if(conical.length>=3)suggestions.push(
    '锥族件>=3:删/换其一为 ridge 横脊、slab 横板、cylinder 竖塔或 dome 穹顶');
  if(conicalShare>.42)suggestions.push(
    '锥族视觉重量>42%:缩小配角锥或加大异族配重,hero 锥只留一个');
  if(counterFamilies.length<2)suggestions.push(
    '异族配重<2 族:补横向(梯田/桥/屋顶横板)与竖向(塔/柱)各一');
  const verdict=!rows.length?'EMPTY'
    :(conical.length>=4||conicalShare>.55)?'TRIANGLE_SOUP'
    :(conical.length>=3||conicalShare>.42)?'CONICAL_HEAVY'
    :(conical.length<=2&&counterFamilies.length>=2)?'DEDUPED':'OK';
  return{verdict,conicalCount:conical.length,
    conicalShare:+conicalShare.toFixed(3),
    familyShare:Object.fromEntries(Object.entries(byFam)
      .map(([f,sh])=>[f,+sh.toFixed(3)])),
    counterFamilies,suggestions};
}
export {hexRgb};

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 conicalMass 保留兼容。
export { conicalMass as makeConicalMass };
