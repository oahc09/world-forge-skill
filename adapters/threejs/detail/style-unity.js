// detail/style-unity @bound 风格统一:风格向量距离/语言混搭检测/全场一致性
// 病灶:卡通平滑形体+写实PBR材质语言不统一(反模式)。recipe先行,全场景一种语言。
// 风格向量维度[0,1]:realism写实度/ saturation饱和/ edgeHard描边硬度/ detailDensity细节密度/
//   roughnessMean粗糙均值/ contrast对比。纯函数,可node单测。
export const STYLE_AXES=['realism','saturation','edgeHard','detailDensity','roughnessMean','contrast'];
export const STYLE_PRESETS={
  toon:{realism:0.15,saturation:0.75,edgeHard:0.9,detailDensity:0.35,roughnessMean:0.85,contrast:0.6},
  stylized3d:{realism:0.5,saturation:0.6,edgeHard:0.3,detailDensity:0.6,roughnessMean:0.6,contrast:0.55},
  realistic:{realism:0.9,saturation:0.45,edgeHard:0.05,detailDensity:0.85,roughnessMean:0.45,contrast:0.5},
  lowpoly:{realism:0.25,saturation:0.65,edgeHard:0.5,detailDensity:0.25,roughnessMean:0.8,contrast:0.5},
  ink:{realism:0.2,saturation:0.25,edgeHard:0.95,detailDensity:0.5,roughnessMean:0.9,contrast:0.85}};
// 向量距离(归一化RMS);<=0.12同语言,>0.28混搭
export function styleDistance(a,b){
  let s=0;for(const k of STYLE_AXES)s+=((a[k]??0.5)-(b[k]??0.5))**2;
  return +Math.sqrt(s/STYLE_AXES.length).toFixed(4);}
// 单件归属:最近预设+距离;距全部预设>0.28=无主语言(临场发明)
export function classifyStyle(vec){
  let best=null,bd=1e9;
  for(const[name,p]of Object.entries(STYLE_PRESETS)){const d=styleDistance(vec,p);if(d<bd){bd=d;best=name;}}
  return{preset:best,distance:bd,verdict:bd<=0.12?'ON_LANGUAGE':bd<=0.28?'NEAR':'ORPHAN'};}
// 全场一致性:各件向量到场景目标向量的最大距离;一件混搭即FAIL(不取平均)
export function unityVerdict(parts,target){ // parts:[{name,vec}]
  const rows=parts.map(p=>({name:p.name,distance:styleDistance(p.vec,target)}));
  const max=Math.max(...rows.map(r=>r.distance),0);
  const offenders=rows.filter(r=>r.distance>0.28).map(r=>r.name);
  return{maxDistance:+max.toFixed(4),offenders,
    verdict:offenders.length?'MIXED_LANGUAGE':max>0.18?'DRIFTING':'UNIFIED'};}
// 混搭典型对:形体语言 vs 材质语言 realism差>0.45 必判混搭(卡通形+写实材)
export function formMaterialClash(formVec,matVec){
  const d=Math.abs((formVec.realism??0.5)-(matVec.realism??0.5));
  return{realismGap:+d.toFixed(3),verdict:d>0.45?'CLASH':d>0.3?'TENSE':'OK'};}
