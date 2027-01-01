// detail/density-budget @bound 细节密度预算:投影面积→档位/面数/贴图/小件数
// 病灶(versus2):skill材质3.17 vs Astra4.17,差在细节密度无预算——大面平涂、小件缺席、
// 或全场均匀密(成本爆+视觉噪)。原则(ROMA投影面积预算):细节按屏幕投影分配,不按世界面积。
// 纯函数,可node单测。screenShare=主体占屏比[0,1](pixel-assert subjectShare代理),dist=相机距离m。
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
// 档位:hero近景主体 / mid中景 / far远景剪影。阈值锚:主体>25%屏或<8m必hero。
export function detailTier({screenShare=0.1,dist=20,hero=false}={}){
  if(hero||screenShare>=0.25||dist<8)return'hero';
  if(screenShare>=0.06||dist<30)return'mid';
  return'far';}
export const TIER_BUDGET={
  // tris:单件面数上限;tex:贴图边长;parts:次级形+小件数下限;smallPerM2:表面小件密度(铆钉/瓦/叶簇)
  hero:{tris:60000,tex:512,parts:24,smallPerM2:40,detail:2},
  mid:{tris:15000,tex:256,parts:10,smallPerM2:12,detail:1},
  far:{tris:3000,tex:128,parts:3,smallPerM2:2,detail:0.35}};
// 单件预算:share越大分越多(sqrt压缩防hero吃光),dist衰减;返回可直接喂forms detail参数
export function partBudget({screenShare=0.1,dist=20,hero=false,surfaceM2=1}={}){
  const tier=detailTier({screenShare,dist,hero}),b=TIER_BUDGET[tier];
  const scale=clamp(Math.sqrt(Math.max(screenShare,0.001)/0.25),0.25,1.6)*clamp(18/Math.max(dist,4),0.4,1.5);
  return{tier,tris:Math.round(b.tris*Math.min(scale,1.25)),tex:b.tex,parts:Math.max(2,Math.round(b.parts*scale)),
    smallParts:Math.round(b.smallPerM2*surfaceM2*scale),detail:+(b.detail*clamp(scale,0.5,1.2)).toFixed(2)};}
// 全场分配:items=[{name,screenShare,dist,hero,surfaceM2}],totalTris硬顶,超顶按share权重等比压(hero保底60%)
export function allocateBudget(items,totalTris=900000){
  const rows=items.map(it=>({name:it.name,...partBudget(it)}));
  const sum=rows.reduce((s,r)=>s+r.tris,0);
  if(sum>totalTris){const k=totalTris/sum;
    for(const r of rows)r.tris=Math.round(r.tris*(r.tier==='hero'?Math.max(k,0.6):k));}
  return{rows,totalTris:rows.reduce((s,r)=>s+r.tris,0),cap:totalTris,
    verdict:rows.reduce((s,r)=>s+r.tris,0)<=totalTris*1.05?'PASS':'OVER'};}
// 密度自查:实际小件数/parts vs 预算,低于70%判密度不足(平涂预警),高于250%判噪
export function densityVerdict(actual,part){
  const ratioP=actual.parts/Math.max(1,part.parts),ratioS=(actual.smallParts??0)/Math.max(1,part.smallParts);
  const r=Math.min(ratioP,ratioS||ratioP);
  return{ratio:+r.toFixed(2),verdict:r<0.7?'SPARSE':r>2.5?'NOISY':'PASS'};}

import {seamTriangles} from './uv-pole.js';
import {gradientRatio} from './instance-gradient.js';

// 对已渲染场景采集，预算来自预先声明。无散布/UV 样本保留缺项。
export function collectDensity({groups,renderer,trisCap,scatter}) {
  let bad=0,total=0;
  const parts=groups.map(({root,name,tier,budgetParts,budgetSmall,isSmall})=>{
    if(typeof isSmall!=='function')throw Error('isSmall classifier required');
    let count=0,small=0;
    root.traverseVisible(o=>{
      if(!o.isMesh || o.material?.visible===false)return;
      const n=o.isInstancedMesh?o.count:1;
      const components=o.userData?.partCount??1;
      if(!Number.isSafeInteger(components)||components<1)throw Error('invalid partCount');
      count+=n*components;
      if(isSmall(o))small+=n*components;
      if(o.geometry?.attributes?.uv){
        const s=seamTriangles(o.geometry);
        bad+=n*s.bad;total+=n*s.total;
      }
    });
    return {name,tier,parts:count,smallParts:small,budgetParts,budgetSmall};
  });
  const result={parts,tris:renderer.info.render.triangles,trisCap};
  if(total)result.seamRatio=bad/total;
  if(scatter?.points?.length && scatter.rect?.length===2 &&
      scatter.rect.every(v=>Number.isFinite(v)&&v>0) &&
      scatter.points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z)))
    result.gradientRatio=gradientRatio(scatter.points,scatter.rect,scatter.focus).ratio;
  return result;
}
