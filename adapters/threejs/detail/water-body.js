// detail/water-body @bound 水体:菲涅尔/深度衰减/波谱/泡沫阈值
// 病灶:水面平涂蓝=无视角反射变化+无深度色。两公式治大半。
export function fresnel(cosTheta,f0=.02){const c=Math.min(1,Math.max(0,cosTheta));
  return +(f0+(1-f0)*Math.pow(1-c,5)).toFixed(4);} // 水f0~0.02,掠射趋1
// Beer衰减:透射色随深度指数衰减,红光先被吸收(深水偏青)
export function depthColor(depth,sigma=[2.5,.8,.35]){ // sigma R/G/B 每米
  return sigma.map(s=>+Math.exp(-s*Math.max(0,depth)).toFixed(4));}
// 波谱:三带波长/振幅/速度,速度由色散 v=sqrt(g/k) 不许手填不一致
export function waveBands(){return[8,2.5,.7].map((len,i)=>{const k=2*Math.PI/len;
  return{len,amp:[.06,.025,.008][i],speed:+Math.sqrt(9.81/k).toFixed(2),k:+k.toFixed(3)};});}
// 泡沫:波峰曲率/岸线距离双阈值,泡沫覆盖5-20%为宜,满屏白=牛奶
export function foamCheck(coverage){return{coverage,verdict:coverage<.02?'NO_FOAM':coverage>.25?'MILKY':'OK'};}
// 水面粗糙度:静水.05-.15,风浪.2-.35;与法线强度联动见surface-relief
export function waterRoughness(windMs){return +Math.min(.4,.05+windMs*.03).toFixed(3);}
