// detail/vegetation-audit @bound（2026-12-17 改名，与 systems/vegetation-system 生成件分名） 植被:簇密度/色差/远近形态/风相位去相关
// 病灶:复制锥/梳齿剪纸/全场同绿。植被靠群体统计不靠单株精细。
export function clusterDensity(count,areaM2,kind='grass'){const d=count/areaM2;
  const T={grass:[40,400],shrub:[.5,4],tree:[.01,.2]}[kind];
  return{perM2:+d.toFixed(2),verdict:d<T[0]?'SPARSE':d>T[1]?'CARPET':'OK'};}
// 色差:株间色相抖动+-0.03/明度+-15%,全同=塑料;过大=花哨
export function colorVariation(hueJitter,lightJitter){
  return{verdict:hueJitter<.005&&lightJitter<.03?'CLONED':hueJitter>.06||lightJitter>.3?'GARISH':'OK'};}
// 远近形态:近真几何叶簇,中alpha卡,远色块剪影;切换距离按投影高(像素)不按米
export function lodTier(projPx){return projPx>220?'GEOMETRY':projPx>60?'ALPHA_CARD':'SILHOUETTE';}
// 风:相位按世界位置哈希去相关,全场同相=果冻;振幅随高^1.5(梢动根不动)
export function windSway(x,z,t,height01,wind=1){const phase=(Math.sin(x*12.9898+z*78.233)*43758.5453)%1;
  return +(Math.sin(t*1.7+phase*6.283+ x*.15)*.06*wind*Math.pow(height01,1.5)).toFixed(4);}
