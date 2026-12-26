// detail/shape-parallel-subject @bound 借不到主体时的形体选路+SDF配方+图转3D探针
// 病灶:借不到真模型主体就塌——只有四足一种SDF配方,无选路判据,图转3D无验收,
// 剪影认得出认不出不可测。本件补:①选路梯(借>图转3D探针>SDF配方>拼装kit)
// ②person/mecha/vehicle/still 四类SDF基元配方(描述符与 forms/sdf-form 同形,
// 本件不 import forms 以免 detail→forms 反向依赖,场/提取由调用方注入)
// ③剪影投影量(IoU/负空间/宽度剖面)④薄特征preflight与腿间长膜守卫
// ⑤图转3D输入质检+产物伪影验收。比例 estimated,未独立评审,PARTIAL(非真GPU)。
// 规格 spec/shape-parallel-subject-mechanisms.md;单测 tests/shape-parallel-subject.test.mjs
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n+' 非有限');return x};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

// ---------- 1) 选路梯 ----------
// 候选模型五查:许可/风格/比例锚/面数预算/格式骨骼。任一硬查不过即淘汰,
// 不用总分掩盖硬伤(许可未知=block 不猜,与 asset-library.licenseGate 同口径)。
const LIC_OK=new Set(['CC0','CC-BY','CC-BY-SA','MIT','Apache-2.0']);
export function scoreBorrowCandidate(c,need={}){
  if(!c||typeof c!=='object')bad('candidate');
  const hard=[],soft=[];
  if(!LIC_OK.has(c.license))hard.push('许可:'+(c.license??'未声明')+' 不借');
  if(need.commercial&&/NC/.test(c.license||''))hard.push('禁商用');
  if(need.redistribute&&c.redistribute===false)hard.push('禁再分发(文件本身不可随包)');
  if(need.style&&c.style&&c.style!==need.style)soft.push('风格 '+c.style+'≠'+need.style);
  if(need.style&&!c.style)soft.push('风格未声明');
  const anchorOff=(c.anchorOff??[]).length;
  if(anchorOff>0)soft.push('比例锚偏离 '+anchorOff+' 项:'+c.anchorOff.join(','));
  if(need.maxTris>0&&c.tris>need.maxTris)soft.push('面数 '+c.tris+'>预算 '+need.maxTris+'(须LOD)');
  if(need.rigged&&!c.rigged)hard.push('需骨骼动画但候选无骨骼');
  if(c.format&&!['glb','gltf'].includes(String(c.format).toLowerCase()))
    soft.push('格式 '+c.format+' 须转换(转换丢材质/骨骼风险)');
  // 软分:满分100,每软伤扣分;硬伤直接淘汰不计分
  let score=100-(need.style&&c.style!==need.style?35:0)-anchorOff*12
    -(need.maxTris>0&&c.tris>need.maxTris?15:0)
    -(c.format&&!['glb','gltf'].includes(String(c.format).toLowerCase())?10:0);
  return{id:c.id??'?',eligible:hard.length===0,hard,soft,score:hard.length?0:Math.max(0,score)};
}
// 路由:借(最佳候选≥阈值)>图转3D探针(有参考图且探针可用)>SDF配方(该类有配方)
// >拼装kit(硬边/薄特征)>剪影billboard(远景)。每级降级写明理由,不静默。
export const SDF_RECIPE_KINDS=['animal','person','mecha','vehicle','still'];
export function routeSubject({kind,candidates=[],need={},hasRefImage=false,
  probeAvailable=false,borrowThreshold=70}={}){
  const scored=candidates.map(c=>scoreBorrowCandidate(c,need))
    .sort((a,b)=>b.score-a.score);
  const best=scored.find(s=>s.eligible);
  const trail=[];
  if(best&&best.score>=borrowThreshold)
    return{route:'borrow',candidateId:best.id,score:best.score,scored,
      reasons:['候选 '+best.id+' 五查过线 '+best.score+'≥'+borrowThreshold,...best.soft]};
  trail.push(best?('最佳候选 '+best.id+' 仅 '+best.score+'<'+borrowThreshold+' 不硬借')
    :'无合格候选('+(scored.map(s=>s.id+':'+s.hard.join('/')).join(';')||'候选为空')+')');
  if(hasRefImage&&probeAvailable)
    return{route:'image-to-3d-probe',scored,reasons:[...trail,
      '有参考图且探针可用:先探针验收(背面/伪影门),不过再降SDF']};
  trail.push(hasRefImage?'有参考图但探针不可用':'无参考图');
  if(SDF_RECIPE_KINDS.includes(kind))
    return{route:'sdf-recipe',kind,scored,reasons:[...trail,
      kind+' 有SDF配方:基元融合保交界连续,剪影门验收']};
  if(kind==='building')
    return{route:'assembled-kit',kind,scored,reasons:[...trail,
      '建筑硬边:SDF圆角化是病灶,走拼装kit+洞口负空间']};
  return{route:'silhouette-billboard',kind,scored,reasons:[...trail,
    '无配方无候选:远景剪影面片+雾/压暗,不冒充主体']};
}

// ---------- 2) SDF 配方(描述符同 forms/sdf-form: sphere/capsule/cone/roundBox/ellipsoid/torus) ----------
// 约定:+Z 朝向观察者(正面),原点地面中心,Y-up,单位米量级。k 小特征单独调小。
const S=(c,r,o={})=>({type:'sphere',c,r,...o});
const CAP=(a,b,r,o={})=>({type:'capsule',a,b,r,...o});
const CONE=(a,b,r1,r2,o={})=>({type:'cone',a,b,r1,r2,...o});
const RB=(c,half,r,o={})=>({type:'roundBox',c,half,r,...o});
const EL=(c,radii,o={})=>({type:'ellipsoid',c,radii,...o});
const TOR=(c,axis,R,r,o={})=>({type:'torus',c,axis,R,r,...o});
const mir=prims=>prims.flatMap(p=>{ // x镜像:配方只写右侧件
  const flip=v=>[-v[0],v[1],v[2]];
  const q={...p};
  for(const f of['c','a','b'])if(q[f])q[f]=flip(q[f]);
  if(q.axis)q.axis=flip(q.axis);
  return[p,q];});

// 人形:身高≈1.75,头高≈0.24(≈7.3头身),肩宽≈0.46(0.26身高),腿≈0.85(0.49)
export function personPrims({scale=1,pose='stand'}={}){
  const s=scale, P=[];
  P.push(EL([0,1.02*s,0],[0.155*s,0.21*s,0.105*s]));            // 骨盆-腹
  P.push(EL([0,1.30*s,0],[0.185*s,0.20*s,0.115*s]));            // 胸腔(肩宽来源)
  P.push(CONE([0,1.44*s,0],[0,1.56*s,0],0.075*s,0.055*s,{k:0.03*s})); // 颈
  P.push(EL([0,1.63*s,0.005*s],[0.095*s,0.12*s,0.10*s],{k:0.025*s})); // 头
  P.push(CONE([0,1.60*s,0.07*s],[0,1.55*s,0.10*s],0.035*s,0.02*s,{k:0.015*s,detail:true})); // 鼻/面中(细节件)
  const arm=pose==='reach'
    ?[CONE([0.20*s,1.42*s,0],[0.34*s,1.30*s,0.22*s],0.055*s,0.042*s,{k:0.03*s}),
      CONE([0.34*s,1.30*s,0.22*s],[0.40*s,1.22*s,0.46*s],0.042*s,0.032*s,{k:0.025*s}),
      S([0.41*s,1.21*s,0.52*s],0.045*s,{k:0.02*s})]
    :[CONE([0.20*s,1.42*s,0],[0.24*s,1.16*s,0.01*s],0.055*s,0.042*s,{k:0.03*s}),
      CONE([0.24*s,1.16*s,0.01*s],[0.25*s,0.92*s,0.03*s],0.042*s,0.032*s,{k:0.025*s}),
      S([0.25*s,0.87*s,0.04*s],0.045*s,{k:0.02*s})];
  const leg=[CONE([0.09*s,0.95*s,0],[0.10*s,0.52*s,0.01*s],0.075*s,0.052*s,{k:0.035*s}),
    CONE([0.10*s,0.52*s,0.01*s],[0.10*s,0.10*s,0],0.052*s,0.036*s,{k:0.03*s}),
    RB([0.10*s,0.045*s,0.06*s],[0.045*s,0.04*s,0.11*s],0.03*s,{k:0.02*s})]; // 足
  return[...P,...mir(arm),...mir(leg)];
}
// 机甲:硬面为主 roundBox,小k保棱;身高≈2.6,肩宽≈1.3(0.5),负空间靠腿间/腋下
export function mechaPrims({scale=1}={}){
  const s=scale,P=[];
  P.push(RB([0,1.62*s,0],[0.34*s,0.34*s,0.24*s],0.06*s,{k:0.02*s}));   // 躯干装甲
  P.push(RB([0,1.18*s,0],[0.24*s,0.16*s,0.19*s],0.05*s,{k:0.02*s}));   // 骨盆
  P.push(RB([0,2.08*s,0.02*s],[0.13*s,0.12*s,0.14*s],0.04*s,{k:0.015*s})); // 头
  P.push(CONE([0.08*s,2.08*s,0],[0.15*s,2.50*s,-0.04*s],0.032*s,0.014*s,{k:0.008*s,detail:true,assembled:true})); // 天线:薄身份件走拼装,不进SDF(实测尖端断裂成孤立分量)
  P.push(RB([0,1.70*s,-0.34*s],[0.30*s,0.30*s,0.10*s],0.05*s,{k:0.02*s})); // 背包
  const side=[
    RB([0.52*s,1.86*s,0],[0.17*s,0.15*s,0.20*s],0.05*s,{k:0.02*s}),   // 肩甲
    CONE([0.54*s,1.72*s,0],[0.58*s,1.30*s,0.02*s],0.10*s,0.08*s,{k:0.025*s}), // 上臂
    RB([0.60*s,1.02*s,0.03*s],[0.11*s,0.22*s,0.13*s],0.04*s,{k:0.02*s}), // 前臂装甲
    S([0.60*s,0.74*s,0.04*s],0.085*s,{k:0.02*s}),                      // 拳
    CONE([0.17*s,1.06*s,0],[0.20*s,0.62*s,0.02*s],0.13*s,0.10*s,{k:0.03*s}), // 大腿
    RB([0.21*s,0.34*s,0.01*s],[0.12*s,0.26*s,0.15*s],0.05*s,{k:0.025*s}), // 小腿装甲
    RB([0.21*s,0.06*s,0.07*s],[0.11*s,0.06*s,0.20*s],0.04*s,{k:0.02*s})]; // 足
  return[...P,...mir(side)];
}
// 载具(轿车量级):长≈4.4(x为车长轴?约定车头+Z,长沿Z),高≈1.45,宽≈1.8
// 轮径0.66(车高/轮径≈2.2),座舱中心偏后。轮用torus+轮毂圆柱近似(capsule横置)
export function vehiclePrims({scale=1}={}){
  const s=scale,P=[];
  P.push(RB([0,0.52*s,0],[0.88*s,0.30*s,2.05*s],0.16*s,{k:0.03*s}));   // 车身下部
  P.push(RB([0,0.78*s,1.55*s],[0.84*s,0.20*s,0.55*s],0.14*s,{k:0.03*s})); // 车头罩
  P.push(RB([0,1.06*s,-0.25*s],[0.78*s,0.30*s,1.05*s],0.18*s,{k:0.04*s})); // 座舱
  P.push(RB([0,0.72*s,-1.85*s],[0.86*s,0.24*s,0.35*s],0.12*s,{k:0.03*s})); // 车尾
  const wheelZ=[1.42*s,-1.42*s],side=[];
  for(const z of wheelZ){
    side.push(CAP([0.80*s,0.33*s,z],[0.92*s,0.33*s,z],0.33*s,{k:0.015*s})); // 轮盘(实心,torus胎亏格高已弃)
  }
  // 轮拱挖除:车身上部两侧 sub 球,造负空间(轮与拱间隙)
  // 轮拱隧道先挖后装轮:顺序反了 sub 会把轮一起挖掉(单变量实测)
  const arches=wheelZ.map(z=>CAP([-1.0*s,0.33*s,z],[1.0*s,0.33*s,z],0.40*s,{op:'sub',k:0.02*s}));
  return[...P,...arches,...mir(side)];
}
// 静物(壶/瓶量级):高≈0.62,壶身椭球+颈+嘴锥+把手torus半环近似(整环埋入壶身)
export function vesselPrims({scale=1}={}){
  const s=scale;
  return[
    EL([0,0.24*s,0],[0.25*s,0.24*s,0.25*s]),                            // 壶身
    RB([0,0.045*s,0],[0.19*s,0.045*s,0.19*s],0.03*s,{k:0.02*s}),       // 基底
    CONE([0,0.44*s,0],[0,0.58*s,0],0.11*s,0.075*s,{k:0.03*s}),         // 颈
    TOR([0,0.60*s,0],[0,1,0],0.085*s,0.03*s,{k:0.012*s}),             // 口沿
    CONE([0.16*s,0.34*s,0],[0.38*s,0.52*s,0],0.055*s,0.028*s,{k:0.025*s}), // 壶嘴
    TOR([-0.26*s,0.36*s,0],[0,0,1],0.13*s,0.032*s,{k:0.02*s}),         // 把手环(负空间)
  ];
}
export const RECIPE_PRIMS={person:personPrims,mecha:mechaPrims,
  vehicle:vehiclePrims,still:vesselPrims};

// 混合拆分:SDF主体 + 拼装薄身份件(天线/耳尖/手指 r<1.8h 时硬提取必断)
export function splitRecipe(prims){
  return{sdf:prims.filter(p=>!p.assembled),assembled:prims.filter(p=>p.assembled)};
}
// ---------- 3) 配方审计:连通/对称/薄特征/长膜 ----------
// 基元包围球(粗):中心与半径,用于连通图与薄特征下限
export function primSphere(p){
  const mid=(a,b)=>a.map((v,i)=>(v+b[i])/2);
  const len=v=>Math.hypot(...v);
  switch(p.type){
    case 'sphere':return{c:p.c,r:p.r,minR:p.r};
    case 'capsule':return{c:mid(p.a,p.b),r:len(p.b.map((v,i)=>v-p.a[i]))/2+p.r,minR:p.r};
    case 'cone':return{c:mid(p.a,p.b),r:len(p.b.map((v,i)=>v-p.a[i]))/2+Math.max(p.r1,p.r2),
      minR:Math.min(p.r1,p.r2)};
    case 'roundBox':return{c:p.c,r:len(p.half)+p.r,minR:Math.min(...p.half)+p.r};
    case 'ellipsoid':return{c:p.c,r:Math.max(...p.radii),minR:Math.min(...p.radii)};
    case 'torus':return{c:p.c,r:p.R+p.r,minR:p.r};
    default:bad('prim type '+p.type);
  }
}
// 连通图:包围球间距<k视为融合相连;sub件不算主体分量。孤立件=提取后独立分量风险
export function primConnectivity(prims,{k=0.06}={}){
  const body=prims.map((p,i)=>({p,i})).filter(x=>x.p.op!=='sub');
  const sp=body.map(x=>primSphere(x.p));
  const parent=body.map((_,i)=>i);
  const find=i=>parent[i]===i?i:(parent[i]=find(parent[i]));
  for(let i=0;i<body.length;i++)for(let j=i+1;j<body.length;j++){
    const d=Math.hypot(...sp[i].c.map((v,t)=>v-sp[j].c[t]));
    if(d<sp[i].r+sp[j].r+k)parent[find(i)]=find(j);
  }
  const comps=new Set(body.map((_,i)=>find(i)));
  return{bodyPrims:body.length,components:comps.size,
    verdict:comps.size===1?'connected':'isolated-risk:'+comps.size+'组'};
}
// 薄特征 preflight:最小半径须≥1.8h(sdf-form 实测标定),反推所需 res
export function thinFeaturePreflight(prims,{boxSize,res}={}){
  fin(boxSize,'boxSize');if(!(res>0))bad('res');
  const h=boxSize/res;
  const items=prims.filter(p=>p.op!=='sub').map((p,i)=>{
    // 锥台有效半径取根部 r1:尖端缩短是已知畸变(耳尖实测),不反推整图 res;
    // detail 件(天线/鼻)只登记声明,不门控——但必须显式标 detail,不许默认豁免
    const minR=p.type==='cone'?p.r1:primSphere(p).minR;
    return{i,type:p.type,minR:+minR.toFixed(4),ratio:+(minR/h).toFixed(2),
      detail:!!p.detail,ok:minR>=1.8*h};});
  const gating=items.filter(x=>!x.detail);
  const worst=gating.reduce((a,b)=>a.ratio<b.ratio?a:b);
  const declared=items.filter(x=>x.detail&&!x.ok).map(x=>x.type+'#'+x.i);
  const requiredRes=Math.ceil(boxSize/(worst.minR/1.8));
  return{h:+h.toFixed(4),worst,requiredRes,declaredDetail:declared,
    verdict:worst.ok?'thin-ok':'thin-risk:最薄件 r/h='+worst.ratio+'<1.8 须 res≥'+requiredRes+' 或声明畸变/改拼装'};
}
// 长膜守卫:间隙中点场值须>margin(>0 才真有缝;smin 添料会吃掉间隙)
export function gapGuard(field,midpoint,{margin=0.01}={}){
  const v=field(midpoint);fin(v,'field');
  return{fieldAtGap:+v.toFixed(4),margin,ok:v>margin,
    verdict:v>margin?'gap-open':'gap-webbed:间隙场值 '+v.toFixed(3)+'≤'+margin+' 已长膜,降k或拉开间距'};
}

// ---------- 4) 剪影投影量(场注入,正交投影占用掩码) ----------
// view:'front'(x,y)|'side'(z,y)|'top'(x,z);沿视线采样步长=格距,任一点在内即占用
export function silhouetteMask(field,{min,max,res=48,view='front'}={}){
  const axes={front:[0,1,2],side:[2,1,0],top:[0,2,1]}[view];
  if(!axes)bad('view '+view);
  const [u,v,w]=axes,mask=new Uint8Array(res*res);
  const at=(axis,i)=>min[axis]+(max[axis]-min[axis])*(i+0.5)/res;
  for(let j=0;j<res;j++)for(let i=0;i<res;i++){
    let hit=0;
    for(let t=0;t<res;t++){
      const p=[0,0,0];p[u]=at(u,i);p[v]=at(v,j);p[w]=at(w,t);
      if(field(p)<0){hit=1;break;}
    }
    mask[j*res+i]=hit;
  }
  return{mask,res,view};
}
export function maskIoU(a,b){
  if(a.res!==b.res)bad('mask res 不一致');
  let inter=0,union=0;
  for(let i=0;i<a.mask.length;i++){
    if(a.mask[i]&&b.mask[i])inter++;
    if(a.mask[i]||b.mask[i])union++;
  }
  return union?+(inter/union).toFixed(4):1;
}
// 负空间:包围盒内未占用但被主体围合的比例近似——用行内左右都有占用的空格计数
// (腋下/腿间/把手环这类围合缝),除以主体包围盒面积
export function negativeSpaceFrac({mask,res}){
  let minI=res,maxI=-1,minJ=res,maxJ=-1;
  for(let j=0;j<res;j++)for(let i=0;i<res;i++)if(mask[j*res+i]){
    if(i<minI)minI=i;if(i>maxI)maxI=i;if(j<minJ)minJ=j;if(j>maxJ)maxJ=j;}
  if(maxI<0)return{frac:0,bbox:null};
  let enclosed=0;
  for(let j=minJ;j<=maxJ;j++){
    let left=-1,right=-1;
    for(let i=minI;i<=maxI;i++)if(mask[j*res+i]){if(left<0)left=i;right=i;}
    if(left>=0)for(let i=left;i<=right;i++)if(!mask[j*res+i])enclosed++;
  }
  const bboxArea=(maxI-minI+1)*(maxJ-minJ+1);
  return{frac:+(enclosed/bboxArea).toFixed(4),
    bbox:{w:maxI-minI+1,h:maxJ-minJ+1},enclosed};
}
export function widthProfile({mask,res}){
  const rows=[];
  for(let j=0;j<res;j++){let n=0;for(let i=0;i<res;i++)n+=mask[j*res+i];rows.push(n);}
  return rows;
}
// 剪影门:与参考掩码 IoU + 负空间带 + 占幅,缺参考时只报量不判过(fail-closed)
export function silhouetteGate(maskObj,{refMask=null,negBand=null,minIoU=0.8}={}){
  const neg=negativeSpaceFrac(maskObj);
  const checks=[];
  if(refMask)checks.push({id:'iou',value:maskIoU(maskObj,refMask),ok:maskIoU(maskObj,refMask)>=minIoU});
  else checks.push({id:'iou',value:null,ok:false,note:'无参考掩码不判过'});
  if(negBand)checks.push({id:'negative-space',value:neg.frac,
    ok:neg.frac>=negBand[0]&&neg.frac<=negBand[1]});
  return{checks,neg,pass:checks.every(c=>c.ok),
    verdict:checks.every(c=>c.ok)?'silhouette-ok':'silhouette-off:'+
      checks.filter(c=>!c.ok).map(c=>c.id).join(',')};
}

// ---------- 5) 图转3D探针 ----------
// 输入质检:单图背面必幻觉(声明),多视图降风险;主体占幅/方图/背景可分是
// 社区实测头号失败因(低清偏心图)。数字为 estimated 起始带,非定数。
export function probeInputGate({views=1,occupancy,aspect=1,bgSeparable=true,
  minSidePx=512,providerLicense='unknown',territoryOk=true}={}){
  const issues=[],warnings=[];
  if(!(occupancy>0))bad('occupancy');
  if(occupancy<0.25)issues.push('主体占幅 '+occupancy+'<0.25:先裁切放大');
  if(occupancy>0.92)warnings.push('主体贴边占幅 '+occupancy+':边缘几何易截断');
  if(Math.abs(aspect-1)>0.25)warnings.push('非方图 aspect='+aspect+':方垫白边再喂');
  if(!bgSeparable)issues.push('背景与主体不可分:先抠图');
  if(minSidePx<512)warnings.push('短边 '+minSidePx+'px<512:细节上限低');
  if(views<2)warnings.push('单图:背面为幻觉生成,背面剪影/结构不可信,须背面验收或压暗/限机位');
  if(providerLicense==='unknown')issues.push('生成器许可未知:产物权利不明,不入交付');
  if(!territoryOk)issues.push('生成器许可地域不覆盖使用地:换 MIT 路线(如 TRELLIS 类)或本地 SDF');
  return{ok:issues.length===0,issues,warnings,
    verdict:issues.length?'probe-input-reject':'probe-input-ok'};
}
// 产物验收:分量/薄片/针状/水密/正面IoU;背面无参考时标 unverified 不冒充
export function probeOutputGate({components=1,thinPlaneFrac=0,needleFrac=0,
  watertight=true,frontIoU=null,backVerified=false}={}){
  const issues=[],warnings=[];
  if(components>3)issues.push('分量 '+components+'>3:碎片多,先清理小分量再验');
  else if(components>1)warnings.push('分量 '+components+':查漂浮碎片');
  if(thinPlaneFrac>0.08)issues.push('薄片面占比 '+thinPlaneFrac+'>0.08:单图幻觉平面,清理或拒');
  if(needleFrac>0.05)issues.push('针状件占比 '+needleFrac+'>0.05:伪影未清');
  if(!watertight)warnings.push('非水密:不可直接做碰撞/布尔,声明用途限制');
  if(frontIoU==null)issues.push('无正面剪影IoU:认得出认不出没测,不判过');
  else if(frontIoU<0.75)issues.push('正面IoU '+frontIoU+'<0.75:形体不对,拒收降SDF');
  if(!backVerified)warnings.push('背面未验:限机位或补背面参考图重跑');
  return{ok:issues.length===0,issues,warnings,
    verdict:issues.length?'probe-output-reject':'probe-output-ok'};
}
export const _clamp=clamp;
