// detail/assembly-frames @exact — 命名坐标系/可执行关节/构造标签/就座纯核
// (spec/sand3d-mechanisms; Sandflow-ai/sand3d Apache-2.0 只读学机制原创重写,
//  不依赖 bpy/Blender, 不复制代码/预设/语料)
const fin=(v,n)=>{if(!Number.isFinite(v))throw new RangeError(n+' 非有限');return v};
const vec=(v,n)=>{if(!Array.isArray(v)||v.length!==3)throw new RangeError(n+' 须三维');return Array.from(v,(x,i)=>fin(x,n+'['+i+']'))};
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
  if(Object.hasOwn(named,name))return named[name];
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

// 6) 刚性层级装配 (spec/structure-generation §1)。预算只报超量，不删身份件。
export const ASSEMBLY_LEVELS=Object.freeze(['primary','secondary','tertiary']);
export function levelBudget(nodes,budget={}){
  const counts=Object.fromEntries(ASSEMBLY_LEVELS.map(level=>[level,0]));
  for(const {level} of nodes){
    if(!ASSEMBLY_LEVELS.includes(level))throw new RangeError('未知层级:'+level);
    counts[level]++;
  }
  const overBudget={};
  for(const [level,limit] of Object.entries(budget)){
    if(!ASSEMBLY_LEVELS.includes(level)||!Number.isSafeInteger(limit)||limit<0)
      throw new RangeError('层级预算非法:'+level);
    if(counts[level]>limit)overBudget[level]=counts[level]-limit;
  }
  return{counts,overBudget};
}

function localAnchor(size,name){
  const ratio=typeof name==='string'?bboxAnchor([-.5,-.5,-.5],[.5,.5,.5],name):vec(name,'anchor');
  return ratio.map((r,i)=>r*size[i]);
}

// 先在父基中绕局部轴旋转，再以子锚点对齐父锚点；尺寸倍率沿局部轴，不引入剪切。
function resolvePart(part,parent){
  const {id,axis,angle=0,limits,at='center',anchor='center'}=part;
  const depth=parent?parent.depth+1:0;
  const level=part.level??ASSEMBLY_LEVELS[Math.min(depth,2)];
  if(parent&&part.position!==undefined)throw new RangeError('子件须用 at 定位:'+id);
  if(!parent&&(part.sizeRatio!==undefined||part.at!==undefined||part.anchor!==undefined))
    throw new RangeError('根件须用 size/position:'+id);
  const size=part.sizeRatio===undefined?vec(part.size,'size'):
    vec(part.sizeRatio,'sizeRatio').map((r,i)=>fin(r*parent.size[i],'size'));
  if(size.some(v=>v<=0))throw new RangeError('尺寸须正:'+id);
  const base=parent?.frame??makeFrame();
  const joint=makeJoint('revolute',axis,limits);
  const {rotate}=poseJoint(joint,angle);
  const c=Math.cos(angle),s=Math.sin(angle),u=rotate.axis;
  function rotateAxis(v){
    const w=cross(u,v),d=dot(u,v);
    const local=v.map((x,i)=>c*x+s*w[i]+(1-c)*u[i]*d);
    return framePoint({...base,origin:[0,0,0]},local);
  }
  const frame=makeFrame([0,0,0],rotateAxis([1,0,0]),rotateAxis([0,0,1]));
  if(parent){
    const target=framePoint(base,localAnchor(parent.size,at));
    const offset=framePoint(frame,localAnchor(size,anchor));
    frame.origin=target.map((v,i)=>fin(v-offset[i],'origin'));
  }else frame.origin=vec(part.position??[0,0,0],'position');
  return{...part,parentId:parent?.id??null,depth,level,size,frame};
}

// 场景 IR v1（spec/scene-representation.md）。只携带声明，运行句柄和装配缓存另存。
const record = value => value !== null && typeof value === 'object'
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
function sceneData(value, stack = new Set()) {
  if (value === null || ['string','boolean'].includes(typeof value) || Number.isFinite(value)) return;
  if (!Array.isArray(value) && !record(value)) throw new TypeError('场景 IR 须为有限 JSON 数据');
  if (stack.has(value)) throw new TypeError('场景 IR 循环引用');
  stack.add(value);
  for (const entry of Array.isArray(value) ? value : Object.values(value)) sceneData(entry, stack);
  stack.delete(value);
}

export function compileSceneIR(input) {
  if (!record(input)) throw new TypeError('场景 IR 须为对象');
  sceneData(input);
  const ir = {schemaVersion:1, seed:0, budget:{}, materials:{},
    environment:{}, diagnostics:{}, motion:{}, ...structuredClone(input)};
  if (ir.schemaVersion !== 1 || !Number.isSafeInteger(ir.seed))
    throw new RangeError('场景 IR 版本或种子错误');
  for (const key of ['budget','materials','environment','diagnostics','motion'])
    if (!record(ir[key])) throw new TypeError(key+' 须为对象');
  const assembly = buildAssembly(ir.structure, {budget:ir.budget});
  const ids = new Set(assembly.nodes.map(n=>n.id));
  for (const [id, material] of Object.entries(ir.materials))
    if (!id.trim() || !record(material)) throw new RangeError('材质记录非法:'+id);
  for (const {id,materialId} of ir.structure)
    if (materialId !== undefined && (typeof materialId !== 'string' || !Object.hasOwn(ir.materials, materialId)))
      throw new RangeError('部件材质不存在:'+id);
  ir.motion = {clock:'static', channels:[], ...ir.motion};
  const {clock, channels, stepSeconds} = ir.motion;
  if (!['static','renderAt','fixedStep'].includes(clock) || !Array.isArray(channels)
      || (clock==='static' && channels.length)
      || (clock==='fixedStep' && !(Number.isFinite(stepSeconds) && stepSeconds>0)))
    throw new RangeError('运动时钟与采样参数不一致');
  const seen = new Set();
  for (const {id,targetId} of channels) {
    if (typeof id !== 'string' || !id.trim() || seen.has(id))
      throw new RangeError('运动通道 id 非法或重复:'+id);
    seen.add(id);
    if (targetId !== undefined && !ids.has(targetId)) throw new RangeError('运动对象不存在:'+targetId);
  }
  ir.diagnostics = {targets:[], ...ir.diagnostics};
  const {targets} = ir.diagnostics;
  if (!Array.isArray(targets) || targets.some(id=>!ids.has(id)) || new Set(targets).size !== targets.length)
    throw new RangeError('诊断对象不存在或重复');
  return {ir, assembly};
}

export function createSceneIR(input) {
  return compileSceneIR(input).ir;
}

export function buildAssembly(parts,{budget={}}={}){
  if(!Array.isArray(parts)||!parts.length)throw new RangeError('装配为空');
  const children=new Map(),queue=[],byId=new Map(),nodes=[];
  for(const {id} of parts){
    if(typeof id!=='string'||!id.trim()||children.has(id))throw new RangeError('id 非法或重复:'+id);
    children.set(id,[]);
  }
  for(const part of parts){
    const {parentId}=part;
    if(parentId==null)queue.push(part);
    else if(!children.has(parentId))throw new RangeError('缺父件:'+parentId);
    else children.get(parentId).push(part);
    if(part.sizeRatio!==undefined&&part.size!==undefined)throw new RangeError('尺寸重复:'+part.id);
  }
  for(const part of queue){
    const node=resolvePart(structuredClone(part),byId.get(part.parentId));
    byId.set(node.id,node);
    nodes.push(node);
    for(const child of children.get(node.id))queue.push(child);
  }
  if(nodes.length!==parts.length)throw new RangeError('装配循环:'+parts.find(p=>!byId.has(p.id)).id);
  levelBudget(nodes,budget);
  return{nodes,budget:{...budget},updated:nodes.map(n=>n.id)};
}

// 拓扑固定，按父先子后顺序仅重算变更子树。未变分支共享只读节点。
export function updateAssembly(plan,patches){
  const edits=new Map(),byId=new Map(),dirty=new Set();
  for(const patch of patches){
    const {id}=patch;
    if(edits.has(id))throw new RangeError('重复更新:'+id);
    for(const key of Object.keys(patch))
      if(!['id','position','angle','axis','limits','size','sizeRatio','at','anchor'].includes(key))
        throw new RangeError('不支持的局部更新:'+key);
    if('size' in patch&&'sizeRatio' in patch)throw new RangeError('尺寸重复:'+id);
    edits.set(id,structuredClone(patch));
  }
  const nodes=plan.nodes.map(node=>{
    const {id,parentId}=node,patch=edits.get(id);
    if(patch||dirty.has(parentId)){
      const part={...node,...patch};
      if(patch&&'size' in patch)delete part.sizeRatio;
      node=resolvePart(part,byId.get(parentId));
      dirty.add(id);
      edits.delete(id);
    }
    byId.set(id,node);
    return node;
  });
  if(edits.size)throw new RangeError('缺更新件:'+edits.keys().next().value);
  return{...plan,nodes,updated:[...dirty]};
}

// 从当前世界坐标系独立复测两端，能发现下游编辑或漏更新造成的脱离。
export function auditAssembly(plan,tolerance=1e-6){
  if(fin(tolerance,'tolerance')<0)throw new RangeError('负容差');
  const {counts,overBudget}=levelBudget(plan.nodes,plan.budget);
  const byId=new Map(plan.nodes.map(n=>[n.id,n])),connections=[];
  let attachmentErrorMax=0;
  for(const {id,parentId,frame,size,at='center',anchor='center'} of plan.nodes){
    if(parentId==null)continue;
    const parent=byId.get(parentId);
    if(!parent)throw new RangeError('缺父件:'+parentId);
    const a=framePoint(parent.frame,localAnchor(parent.size,at));
    const b=framePoint(frame,localAnchor(size,anchor));
    const error=fin(norm(a.map((v,i)=>v-b[i])),'attachmentError');
    attachmentErrorMax=Math.max(attachmentErrorMax,error);
    connections.push({id,parentId,error});
  }
  return{ok:attachmentErrorMax<=tolerance&&!Object.keys(overBudget).length,
    attachmentErrorMax,connections,counts,overBudget};
}
