// detail/candidate-screen @bound 候选筛选:评分量表/地板维/Pareto/多样性/淘汰理由
// 病灶:单候选赌运气、自评选优、平均分选出地板维塌陷者。先定量表再生成,筛选挑上限。
// 纯函数,可node单测。candidate={id,scores:{hook,composition,light,material,motion},vec?}
export const RUBRIC={hook:0.2,composition:0.2,light:0.2,material:0.25,motion:0.15};
export function weightedScore(scores,rubric=RUBRIC){
  let s=0,w=0;for(const[k,wt]of Object.entries(rubric)){s+=(scores[k]??0)*wt;w+=wt;}
  return +(s/w).toFixed(3);}
export function floorDim(scores){
  const e=Object.entries(scores).reduce((a,b)=>b[1]<a[1]?b:a);
  return{dim:e[0],value:e[1]};}
// 筛选:先地板维门(任一维<floor淘汰或降级),再加权分排序;淘汰必给理由
export function screenCandidates(cands,{floor=3.0,rubric=RUBRIC}={}){
  const rows=cands.map(c=>({id:c.id,score:weightedScore(c.scores,rubric),
    floor:floorDim(c.scores),scores:c.scores}));
  const kept=rows.filter(r=>r.floor.value>=floor).sort((a,b)=>b.score-a.score);
  const rejected=rows.filter(r=>r.floor.value<floor)
    .map(r=>({id:r.id,reason:`地板维${r.floor.dim}=${r.floor.value}<${floor}`}));
  return{winner:kept[0]||null,ranking:kept,rejected,
    verdict:kept.length?'SELECTED':'ALL_BELOW_FLOOR'};}
// Pareto:无候选在全维>=且一维>它者为前沿;前沿外者被支配,筛选可先剔
export function paretoFront(cands){
  const dims=Object.keys(RUBRIC);
  return cands.filter(c=>!cands.some(o=>o!==c&&
    dims.every(d=>(o.scores[d]??0)>=(c.scores[d]??0))&&
    dims.some(d=>(o.scores[d]??0)>(c.scores[d]??0)))).map(c=>c.id);}
// 多样性:候选向量两两距离均值;<0.08=同质候选(换汤不换药),筛选无意义须重生成方向
export function candidateDiversity(vecs){ // vecs:数值数组数组
  if(vecs.length<2)return{verdict:'SINGLE'};
  let s=0,n=0;
  for(let i=0;i<vecs.length;i++)for(let j=i+1;j<vecs.length;j++){
    s+=Math.hypot(...vecs[i].map((v,k)=>v-vecs[j][k]))/Math.sqrt(vecs[i].length);n++;}
  const mean=s/n;
  return{meanDist:+mean.toFixed(4),verdict:mean<0.08?'HOMOGENEOUS':mean<0.18?'LOW':'DIVERSE'};}
// 筛选增益诚实账:胜者-候选均值=筛选增益,不冒充整体变强(均值即协议水平)
export function screeningGain(cands){
  const scores=cands.map(c=>weightedScore(c.scores));
  if (!scores.length) return { mean: null, best: null, gain: null };
  const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  const best = screenCandidates(cands).winner?.score ?? null;
  return { mean: +mean.toFixed(3), best, gain: best == null ? null : +(best - mean).toFixed(3) };
}
