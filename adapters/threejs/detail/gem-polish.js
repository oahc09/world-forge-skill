// detail/gem-polish @exact — 原石研磨场/过磨损伤/光学家族纯核
// (spec/gem-polish-mechanisms; frontiergames.jp/games/hitotsubu 公开页与
//  介绍文只读提炼, 原创实现, 未运行未复制; 宝石本体材质见 catalog gem 类)
const fin=(v,n)=>{if(!Number.isFinite(v))throw new RangeError(n+' 非有限');return v};
const clamp01=v=>Math.min(1,Math.max(0,v));
const norm3=v=>{const l=Math.hypot(v[0],v[1],v[2]);if(!(l>0))throw new RangeError('零向量');
  return [v[0]/l,v[1]/l,v[2]/l]};

// 1) 研磨场: 每采样点四账 crust皮/haze雾/damage永久云/grit可洗粉尘
//    dirs 为物体空间单位方向(旋转石头不改账), weights 为面积权重
export function makePolishField(dirs,weights){
  if(!dirs.length||dirs.length!==weights.length)throw new RangeError('dirs/weights');
  const n=dirs.length;
  return {dirs:dirs.map(norm3),weights:weights.map(w=>{fin(w,'w');if(w<0)throw new RangeError('w');return w}),
    crust:new Float64Array(n).fill(1),haze:new Float64Array(n).fill(1),
    damage:new Float64Array(n),grit:new Float64Array(n),heat:new Float64Array(n)}}
export const pointShine=(f,i,{rinsed=false}={})=>{ // 乘法账: 任一账未清辉光都封顶
  const grit=rinsed?0:f.grit[i];
  return (1-f.crust[i])*(1-f.haze[i])*(1-f.damage[i])*(1-grit)};
// 笔刷一笔: center 物体空间方向, radiusRad 角半径, tool rough|fine
// rough 去皮快但雾有地板(粗磨痕); fine 去雾但被皮挡(皮未去细磨无效)
// 久磨同处 heat 累积: 过 warn 预警, 过 damageAt 永久云(只增不减); 未刷处 heat 衰减
export function polishStroke(f,{center,radiusRad,tool,dt=1,pressure=1,
    roughRate=0.9,fineRate=0.7,hazeFloor=0.35,warnAt=2.5,damageAt=4,heatRate=1,coolRate=0.5}={}){
  const c=norm3(center); fin(radiusRad,'radius'); fin(dt,'dt');
  if(!(radiusRad>0&&radiusRad<=Math.PI))throw new RangeError('radius 域');
  if(!(dt>0&&pressure>0))throw new RangeError('dt/pressure');
  if(tool!=='rough'&&tool!=='fine')throw new RangeError('tool');
  if(!(warnAt>0&&damageAt>warnAt))throw new RangeError('heat 阈值序');
  let warned=0,damaged=0,touched=0;
  for(let i=0;i<f.dirs.length;i++){
    const d=f.dirs[i],cos=Math.min(1,Math.max(-1,d[0]*c[0]+d[1]*c[1]+d[2]*c[2]));
    const ang=Math.acos(cos),t=ang/radiusRad;
    if(t>=1){f.heat[i]=Math.max(0,f.heat[i]-coolRate*dt);continue}
    touched++;
    const fall=(1-t*t)*(1-t*t),dose=fall*dt*pressure; // 中心强边缘弱
    if(tool==='rough'){
      f.crust[i]=clamp01(f.crust[i]-roughRate*dose);
      f.haze[i]=Math.max(hazeFloor*(1-f.crust[i]),f.haze[i]-fineRate*0.25*dose*(1-f.crust[i]));
    }else{
      const gate=1-f.crust[i]; // 皮还在, 细磨磨的是皮不是石
      f.haze[i]=clamp01(f.haze[i]-fineRate*dose*gate);
      f.crust[i]=clamp01(f.crust[i]-roughRate*0.01*dose);
    }
    f.grit[i]=clamp01(f.grit[i]+0.3*dose);
    f.heat[i]+=heatRate*dose;
    if(f.heat[i]>=warnAt)warned++;
    if(f.heat[i]>=damageAt){const before=f.damage[i];
      f.damage[i]=clamp01(f.damage[i]+(f.heat[i]-damageAt+1)*0.2*dose);
      if(f.damage[i]>before)damaged++}
  }
  return {touched,warned,damaged}}
export function rinse(f){f.grit.fill(0);return f} // 水洗只清粉尘, 不清雾不修云
export function appraise(f){ // 鉴定双账分开报: 辉光与过磨损失不合并成一个分
  let wsum=0,shine=0,loss=0,covered=0;
  for(let i=0;i<f.dirs.length;i++){const w=f.weights[i];wsum+=w;
    const s=pointShine(f,i,{rinsed:true});shine+=w*s;loss+=w*f.damage[i];
    if(s>=0.9)covered+=w}
  if(!(wsum>0))throw new RangeError('weights 全零');
  return {shine:shine/wsum,overPolishLoss:loss/wsum,coverage:covered/wsum}}
// 2) 引导: 找未磨区加权质心方向, 给出把它转到视线前的轴角(物体空间)
export function guideToCloudy(f,{viewDir=[0,0,1]}={}){
  const v=norm3(viewDir);let cx=0,cy=0,cz=0,def=0;
  for(let i=0;i<f.dirs.length;i++){const w=f.weights[i]*(1-pointShine(f,i,{rinsed:true}));
    cx+=w*f.dirs[i][0];cy+=w*f.dirs[i][1];cz+=w*f.dirs[i][2];def+=w}
  const mag=Math.hypot(cx,cy,cz);
  if(def===0||mag<1e-9)return {needed:false,deficit:0}; // 全亮或均匀未磨: 无方向可指
  const target=[cx/mag,cy/mag,cz/mag];
  const cos=Math.min(1,Math.max(-1,target[0]*v[0]+target[1]*v[1]+target[2]*v[2]));
  let axis=[target[1]*v[2]-target[2]*v[1],target[2]*v[0]-target[0]*v[2],target[0]*v[1]-target[1]*v[0]];
  const al=Math.hypot(...axis);
  axis=al<1e-9?[1,0,0]:axis.map(x=>x/al); // 正对/正背退化轴
  return {needed:cos<0.999,target,axis,angleRad:Math.acos(cos),concentration:mag/def}}
// 3) 光学家族着色核(0..1 强度, 宿主乘家族色; 本体折射/火彩见 transparent-media)
// 星光 asterism: 针状包裹体三向, 光带过中心成 6 射(rays=3)或 4 射(rays=2)
export function asterism(dir,lightDir,{rays=3,sharpness=24}={}){
  const d=norm3(dir),l=norm3(lightDir);
  const h=norm3([d[0]+l[0],d[1]+l[1],d[2]+l[2]]); // 半角方向
  const phi=Math.atan2(h[1],h[0]);
  const band=Math.pow(Math.abs(Math.cos(rays*phi)),sharpness);
  const dome=Math.pow(Math.max(0,h[2]),2); // 凸面穹顶才聚星
  return clamp01(band*dome)}
// 猫眼 chatoyancy: 单条光带, 带位随视角横移(bandPos 由宿主按视角给)
export const catEye=(u,bandPos,width=0.08)=>{fin(u,'u');fin(bandPos,'band');
  if(!(width>0))throw new RangeError('width');
  const t=(u-bandPos)/width;return Math.exp(-t*t)};
// 欧泊变彩 play-of-color: 色片格哈希选相位, 视角扫过时各片轮流亮(非贴图)
export function opalPlay(cellId,viewAngleRad){
  if(!Number.isInteger(cellId))throw new RangeError('cellId');
  let x=(cellId*2654435761)>>>0;x^=x>>13;x=(x*1274126177)>>>0;x^=x>>16;
  const phase=(x/4294967296)*Math.PI*2;
  return clamp01(0.5+0.5*Math.cos(viewAngleRad*3+phase))}
// 条纹 banding(菱锰矿/玛瑙): 沿轴正弦带, 锐度控带边
export const bandPattern=(axialPos,freq=6,sharpness=1)=>{
  fin(axialPos,'pos');if(!(freq>0&&sharpness>0))throw new RangeError('freq/sharp');
  const s=0.5+0.5*Math.sin(axialPos*freq*Math.PI*2);
  return clamp01(Math.pow(s,sharpness))};
// 4) 图鉴/宝石箱账: 图鉴按种收集(重复只计数), 宝石箱容量+锁定防挤出
export function makeCollection({atlasSize=72,boxCapacity=24}={}){
  if(!(atlasSize>0&&boxCapacity>0))throw new RangeError('capacity');
  return {atlasSize,boxCapacity,seen:new Map(),box:[]}}
export function collect(c,speciesId,{lock=false}={}){
  const fresh=!c.seen.has(speciesId);
  c.seen.set(speciesId,(c.seen.get(speciesId)||0)+1);
  let evicted=null;
  if(c.box.length>=c.boxCapacity){
    const idx=c.box.findIndex(s=>!s.locked);
    if(idx<0)return {fresh,kept:false,evicted:null}; // 全锁定: 新石不入箱不挤旧
    evicted=c.box.splice(idx,1)[0].speciesId}
  c.box.push({speciesId,locked:!!lock});
  return {fresh,kept:true,evicted}}
export const atlasProgress=c=>({found:c.seen.size,total:c.atlasSize,
  fraction:c.seen.size/c.atlasSize});
