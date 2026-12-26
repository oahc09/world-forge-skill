// detail/comparison-gate @approx PARTIAL 来源2026-12-19 felixpy/vitrine(MIT)A/B/repeat-A比较机制评估原创实现(spec/vitrine-mechanisms.md)
// 受控比较纯核:change/drift分离+INCONCLUSIVE判读+control区隔离+pulse恢复分析。不产realism分数。
const lum=(r,g,b)=>{const f=c=>{const s=c/255;return s<=0.04045?s/12.92:Math.pow((s+0.055)/1.055,2.4);};
  return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b);};
// a/b/repeat:同尺寸RGB字节数组(长度不等抛错:旧版越界读 undefined 使 drift=NaN,
// 比较恒假静默判 MEASURED);region:{x,y,w,h}可选(默认全图,越界抛错)
export function regionMetrics(a,b,repeat,width,region){
  if(a.length!==b.length||b.length!==repeat.length)
    throw new Error('regionMetrics: a/b/repeat length mismatch');
  if(!Number.isInteger(width)||!(width>0)||a.length%(width*3)!==0)
    throw new Error('regionMetrics: width must be a positive integer dividing the image');
  const height = a.length / (width * 3);
  const r = region ?? { x: 0, y: 0, w: width, h: height };
  if (![r.x, r.y, r.w, r.h].every(Number.isInteger)
    || r.x < 0 || r.y < 0 || r.w <= 0 || r.h <= 0
    || r.x + r.w > width || r.y + r.h > height) {
    throw new Error('regionMetrics: region outside image or invalid rectangle');
  }
  let change=0,drift=0,aY=0,bY=0,repY=0,n=0;
  for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++){
    const i=(y*width+x)*3;
    for(let c=0;c<3;c++){change+=Math.abs(a[i+c]-b[i+c]);drift+=Math.abs(a[i+c]-repeat[i+c]);}
    aY+=lum(a[i],a[i+1],a[i+2]);bY+=lum(b[i],b[i+1],b[i+2]);repY+=lum(repeat[i],repeat[i+1],repeat[i+2]);n++;}
  if(!n)throw new Error('empty region');
  return {changeRGB:change/(n*3),driftRGB:drift/(n*3),aY:aY/n,bY:bY/n,repeatY:repY/n};}
// 判读:drift与change同量级->INCONCLUSIVE(测量不可重复,先查时钟/种子/历史);
// control区意外变化->未隔离;drift禁止从change相减(无因果解释);
// 指标非有限(NaN/Inf)->INCONCLUSIVE(旧版NaN比较恒假静默判MEASURED)
export function comparisonVerdict({target,control,driftRatioMax=0.25,controlChangeMax=1}){
  if(!target||![target.changeRGB,target.driftRGB].every(Number.isFinite)
    ||(control&&!Number.isFinite(control.changeRGB)))
    return {verdict:'INCONCLUSIVE',reason:'non-finite metrics'};
  if(control&&control.changeRGB>controlChangeMax)
    return {verdict:'NOT_ISOLATED',reason:'control region changed'};
  if(target.changeRGB>0&&target.driftRGB/target.changeRGB>driftRatioMax)
    return {verdict:'INCONCLUSIVE',reason:'drift comparable to change'};
  if(target.changeRGB===0&&target.driftRGB>0)
    return {verdict:'INCONCLUSIVE',reason:'no change but repeat drifted'};
  return {verdict:'MEASURED',reason:'change separable from drift'};}
// pulse实验:same inputs now, different pasts;采样序列->onset/峰值/恢复步
export function pulseAnalysis(samples,{baseline,threshold=0.05}={}){
  const base=baseline??samples[0];
  let onset=-1,peak=base,peakStep=0;
  samples.forEach((v,i)=>{if(onset<0&&Math.abs(v-base)>threshold)onset=i;
    if(Math.abs(v-base)>Math.abs(peak-base)){peak=v;peakStep=i;}});
  let recovery=-1;
  if(onset>=0)for(let i=peakStep;i<samples.length;i++)
    if(Math.abs(samples[i]-base)<=threshold){recovery=i;break;}
  return {onset,peak,peakStep,recovery,recovered:recovery>=0};}
// 观察契约校验:claim/证据类型限界/matched变量/target+control区/held-out/reject判据/成本条件
export function validateObservationContract(c){
  const missing=[];
  for(const k of ['claim','evidenceType','evidenceLimit','matched','targetRegion','controlRegion','heldOut','rejectCriterion','costCondition'])
    if(c[k]===undefined||c[k]===''||(Array.isArray(c[k])&&!c[k].length))missing.push(k);
  if(c.costCondition&&!['equal-cost','equal-quality'].includes(c.costCondition))missing.push('costCondition:value');
  return {ok:missing.length===0,missing};}
