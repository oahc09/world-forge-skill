// detail/scale-audit @bound 场景比例:绝对尺度锚/层级阶梯/地平线比/透视压缩比/夸张成族/运动尺度
// 病灶:占幅对但读作模型——无熟悉尺寸锚、无尺寸落差、只声明焦距不声明距离。
// 原理:熟悉尺寸+眼高标定给绝对尺度(Gibson horizon ratio);压缩由机位距离决定非焦距;
// 运动周期∝√L(Froude)。数值带 estimated/tuned 起始,须多题标定,见 spec/visual-design.md §8。
//
// 细化(2026-12-22 深挖):原理/边界/失败模式——
// · 地平线比旧式 (顶-底)/(地平线-底) 张角比只是小角近似:高大/近距
//   物体误差达 31%(H=10m,d=5m 实测误判 MISMATCH)。精确式用正切:
//   H/眼高=1+tan(顶-地平线)/tan(地平线-底),与距离无关(derived)。
//   前提:物体站立于与观察者同一地面、底在地平线下;底在地平线上
//   (悬空/坡地/俯视地面不在同一平面)公式不成立→DEGENERATE。
// · 锚审计旧版三处假 OK:未知 class 不查带、px 缺失跳过太小检查、
//   heightM=NaN 比较恒 false。现未知类/非正高=OFF_BAND,px 缺失=
//   UNMEASURED;夸张声明不再静默放行——exaggerated 列表回账可查。
// · 阶梯只看 max/min 会漏"两极无中层"([100,99,1] 旧版 OK):相邻
//   步比>10(tuned)判 LADDER_GAP,中景无尺寸参照仍读作模型拼贴。
// · 压缩比 bgDist 须>subjectDist(背景在主体前是声明错误非压缩);
//   档界与 spec 对齐:<1.3 压缩/1.3-3 中性/>3 扩张(tuned)。
// · scalePlan 旧版只闸锚+FLAT:intent 任意字符串、阶梯 TOO_FEW、
//   相机非法全 PASS。现 intent 枚举+eyeHeight 必填+阶梯/相机/夸张/
//   运动/地平线(声明了就闸)全进总判;压缩 verdict 本身不判 FAIL
//   (monumental 本就要压缩),只判非法声明。
// · 比例极端:monumental 锚贴大主体时锚 px 常<24——太小检查与
//   意图冲突时以"锚可辨识"为准 declare 豁免,不得删锚凑过门。
export const FAMILIAR = { // 真实带 m (estimated); game=游戏夸张带(B级实践值)
  human:[1.6,1.85], door:[2.0,2.1], doorGame:[2.1,2.3], storey:[2.5,3.0], storeyGame:[3.0,4.0],
  step:[0.15,0.19], chairSeat:[0.43,0.48], table:[0.72,0.78], rail:[0.9,1.1], sill:[0.85,1.0],
  brick:[0.065,0.085], carH:[1.4,1.6], tree:[4,12],
};
export function anchorVerdict(anchors=[]){
  // verdict 核不崩溃:非数组/null 条目旧版 TypeError;px=Inf 旧版算已测 OK
  if(!Array.isArray(anchors))return{count:0,layers:0,offBand:[],exaggerated:[],
    verdict:'NO_ANCHOR'};
  const layers=new Set(anchors.map(a=>a?.layer).filter(Boolean));
  const small=anchors.filter(a=>Number.isFinite(a?.px)&&a.px>0&&a.px<24);
  const unmeasured=anchors.filter(a=>!(Number.isFinite(a?.px)&&a.px>0));
  const exaggerated=[],offBand=[];
  for(const a of anchors){
    const b=a&&FAMILIAR[a.class];
    if(!b||!(a.heightM>0)){offBand.push(a?.id||a?.class||'<invalid>');continue;} // 未知类/非法高不放行
    if(a.heightM<b[0]||a.heightM>b[1])
      (a.exaggerationDeclared?exaggerated:offBand).push(a.id||a.class);}
  const verdict=anchors.length<2||layers.size<2?'NO_ANCHOR'
    :offBand.length?'ANCHOR_OFF_BAND'
    :unmeasured.length?'ANCHOR_UNMEASURED'
    :small.length===anchors.length?'ANCHOR_TOO_SMALL':'OK';
  return{count:anchors.length,layers:layers.size,offBand,exaggerated,verdict};
}
export function ladderVerdict(sizesM=[]){
  if(!Array.isArray(sizesM))return{verdict:'INVALID_SIZE'};
  const s=[...sizesM].filter(x=>Number.isFinite(x)&&x>0).sort((a,b)=>b-a);
  if(s.length!==sizesM.length)return{verdict:'INVALID_SIZE'};
  if(s.length<3)return{verdict:'TOO_FEW'};
  const ratio=s[0]/s[s.length-1];
  const steps=[];for(let i=0;i<s.length-1;i++)steps.push(+(s[i]/s[i+1]).toFixed(2));
  const maxStep=Math.max(...steps);
  return{maxMinRatio:+ratio.toFixed(2),steps,maxStep,
    verdict:ratio<2?'FLAT_SCALE':maxStep>10?'LADDER_GAP':'OK'};
}
// 地平线比精确式:H/眼高=1+tan(顶角-地平线)/tan(地平线-底角),距离消去。
// 前提同地面站立、底在地平线下;不满足 DEGENERATE 不硬算。
export function horizonRatio({topDeg,bottomDeg,horizonDeg,declaredHeightM,eyeHeightM}={}){
  const rad=d=>d*Math.PI/180;
  // 张角域 (-90,90):顶角 170° 等旧版 tan 周期折回算出貌似合理的 measured
  if(![topDeg,bottomDeg,horizonDeg].every(v=>Number.isFinite(v)&&v>-90&&v<90)
     ||!(declaredHeightM>0)||!(eyeHeightM>0)
     ||!(bottomDeg<horizonDeg)||!(topDeg>bottomDeg))
    return{verdict:'DEGENERATE'};
  const measured=1+Math.tan(rad(topDeg-horizonDeg))/Math.tan(rad(horizonDeg-bottomDeg));
  const declared=declaredHeightM/eyeHeightM;
  const dev=Math.abs(measured-declared)/declared;
  return{measured:+measured.toFixed(3),declared:+declared.toFixed(3),dev:+dev.toFixed(3),verdict:dev<=0.15?'OK':'HORIZON_MISMATCH'};
}
// 透视压缩比 = 背景距/主体距;焦距在比值中消去(derived),档界 tuned
export function perspectiveRatio({distToSubjectM,bgDistM}={}){
  if(!(Number.isFinite(distToSubjectM)&&distToSubjectM>0)
     ||!(Number.isFinite(bgDistM)&&bgDistM>distToSubjectM))
    return{ratio:null,verdict:'INVALID'}; // 背景须在主体之后;Inf 距旧版 EXPANDED+ratio NaN
  const r=bgDistM/distToSubjectM;
  return{ratio:+r.toFixed(2),verdict:r<1.3?'COMPRESSED':r<=3?'NEUTRAL':'EXPANDED'};
}
export function exaggerationFamily(items=[]){ // 同class夸张系数CV<=0.15(tuned)
  // 空表旧版 OK 真空通过;声明了夸张却无条目=未声明,判 EMPTY
  if(!Array.isArray(items)||!items.length)return{bad:[],verdict:'EMPTY'};
  const by={};for(const i of items)(by[i?.class]??=[]).push(i?.factor);
  const bad=[];
  for(const k in by){const v=by[k];
    if(v.some(f=>!(f>0))){bad.push(k);continue;} // 非法系数不静默 OK
    if(v.length<2)continue;const m=v.reduce((a,b)=>a+b)/v.length;
    const sd=Math.sqrt(v.reduce((a,b)=>a+(b-m)**2,0)/v.length);if(sd/m>0.15)bad.push(k);}
  return{bad,verdict:bad.length?'INCONSISTENT':'OK'};
}
// Froude:周期比应≈√(长度比),容差25% tuned
export function motionScaleVerdict({lengthRatio,periodRatio,artistic=false}={}){
  if(!(lengthRatio>0)||!(periodRatio>0))return{verdict:'INVALID'};
  const expect=Math.sqrt(lengthRatio),dev=Math.abs(periodRatio-expect)/expect;
  return{expect:+expect.toFixed(3),dev:+dev.toFixed(3),verdict:artistic?'DECLARED_ARTISTIC':dev<=0.25?'OK':'MOTION_SCALE_OFF'};
}
export const SCALE_INTENTS=['life-size','monumental','miniature','forced-perspective'];
export function scalePlanVerdict(plan={}){
  if(!plan||typeof plan!=='object')return{verdict:'NO_INTENT'};
  if(!SCALE_INTENTS.includes(plan.intent))return{verdict:'NO_INTENT'};
  if(!(plan.eyeHeightM>0))return{verdict:'NO_EYE_HEIGHT'};
  if(plan.intent==='forced-perspective'&&plan.viewpointLock!==true)
    return{verdict:'NO_VIEWPOINT_LOCK'}; // 强制透视 orbit 即穿帮
  const a=anchorVerdict(plan.anchors),l=plan.ladder?ladderVerdict(plan.ladder):null;
  const p=plan.camera?perspectiveRatio(plan.camera):null;
  const ex=plan.exaggeration?exaggerationFamily(plan.exaggeration):null;
  const mo=plan.motionScale?motionScaleVerdict(plan.motionScale):null;
  const hz=plan.horizon?horizonRatio({...plan.horizon,eyeHeightM:plan.eyeHeightM}):null;
  const bad=a.verdict!=='OK'
    ||!l||l.verdict!=='OK'          // ladder 必填(spec declare 字段表)
    ||!p||p.verdict==='INVALID'     // camera 距离必填,只写 FOV 不够
    ||(ex&&ex.verdict!=='OK') // 含 EMPTY:声明夸张无条目不放行
    ||(mo&&mo.verdict!=='OK'&&mo.verdict!=='DECLARED_ARTISTIC')
    ||(hz&&hz.verdict!=='OK');
  return{anchor:a,ladder:l,perspective:p,exaggeration:ex,motion:mo,horizon:hz,
    verdict:bad?'FAIL':'PASS'};
}
