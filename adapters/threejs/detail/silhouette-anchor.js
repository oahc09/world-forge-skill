// detail/silhouette-anchor @bound 形体锚点:六类主体比例锚点+剪影门纯核+语义预算
// 病灶:主体团块/等距齿/散布件充数,剪影糊成一团认不出是什么。
// 比例数全部 estimated(通用解剖与设计惯例的量级估计),不抄任何资产/作品数值;
// 只记比例不记形体,形体由生成层按锚点自建。规格 spec/silhouette-anchor-mechanisms。
const A=(id,metric,lo,hi,note)=>({id,metric,range:[lo,hi],source:'estimated',note});
export const SILHOUETTE_ANCHORS={
 mecha:{label:'机甲',anchors:[
  A('head-units','身高/头高',6.5,8.5,'头偏小显体量,过大变玩偶'),
  A('shoulder-height','肩宽/身高',0.38,0.58,'宽肩是机甲第一识别信号'),
  A('frame-height','主体高/画幅高',0.55,0.78,'主体占幅下限,小了读作背景件'),
  A('negative-space','围合负空间/主体包围盒',0.04,0.14,'腋下+腿间三角,全实心=铁块'),
  A('protrusion','轮廓外延突出/身高',0.08,0.20,'天线/背包/肩甲打破矩形外框')]},
 person:{label:'人物',anchors:[
  A('head-units','身高/头高',6.8,8.0,'成人量级,英雄体型取上沿'),
  A('shoulder-height','肩宽/身高',0.21,0.29,'过宽变机甲,过窄变衣架'),
  A('frame-height','主体高/画幅高',0.50,0.75,'全身像占幅带'),
  A('negative-space','围合负空间/主体包围盒',0.05,0.18,'行围合口径含整段腿间(2026-12-26实测person配方0.114,旧带0.02-0.08口径不一致已修订,estimated)'),
  A('leg-height','腿长/身高',0.44,0.54,'腿短显敦实,过长显拉伸')]},
 animal:{label:'动物',anchors:[
  A('body-shoulder','体长/肩高',1.05,1.50,'四足等价头身比,猫科取上沿'),
  A('chest-shoulder','胸深/肩高',0.42,0.62,'胸腹下垂量,过浅变纸片'),
  A('frame-width','主体宽/画幅宽',0.45,0.70,'侧面主体占幅带'),
  A('negative-space','围合负空间/主体包围盒',0.10,0.24,'腹下+四腿间,动物负空间最大'),
  A('ear-tail','耳/尾突出/肩高',0.10,0.30,'物种信号件,无突出读作通用兽')]},
 building:{label:'建筑',anchors:[
  A('door-units','主体高/门高',2.5,14,'门是尺度锚,无门高参照读不出大小'),
  A('width-height','面宽/主体高',0.55,1.70,'塔取下沿,横向建筑取上沿'),
  A('frame-height','主体高/画幅高',0.50,0.85,'地标占幅带,贴边须留天'),
  A('negative-space','洞口负空间/立面包围盒',0.06,0.26,'拱廊/门窗洞,全实面=盒子'),
  A('roof-relief','屋顶轮廓起伏/主体高',0.05,0.18,'平顶无起伏须靠洞口补识别')]},
 vehicle:{label:'载具',anchors:[
  A('wheel-units','车高/轮径',2.1,3.4,'轮是尺度锚,轮小显笨重轮大显玩具'),
  A('length-height','车长/车高',2.3,3.9,'轿车取上沿,厢式取下沿'),
  A('frame-width','主体宽/画幅宽',0.55,0.82,'侧面占幅带'),
  A('negative-space','轮拱+窗带负空间/侧面包围盒',0.05,0.16,'窗带是载具最大负空间'),
  A('cabin-position','座舱中心/车长(自车头)',0.42,0.64,'座舱位置定车型性格')]},
 still:{label:'静物',anchors:[
  A('hero-ratio','主体高/次主体高',1.3,2.4,'无主次等高排列读作货架'),
  A('width-height','主体宽/主体高',0.45,1.15,'瓶壶取下沿,碗盘取上沿'),
  A('frame-height','主体高/画幅高',0.35,0.62,'静物占幅小于人物,留呼吸'),
  A('negative-space','柄/把手环负空间/主体包围盒',0.02,0.13,'环柄是静物识别件'),
  A('base-width','基底宽/主体最大宽',0.55,0.95,'基底过窄显不稳,过宽显钝')]},
};
// 锚点审计:values={anchorId:实测比例};缺测 fail-closed,不许只测过的算过
export function anchorAudit(kind,values={}){
 const spec=SILHOUETTE_ANCHORS[kind];
 if(!spec)return{pass:false,verdict:'unknown-kind',checks:[]};
 const checks=spec.anchors.map(a=>{const v=values[a.id];
  const ok=typeof v==='number'&&Number.isFinite(v)&&v>=a.range[0]&&v<=a.range[1];
  return{id:a.id,metric:a.metric,range:a.range,value:v??null,ok,
   verdict:v==null?'missing':ok?'in-band':v<a.range[0]?'below':'above'};});
 const bad=checks.filter(c=>!c.ok);
 return{kind,checks,pass:bad.length===0,
  verdict:bad.length===0?'anchors-in-band':'anchor-off:'+bad.map(c=>c.id).join(',')};}
// 三级起伏:宽度剖面须有大(主体峰)/中(次级峰谷)/小(细节齿)三档振幅,
// 只有一档=团块或等距齿。振幅以剖面最大值归一。
export function reliefLevels(widths){
 if(!Array.isArray(widths)||widths.length<5||widths.some(w=>!(w>=0)))
  return{levels:0,verdict:'bad-profile'};
 const mx=Math.max(...widths);if(!(mx>0))return{levels:0,verdict:'empty-profile'};
 const ext=[];
 for(let i=1;i<widths.length-1;i++){
  const d1=widths[i]-widths[i-1],d2=widths[i+1]-widths[i];
  if(d1*d2<0)ext.push({i,v:widths[i]/mx,peak:d1>0});}
 const amps=[];
 for(let i=1;i<ext.length;i++)amps.push(Math.abs(ext[i].v-ext[i-1].v));
 const has=t=>amps.some(a=>a>=t);
 const levels=(has(0.30)?1:0)+(amps.some(a=>a>=0.12&&a<0.30)?1:0)
  +(amps.some(a=>a>=0.04&&a<0.12)?1:0);
 return{levels,extrema:ext.length,amps:amps.map(a=>+a.toFixed(3)),
  verdict:levels>=3?'three-level':levels===2?'two-level':'flat'};}
// 等距齿检测:剖面峰位等距+峰高近等+峰数>=4 = 栅栏/梳齿,不是形体起伏
export function combTeeth(widths){
 if(!Array.isArray(widths)||widths.length<5)return{comb:false,verdict:'bad-profile'};
 const peaks=[];
 for(let i=1;i<widths.length-1;i++)
  if(widths[i]>widths[i-1]&&widths[i]>=widths[i+1])peaks.push({i,v:widths[i]});
 if(peaks.length<4)return{comb:false,peaks:peaks.length,verdict:'few-peaks'};
 const gaps=peaks.slice(1).map((p,j)=>p.i-peaks[j].i);
 const cv=xs=>{const m=xs.reduce((s,x)=>s+x,0)/xs.length;
  return m>0?Math.sqrt(xs.reduce((s,x)=>s+(x-m)**2,0)/xs.length)/m:1;};
 const gapCv=cv(gaps),heightCv=cv(peaks.map(p=>p.v));
 const comb=gapCv<0.08&&heightCv<0.08;
 return{comb,peaks:peaks.length,gapCv:+gapCv.toFixed(3),heightCv:+heightCv.toFixed(3),
  verdict:comb?'equidistant-teeth':'varied-peaks'};}
// 剪影门(可辨识代理,非盲评):占幅/三级起伏/等距齿/负空间四查,缺项 fail-closed
export function silhouetteGate({coverage,heightCoverage,widths,negativeSpace}={}){
 const reasons=[];
 if(!(coverage>=0.10&&coverage<=0.70))reasons.push('coverage-off');
 if(!(heightCoverage>=0.35&&heightCoverage<=0.90))reasons.push('height-coverage-off');
 const relief=reliefLevels(widths);
 if(relief.levels<3)reasons.push('relief-'+relief.verdict);
 const comb=combTeeth(widths);
 if(comb.comb)reasons.push('equidistant-teeth');
 if(!(negativeSpace>=0.02&&negativeSpace<=0.30))reasons.push('negative-space-off');
 return{pass:reasons.length===0,reasons,relief,comb,
  verdict:reasons.length===0?'silhouette-readable-proxy':'silhouette-weak:'+reasons.join(',')};}
// 语义预算:语义件>=10(按不重复 role 计,防同件复制充数),散布件占比<=20%
// (件数与面积双账,有面积数据时面积账也须过)
export function semanticBudget(parts){
 if(!Array.isArray(parts)||parts.length===0)
  return{pass:false,verdict:'no-parts'};
 const sem=parts.filter(p=>p&&p.kind==='semantic');
 const scat=parts.filter(p=>p&&p.kind==='scatter');
 const roles=new Set(sem.map(p=>p.role).filter(Boolean));
 const total=sem.length+scat.length;
 const countShare=total?scat.length/total:1;
 const areaOf=xs=>xs.reduce((s,p)=>s+(p.area>0?p.area:0),0);
 const semArea=areaOf(sem),scatArea=areaOf(scat);
 const areaShare=semArea+scatArea>0?scatArea/(semArea+scatArea):null;
 const reasons=[];
 if(roles.size<10)reasons.push('semantic-roles<10:'+roles.size);
 if(countShare>0.20)reasons.push('scatter-count>20%');
 if(areaShare!=null&&areaShare>0.20)reasons.push('scatter-area>20%');
 return{pass:reasons.length===0,semanticRoles:roles.size,semantic:sem.length,
  scatter:scat.length,countShare:+countShare.toFixed(3),
  areaShare:areaShare==null?null:+areaShare.toFixed(3),reasons,
  verdict:reasons.length===0?'semantic-budget-ok':'semantic-budget-off:'+reasons.join(',')};}
export function silhouetteVerdict({kind,values,gate,budget}={}){
 const anchors=anchorAudit(kind,values);
 const g=silhouetteGate(gate||{});
 const b=semanticBudget(budget);
 const pass=anchors.pass&&g.pass&&b.pass;
 return{pass,anchors,gate:g,budget:b,
  verdict:pass?'PASS':'FAIL:'+[anchors,g,b].filter(x=>!x.pass)
   .map(x=>x.verdict).join(' | ')};}
