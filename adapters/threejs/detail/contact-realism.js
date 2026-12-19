// detail/contact-realism @bound 接触真实:间隙/穿插/接触影/支撑点
// 病灶:物件发飘=接触处无压暗+微间隙;穿插=负间隙。接触是真实感最便宜的一档。
export function contactGap(gapM,scale=1){const g=gapM/scale;
  return{gap:+gapM.toFixed(4),verdict:g<-0.005?'PENETRATE':g>0.01?'FLOATING':'CONTACT'};}
// 接触影:半径随离地高扩散,强度随高衰减;贴地最浓最锐
export function contactShadow(height,radius=.5){const spread=radius*(1+height*2.5);
  const strength=Math.max(0,.85/(1+height*6));
  return{radius:+spread.toFixed(3),strength:+strength.toFixed(3),softness:+(height*2.5).toFixed(2)};}
// 支撑:静态物件支撑点>=3且重心投影在支撑多边形内(凸包判定简化:重心在点集bbox内缩10%)
export function supportCheck(points,com){if(points.length<3)return{verdict:'UNSTABLE',n:points.length};
  const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
  const mx=(Math.max(...xs)-Math.min(...xs))*.1,mz=(Math.max(...zs)-Math.min(...zs))*.1;
  const inside=com[0]>Math.min(...xs)+mx&&com[0]<Math.max(...xs)-mx&&com[1]>Math.min(...zs)+mz&&com[1]<Math.max(...zs)-mz;
  return{n:points.length,verdict:inside?'STABLE':'TIP'};}
// 湿润/积尘接触带:贴地0.1-0.3m压暗+粗糙度变化,治墙根/石基发飘
export function groundBand(y,bandH=.25){const k=Math.max(0,1-y/bandH);
  return{darken:+(k*.35).toFixed(3),roughDelta:+(k*.2).toFixed(3)};}
