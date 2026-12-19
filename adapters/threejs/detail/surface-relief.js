// detail/surface-relief @bound 表面起伏:法线强度/频率带/texel密度标定
// 病灶:法线贴图有无不重要,强度与尺度错位才发平或发噪(v3实测无感知增益)。
// 起伏幅值相对物件尺度:微观<0.2%只进法线,中观0.2-2%法线+bump,宏观>2%须真几何
export function reliefTier(amp,objSize){const r=amp/objSize;
  return{ratio:+r.toFixed(4),tier:r<.002?'NORMAL_ONLY':r<.02?'NORMAL_BUMP':'GEOMETRY'};}
// 法线强度:随粗糙度衰减(粗面法线被散射吃掉),strength=base*(1-rough*0.6),clamp[0.2,2]
export function normalStrength(base=1,rough=.5){return +Math.min(2,Math.max(.2,base*(1-rough*.6))).toFixed(3);}
// 频率带:三带齐全(宏观形/中观结构/微观肌理)且能量递减,缺中带=塑料,微带过强=噪点
export function frequencyBands({macro,mid,micro}){const tot=macro+mid+micro||1;
  const s={macro:+(macro/tot).toFixed(2),mid:+(mid/tot).toFixed(2),micro:+(micro/tot).toFixed(2)};
  return{share:s,verdict:s.mid<.15?'NO_MID_PLASTIC':s.micro>.45?'NOISY':'OK'};}
// texel密度:全场统一(件间比<=2),否则近糊远锐穿帮;pxPerMeter=贴图边/覆盖米数
export function texelUniformity(items){const d=items.map(i=>i.tex/i.meters),r=Math.max(...d)/Math.min(...d);
  return{densities:d.map(v=>Math.round(v)),ratio:+r.toFixed(2),verdict:r<=2?'OK':'MISMATCH'};}
