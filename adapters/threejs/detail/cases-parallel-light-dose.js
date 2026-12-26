// detail/cases-parallel-light-dose @approx 光色剂量门:skill臂不得比bare暗。
// 病灶(2026-12-26 parallel案例线8例新鲜双齐实测):skill臂开阴影+ACES+
// 纹理后平均亮度6/8低于bare、暗像素(<0.08)占比6/8远高于bare
// (grip 0.59 vs 0.28、bay 0.45 vs 0.18),原作暗占比全部≤0.082。
// 机制更全反而更暗,第一眼先输;靠亲眼逐例发现太晚。
// 机制:对 bare/skill(/original) 三帧亮度统计做剂量审计——
//  ① skill.mean ≥ bare.mean×0.98(不许倒挂);
//  ② skill.dark ≤ max(bare.dark×1.25, 0.12)(暗部不许塌);
//  ③ 有原作时 skill.dark ≤ original.dark+0.16(向原作暗部预算靠拢,
//     夜景/剪影题材可在declare里放宽并写明理由)。
// FAIL时给requiredBoost:建议曝光/hemi倍增系数=clamp(bare/skill,1,1.8),
// 先补光再谈材质密度。纯函数,可node单测,含负对照口径。
// 规格:spec/cases-parallel-light-dose.md
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export function lightDoseAudit({bare,skill,original=null,
  meanFloorRatio=.98,darkCeilRatio=1.25,darkCeilAbs=.12,
  originalDarkSlack=.16}={}){
  const fails=[];
  if(!bare||!skill||!(bare.mean>0)||!(skill.mean>0))
    return {verdict:'FAIL',fails:['missing-stats'],requiredBoost:null};
  if(skill.mean<bare.mean*meanFloorRatio)fails.push('mean-inversion');
  if(skill.dark>Math.max(bare.dark*darkCeilRatio,darkCeilAbs))
    fails.push('dark-collapse');
  if(original&&skill.dark>original.dark+originalDarkSlack)
    fails.push('dark-vs-original');
  const requiredBoost=fails.length
    ?clamp(bare.mean/skill.mean,1,1.8):1;
  return {verdict:fails.length?'FAIL':'PASS',fails,
    meanRatio:+(skill.mean/bare.mean).toFixed(3),
    darkDelta:+(skill.dark-bare.dark).toFixed(3),
    requiredBoost:+requiredBoost.toFixed(3)};
}
// 批量审计:返回通过数与逐例结果,分母不缩水。
export function lightDoseBatch(rows){
  const results=rows.map(r=>({id:r.id,...lightDoseAudit(r)}));
  return {total:rows.length,
    pass:results.filter(r=>r.verdict==='PASS').length,results};
}
