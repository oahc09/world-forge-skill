// detail/person-pose @bound 人物姿态:关节限位/重心/对立式/视线
// 病灶:人物锥袍站桩=无重心转移+关节全直+视线无目标。
export const JOINT_LIMITS={elbow:[0,145],knee:[0,135],shoulder:[-60,180],hip:[-30,120],neck:[-70,70],ankle:[-20,45]};
export function jointCheck(angles){const bad=[];
  for(const k in angles){const L=JOINT_LIMITS[k];if(L&&(angles[k]<L[0]||angles[k]>L[1]))bad.push(k);}
  return{violations:bad,verdict:bad.length?'BROKEN':'OK'};}
// 对立式:髋倾与肩倾反号且幅值2-8deg,全0=站桩,过大=扭曲
export function contrapposto(hipTilt,shoulderTilt){const opp=Math.sign(hipTilt)!==Math.sign(shoulderTilt);
  const m=Math.max(Math.abs(hipTilt),Math.abs(shoulderTilt));
  return{verdict:m<1?'STIFF':!opp?'LEANING':m>10?'TWISTED':'ALIVE'};}
// 重心:投影须在双脚支撑区内,行走单脚期允许偏移<=脚长
export function comCheck(comX,footL,footR,walking=false){const lo=Math.min(footL,footR),hi=Math.max(footL,footR);
  const slack=walking?.25:0;return{verdict:comX>=lo-slack&&comX<=hi+slack?'BALANCED':'FALLING'};}
// 视线:头朝向与注视目标夹角<=25deg(眼球补偿),无目标声明放空
export function gaze(headDeg,targetDeg){let d=Math.abs(headDeg-targetDeg)%360;if(d>180)d=360-d;
  return{offset:+d.toFixed(1),verdict:d<=25?'LOCKED':'LOST'};}
