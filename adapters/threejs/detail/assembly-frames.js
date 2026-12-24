// detail/assembly-frames @exact — 命名坐标系/可执行关节/构造标签/就座纯核
// (spec/sand3d-mechanisms; Sandflow-ai/sand3d Apache-2.0 只读学机制原创重写,
//  不依赖 bpy/Blender, 不复制代码/预设/语料)
const fin=(v,n)=>{if(!Number.isFinite(v))throw new RangeError(n+' 非有限');return v};
const vec=(v,n)=>{if(!Array.isArray(v)||v.length!==3)throw new RangeError(n+' 须三维');return v.map((x,i)=>fin(x,n+'['+i+']'))};
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>Math.hypot(...a);
const unit=(a,n)=>{const l=norm(a);if(!(l>1e-12))throw new RangeError(n+' 零向量');return a.map(x=>x/l)};

// 1) Frame: 原点+正交右手基; 命名取点代替手算坐标
export function makeFrame(origin=[0,0,0],xAxis=[1,0,0],zAxis=[0,0,1]){
  const o=vec(origin,'origin'),z=unit(vec(zAxis,'zAxis'),'zAxis');
  let x=vec(xAxis,'xAxis');const d=dot(x,z);x=unit(x.map((v,i)=>v-d*z[i]),'xAxis⊥z');
  const y=cross(z,x);return{origin:o,x,y,z};}
export function framePoint(f,local){const p=vec(local,'local');
  return [0,1,2].map(i=>f.origin[i]+p[0]*f.x[i]+p[1]*f.y[i]+p[2]*f.z[i]);}
export function frameLocal(f,world){const w=vec(world,'world'),d=w.map((v,i)=>v-f.origin[i]);
  return [dot(d,f.x),dot(d,f.y),dot(d,f.z)];}
// bbox 方向名: "+X-Y"棱中点 "+X-Y+Z"角 "top/bottom/+X"面心; 未知名抛错不猜
export function bboxAnchor(min,max,name){
  const a=vec(min,'min'),b=vec(max,'max');
  for(let i=0;i<3;i++)if(b[i]<a[i])throw new RangeError('bbox min>max');
  const mid=a.map((v,i)=>(v+b[i])/2);
  const named={top:[mid[0],mid[1],b[2]],bottom:[mid[0],mid[1],a[2]],center:mid};
  if(named[name])return named[name];
  if(typeof name!=='string'||!name)throw new RangeError('锚名空');
  const toks=name.match(/[+-][XYZ]/g);
  if(!toks||toks.join('')!==name)throw new RangeError('锚名非法:'+name);
  const p=[...mid],seen=new Set();
  for(const t of toks){const ax='XYZ'.indexOf(t[1]);if(seen.has(ax))throw new RangeError('锚轴重复');seen.add(ax);
    p[ax]=t[0]==='+'?b[ax]:a[ax];}
  return p;}
// at: 只给的轴才动, 未给轴保留现值 (保留语义显式)
export function atKeep(current,patch){
  const c=vec(current,'current'),out=[...c];
  for(const [k,i] of [['x',0],['y',1],['z',2]])
    if(patch&&patch[k]!==undefined)out[i]=fin(patch[k],'at.'+k);
  return out;}

// 2) 可执行关节: 声明不移动, pose 求解+限位; follows/ratio 耦合
export function makeJoint(type,axis=[0,0,1],limits=null){
  if(!['revolute','continuous','prismatic','free'].includes(type))throw new RangeError('关节型非法');
  if(type!=='free'&&limits){fin(limits[0],'lo');fin(limits[1],'hi');
    if(limits[0]>limits[1])throw new RangeError('限位反');}
  return{type,axis:unit(vec(axis,'axis'),'axis'),limits:type==='continuous'||type==='free'?null:limits};}
export function poseJoint(j,value){
  fin(value,'pose');
  if(j.limits&&(value<j.limits[0]||value>j.limits[1]))
    throw new RangeError('pose 越限位 ['+j.limits+']:'+value); // 越界报错不钳制冒充
  if(j.type==='prismatic')return{translate:j.axis.map(a=>a*value),rotate:null};
  if(j.type==='free')return{translate:[0,0,0],rotate:null};
  const th=j.type==='continuous'?((value%(2*Math.PI))+2*Math.PI)%(2*Math.PI):value;
  return{translate:[0,0,0],rotate:{axis:[...j.axis],angle:th}};}
// 耦合: driven = ratio*driver + offset (丝杠 ratio=pitch/2π); 双关节复合按序
export function coupledPose(driver,ratio,offset=0){fin(driver,'driver');fin(ratio,'ratio');fin(offset,'offset');
  return ratio*driver+offset;}
export function auditJointSweep(j,values){ // 扫掠审计: 任一越限即报, 不静默钳
  const bad=values.filter(v=>j.limits&&(v<j.limits[0]||v>j.limits[1]));
  return{ok:bad.length===0,violations:bad};}

// 3) 构造坐标标签 u 存活规则: copy/merge/变形存活, 布尔/field/blend 丢弃明说
const KEEP=new Set(['copy','merge','deform','join-parametric']);
const DROP=new Set(['boolean','field','blend','remesh']);
export function labelSurvival(op){
  if(KEEP.has(op))return{survives:true,missingFill:op==='merge'?'NaN':null,note:'u 随操作存活'};
  if(DROP.has(op))return{survives:false,missingFill:null,note:'u 丢弃, 须明说不得假装仍有'};
  throw new RangeError('未知操作:'+op);}
export function mergeLabels(a,b){ // 缺失填 NaN 不填 0 冒充起点
  const n=Math.max(a.length,b.length),out=[];
  for(let i=0;i<n;i++)out.push(i<a.length?a[i]:NaN);return out;}

// 4) 静态就座: lay 贴面保留高度 / snap 最近点 / fill 液面下体积账
export function layOnSurface(point,surfaceZ,keepHeight){
  const p=vec(point,'point');fin(surfaceZ,'surfaceZ');fin(keepHeight,'keepHeight');
  if(keepHeight<0)throw new RangeError('保留高度负');
  return[p[0],p[1],surfaceZ+keepHeight];}
export function snapNearest(point,candidates,maxDist){
  const p=vec(point,'point');fin(maxDist,'maxDist');
  let best=null,bd=Infinity;
  candidates.forEach((c,i)=>{const q=vec(c,'cand');const d=norm(q.map((v,k)=>v-p[k]));
    if(d<bd){bd=d;best={index:i,point:q,distance:d};}});
  if(!best||bd>maxDist)return{snapped:false,reason:'超吸附半径不硬吸'};
  return{snapped:true,...best};}
export function fillLedger(cavityVolume,levelFraction,clearanceOk){
  fin(cavityVolume,'volume');fin(levelFraction,'level');
  if(cavityVolume<0||levelFraction<0||levelFraction>1)throw new RangeError('fill 域外');
  if(!clearanceOk)return{filled:0,fallback:true,note:'clearance 校验失败回退不填'};
  return{filled:cavityVolume*levelFraction,fallback:false,
    note:'静态几何: 无流动/弯月面/困气, 不冒充流体'};}

// 5) 逐动词分辨率/预算契约 + 介质可观察声明
export function stepContract(step,budgetFaces,estimatedFaces){
  if(step!==null&&step!==0&&!(step>0))throw new RangeError('step 三档: null自动/正数步长/0最细');
  fin(budgetFaces,'budget');fin(estimatedFaces,'estimated');
  return{ok:estimatedFaces<=budgetFaces,mode:step===null?'auto':step===0?'finest':'fixed',
    over:Math.max(0,estimatedFaces-budgetFaces)};}
export function mediumDeclare(absorbDistance,scatterMfp,volume,area){
  fin(absorbDistance,'absorb');fin(scatterMfp,'scatter');fin(volume,'volume');fin(area,'area');
  if(absorbDistance<=0||scatterMfp<=0||volume<0||area<=0)throw new RangeError('介质域外');
  return{thicknessEstimate:2*volume/area, // 2V/A 自动估厚
    note:'absorb 以可观察距离声明, scatter 以平均自由程声明; 导出无标准时降级须明说'};}
