// detail/building-parts @bound 建筑构件:完整性清单/开洞比/屋面/重复变体
// 病灶:建筑扁平贴纸=缺构件层级(基座/墙身/檐口/屋面/开洞进深)。
export const PARTS=['plinth','wall','cornice','roof','ridge','openings','sill','gutter','door','chimney'];
export function completeness(present){const miss=PARTS.filter(p=>!present.includes(p));
  return{have:PARTS.length-miss.length,of:PARTS.length,missing:miss,
    verdict:miss.length===0?'COMPLETE':miss.length<=3?'THIN':'FLAT'};}
// 开洞比:窗墙比住宅.15-.35,商业.4-.7;0=碉堡,>.8=玻璃盒须声明
export function openingRatio(winArea,wallArea,kind='house'){const r=winArea/wallArea;
  const[lo,hi]=kind==='shop'?[.4,.7]:[.15,.35];
  return{ratio:+r.toFixed(3),verdict:r<lo?'BUNKER':r>hi?'GLASSBOX':'OK'};}
// 屋面坡度:瓦25-45deg,雪区>=35,平顶须女儿墙+排水声明
export function roofPitch(deg,snow=false){return{deg,verdict:deg===0?'FLAT_DECLARE':deg<20?'TOO_SHALLOW':snow&&deg<35?'SNOW_LOAD':'OK'};}
// 重复变体:同排建筑至少3个变体轴(高/色/屋型/开洞),全同=复制粘贴街
export function streetVariation(buildings){const axes=['h','color','roof','openings'];
  const varied=axes.filter(a=>new Set(buildings.map(b=>b[a])).size>1);
  return{variedAxes:varied,verdict:varied.length>=3?'OK':'COPY_PASTE'};}
