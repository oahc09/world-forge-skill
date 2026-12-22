// detail/water-style @bound 水体风格化路由/湿面三态/雨涟漪/闪光斜率统计
// 病灶:风格化水无量化规则、湿边只有经验压暗、雨环无定量、闪光粗糙度手填。
// 原理:物理量不变呈现量化(深度吸收→色带);孔隙率压暗+积水F0切水;环波包进法线;
// Cox-Munk斜率方差随风速。参数 tuned/estimated 起始,见 spec/water-rendering.md §20。
//
// 细化(2026-12-22 深挖):原理/边界/失败模式——
// · 色带量化 absorb=1 旧版 value=1.125 越界(band clamp 了 value 没
//   clamp)——深水色带值超 1 进调色板插值会过曝。bands 非正整数抛错。
// · 湿面旧版三处跳变:darken 在 w=0.15 由 1 跳 0.657(孔隙1)、
//   roughOut 在 0.35 由 0.9 跳 0.45、0.75 跳 0.06——wetness 场空间
//   渐变时跳变=等值线硬边(湿痕轮廓线)。现 darken/roughOut/
//   normalFlatten/f0 全部按锚点分段线性连续,state 标签仍分段
//   (标签供 declare/分支,数值供着色,两者分账)。
// · 孔隙率由粗糙度推是 estimated 代理:光滑石材(rough 0.3)孔隙0
//   不压暗但积水仍切 F0/粗糙——压暗与积水反射是两条账,不可互相替代。
// · Cox-Munk 旧版只用顺风分量 σu²=3.16e-3·U 且 aniso 恒 1.5:
//   实测分量式 σu²=0.00316U、σc²=0.003+0.00192U(measured,
//   12.5m 风速口径),aniso=√(σu²/σc²) 随风速 1.0→1.3 增长,
//   低风速截距使 alpha 不为 0(旧版无风=完美镜面,闪光路退化成线)。
//   alpha=√σu²·1.4 的 1.4 是 tuned 映射(斜率→GGX alpha),非推导。
// · 雨环密度是主视角可见环起始带(tuned),与分辨率/水面占幅相关:
//   换机位须按水面像素面积缩放,不可把 120 当世界常数。
// · waterDeclare 旧版只查 6 键且空对象/任意字符串 PASS,与 spec
//   §20 字段表不符。现全表+嵌套字段+sigma>0 机械查。
const finite=(v,name)=>{if(!Number.isFinite(v))throw new TypeError(`${name} must be finite, got ${v}`);return v;};
const clamp01=v=>Math.min(1,Math.max(0,v));
export function bandQuantize(absorb,bands=4){ // absorb=1-exp(-σL)∈[0,1] → 色带索引
  finite(absorb,'absorb');
  if(!Number.isInteger(bands)||bands<1)throw new RangeError(`bands must be integer>=1, got ${bands}`);
  const band=Math.min(bands-1,Math.floor(clamp01(absorb)*bands));
  return{band,value:(band+0.5)/bands};} // value 由 band 导出,恒∈(0,1)
export function foamLine(depthM,t,{freq=2.2,speed=null}={}){ // 行进泡沫线,限浅水带
  finite(depthM,'depthM');finite(t,'t');finite(freq,'freq');
  if(freq<0)throw new RangeError(`freq must be >=0, got ${freq}`); // 负频泡沫线反向行进无义
  if(depthM<0)return{on:false,reason:'dry'}; // 负深度=干岸,旧版当浅水出泡沫
  if(depthM>0.6)return{on:false,reason:'too-deep'};
  const v=speed??Math.sqrt(9.8*Math.max(depthM,0.05)); // 浅水相速量级 derived
  finite(v,'speed');if(v<0)throw new RangeError(`speed must be >=0, got ${v}`);
  const ph=((freq*depthM-v*t)%1+1)%1;
  return{on:ph<0.18,phase:+ph.toFixed(3),speed:+v.toFixed(2)};
}
// 分段线性锚点插值:数值连续,state 标签分段(见头注分账)
const ramp=(w,pts)=>{if(w<=pts[0][0])return pts[0][1];
  for(let i=1;i<pts.length;i++)if(w<=pts[i][0]){
    const[x0,y0]=pts[i-1],[x1,y1]=pts[i];return y0+(y1-y0)*(w-x0)/(x1-x0);}
  return pts[pts.length-1][1];};
export function wetState(wetness,roughness=0.8){ // dry/damp/film/puddle 三态分段
  finite(wetness,'wetness');finite(roughness,'roughness');
  const rough=clamp01(roughness);
  const porosity=clamp01((rough-0.5)/0.4);
  const w=clamp01(wetness);
  const state=w<0.15?'dry':w<0.35?'damp':w<0.75?'film':'puddle';
  // 全湿压暗目标 lerp(1,0.2,porosity)(estimated),0.15→0.35 连续爬升
  const darken=ramp(w,[[0.15,1],[0.35,1-0.8*porosity]]);
  const filmRough=Math.max(0.15,rough*0.5);
  const roughOut=ramp(w,[[0.15,rough],[0.35,filmRough],[0.75,0.06]]);
  const normalFlatten=ramp(w,[[0.15,0],[0.35,0.5],[0.75,1]]);
  // f0:film 起水膜反射渐入,puddle 全切水 F0=0.02;dry/damp 为 null
  // 表示"不覆盖基材 F0",与数值 0(无反射)语义不同,不可混用。
  const f0=w<0.35?null:+(0.02*ramp(w,[[0.35,0],[0.75,1]])).toFixed(4);
  return{state,porosity:+porosity.toFixed(3),darken:+darken.toFixed(3),
    roughOut:+roughOut.toFixed(3),f0,normalFlatten:+normalFlatten.toFixed(3)};
}
export function rainRingDensity(rate){ // rate 0..1 → 主视角可见环数起始带(tuned)
  finite(rate,'rate');
  const r=clamp01(rate);
  return{rings:Math.round(120*r),ringSpeed:0.55,life:1.0,wavelength:0.04,
    longWaveGain:+(1-0.5*r).toFixed(3)}; // 重雨长波法线抑制、水面转哑光
}
export function coxMunkRoughness(windMs){ // Cox-Munk 斜率方差分量式(measured,12.5m口径)
  finite(windMs,'windMs');
  if(windMs<0)throw new RangeError(`windMs must be >=0, got ${windMs}`); // 旧版静默钳 0 掩盖符号错误
  const U=windMs;
  const varUp=3.16e-3*U;              // 顺风分量
  const varCross=0.003+1.92e-3*U;     // 横风分量(含低风速截距)
  return{slopeVar:+varUp.toFixed(5),slopeVarCross:+varCross.toFixed(5),
    slopeVarTotal:+(varUp+varCross).toFixed(5),
    alpha:+Math.min(0.6,Math.sqrt(varUp+0.003)*1.4).toFixed(3), // 1.4 tuned 映射;+截距防无风镜面退化
    aniso:+(Math.sqrt(varUp/Math.max(varCross,1e-9))||1).toFixed(3)}; // 顺/横比随风速增长
}
export function waterDeclareVerdict(w={}){
  // 字段须真声明:旧版 type:1 等任意真值全 PASS、perturbCap/sigma=Inf PASS。
  const missing=[],str=v=>typeof v==='string'&&v.length>0;
  const src=v=>str(v)||(Array.isArray(v)&&v.length>0&&v.every(str));
  if(!w||typeof w!=='object')w={};
  for(const k of['type','style','heightField','interaction','flow','rain','glitter'])
    if(!str(w[k]))missing.push(k);
  if(!src(w.reflection?.sources)
    ||!(Number.isFinite(w.reflection?.perturbCap)&&w.reflection.perturbCap>0))
    missing.push('reflection{sources,perturbCap>0}');
  if(!(Number.isFinite(w.caustics?.level)&&w.caustics.level>=0)
    ||typeof w.caustics?.syncWithWaves!=='boolean')
    missing.push('caustics{level,syncWithWaves}');
  if(!src(w.foam?.sources)||w.foam?.history==null||w.foam.history==='')
    missing.push('foam{sources,history}');
  if(w.camera?.waterline==null||w.camera.waterline==='')missing.push('camera{waterline}');
  if(!(Number.isFinite(w.sigma)&&w.sigma>0))missing.push('sigma>0(吸收系数,色带/深度色来源)');
  return{missing,verdict:missing.length?'FAIL':'PASS'};
}
