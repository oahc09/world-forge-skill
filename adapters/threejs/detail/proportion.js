// detail/proportion @bound 形体比例:头身比/部件比/轮廓收分,治团块与玩偶感
// 病灶:头过大=玩偶,躯干无收分=团块,四肢等粗=胶囊堆叠。比例先于细节。
export const HEAD_UNITS={adult:[7,7.5],heroic:[7.5,8],child:[4,5],chibi:[2,3]};
export function headUnits(height,headH,kind='adult'){const u=height/headH,[lo,hi]=HEAD_UNITS[kind]||HEAD_UNITS.adult;
  return{units:+u.toFixed(2),verdict:u>=lo&&u<=hi?'OK':u<lo?'BIG_HEAD':'PIN_HEAD'};}
// 部件比:肩宽/身高~0.25,腰/肩0.65-0.8,腿/身高0.45-0.52;动物体长/肩高1.1-1.4
export function partRatios(r){const T={shoulderH:[.22,.28],waistShoulder:[.62,.82],legH:[.43,.53],bodyShoulderH:[1.05,1.45]};
  const out={};let bad=0;for(const k in r){if(!T[k])continue;const[lo,hi]=T[k],ok=r[k]>=lo&&r[k]<=hi;out[k]={v:r[k],ok};if(!ok)bad++;}
  return{parts:out,verdict:bad?'OFF':'OK'};}
// 轮廓收分:沿高度采样宽度须有峰谷(肩-腰-髋),单调或恒宽=团块/圆筒
export function silhouetteTaper(widths){if(widths.length<3)return{verdict:'TOO_FEW'};
  const mx=Math.max(...widths),mn=Math.min(...widths),cv=(mx-mn)/mx;
  let turns=0;for(let i=1;i<widths.length-1;i++)if((widths[i]-widths[i-1])*(widths[i+1]-widths[i])<0)turns++;
  return{contrast:+cv.toFixed(3),turns,verdict:cv<.12?'BLOB':turns<1?'TUBE':'SHAPED'};}
export function proportionVerdict({height,headH,kind,ratios,widths}={}){
  const h=headUnits(height,headH,kind),p=ratios?partRatios(ratios):null,s=widths?silhouetteTaper(widths):null;
  const bad=h.verdict!=='OK'||p?.verdict==='OFF'||s?.verdict==='BLOB';
  return{head:h,parts:p,silhouette:s,verdict:bad?'FAIL':'PASS'};}
