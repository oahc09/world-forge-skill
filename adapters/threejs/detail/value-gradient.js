// detail/value-gradient @bound 价值梯度:前景/中景/背景亮度分层与空气透视
// 病灶:三层同亮=贴纸感(实测价值步进仅0.033未兑现,靶>=0.12)。亮度先于色相分层。
// 纯函数,可node单测。亮度为线性或感知[0,1],口径在declare写明不混用。
export function luminance(r,g,b){return 0.2126*r+0.7152*g+0.0722*b;} // 输入[0,1]线性
export function srgbLuminance(r,g,b){const f=c=>{c/=255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;};
  return luminance(f(r),f(g),f(b));}
// 三层步进:相邻层|ΔL|>=0.12才读得出纵深;<0.06贴纸;方向可正可负(逆光剪影反转须声明)
export function layerSteps(fg,mg,bg,{minStep=0.12}={}){
  const s1=Math.abs(fg-mg),s2=Math.abs(mg-bg);
  return{stepFgMg:+s1.toFixed(3),stepMgBg:+s2.toFixed(3),
    verdict:s1>=minStep&&s2>=minStep?'OK':s1<0.06||s2<0.06?'FLAT':'WEAK'};}
// 亮度直方分带:暗/中/亮三带份额,任一带>0.85=价值塌陷(全黑/洗白/中灰泥)
export function valueBands(samples){ // samples:亮度数组[0,1]
  if(!samples.length)return{verdict:'EMPTY'};
  let d=0,m=0,b=0;for(const v of samples){if(v<0.18)d++;else if(v>0.75)b++;else m++;}
  const n=samples.length,share={dark:+(d/n).toFixed(3),mid:+(m/n).toFixed(3),bright:+(b/n).toFixed(3)};
  const max=Math.max(share.dark,share.mid,share.bright);
  return{...share,verdict:max>0.85?'COLLAPSED':'OK'};}
// 空气透视:远景向雾色收敛 L(d)=mix(L0,fogL,1-exp(-density*d));对比同步衰减
export function aerialBlend(L0,fogL,dist,density=0.012){
  const k=1-Math.exp(-density*Math.max(0,dist));
  return{value:+(L0+(fogL-L0)*k).toFixed(4),fogFactor:+k.toFixed(4)};}
// 主体-背景对比:比值(亮+0.05)/(暗+0.05)>=1.6主体跳出;<1.25糊入背景
export function subjectContrast(subjectL,bgL){
  const hi=Math.max(subjectL,bgL),lo=Math.min(subjectL,bgL);
  const ratio=(hi+0.05)/(lo+0.05);
  return{ratio:+ratio.toFixed(3),verdict:ratio>=1.6?'POPS':ratio>=1.25?'READABLE':'MERGED'};}
// 价值总判
export function valueVerdict({fg,mg,bg,samples,subjectL,bgL}={}){
  const steps=layerSteps(fg,mg,bg),bands=samples?valueBands(samples):null,
        con=subjectL!=null?subjectContrast(subjectL,bgL??bg):null;
  const bad=steps.verdict==='FLAT'||bands?.verdict==='COLLAPSED'||con?.verdict==='MERGED';
  return{steps,bands,contrast:con,verdict:bad?'FAIL':'PASS'};}
