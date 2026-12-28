// detail/gltf-extensions @exact — glTF 非材质扩展与文件级特性纯核审计
// (spec/gltf-extensions-mechanisms.md; 机制为 Khronos glTF 2.0 公开规范原理,
//  原创实现未复制原文代码; 压缩解码器不在此实现, 只审计声明并明报 BLOCKED)
const fin=(v,n)=>{if(!Number.isFinite(v))throw new RangeError(n+' 非有限');return v};
const clamp01=v=>Math.min(1,Math.max(0,v));

// ---------- 支持档位登记 (与 spec 表同源, 改一处须改另一处) ----------
// tier: true=真支持(纯核可算/可判) audit=审计声明 degrade=降级
//       reject=拒载(无宿主解码时) register=登记不做
export const EXTENSION_TIERS={
 KHR_lights_punctual:{status:'ratified',tier:'true'},
 KHR_draco_mesh_compression:{status:'ratified',tier:'reject',decoder:'draco'},
 EXT_meshopt_compression:{status:'ratified-ext',tier:'reject',decoder:'meshopt'},
 KHR_meshopt_compression:{status:'release-candidate',tier:'reject',decoder:'meshopt',
   note:'EXT 的 Khronos 后继, 搜索证据显示 RC; 与 EXT 同 bufferView 不可并用'},
 KHR_texture_basisu:{status:'ratified',tier:'reject',decoder:'basis-transcoder'},
 EXT_texture_webp:{status:'ratified-ext',tier:'degrade',decoder:'webp-image'},
 MSFT_texture_dds:{status:'vendor',tier:'degrade',decoder:'dds'},
 KHR_mesh_quantization:{status:'ratified',tier:'true'},
 EXT_mesh_gpu_instancing:{status:'ratified-ext',tier:'audit'},
 KHR_node_visibility:{status:'ratified',tier:'true'},
 KHR_animation_pointer:{status:'ratified',tier:'audit'},
 KHR_xmp_json_ld:{status:'ratified',tier:'audit'},
 EXT_lights_image_based:{status:'multi-vendor',tier:'degrade'},
 KHR_gaussian_splatting:{status:'ratified',tier:'audit',
   note:'渲染核见 detail/gaussian-splat; 本文件只审计声明结构'},
 EXT_structural_metadata:{status:'3d-tiles',tier:'register'},
 EXT_mesh_features:{status:'3d-tiles',tier:'register'},
 KHR_materials_variants:{status:'ratified',tier:'register',note:'归子任务 B, 本文件只交叉引用'},
 KHR_node_hoverability:{status:'ratified',tier:'register'},
 KHR_node_selectability:{status:'ratified',tier:'register'},
 KHR_interactivity:{status:'ratified',tier:'register'},
 EXT_lights_ies:{status:'multi-vendor',tier:'register'},
};

// ---------- 1) GLB 二进制容器 ----------
// 头 12B: magic 'glTF' 0x46546C67, version u32LE=2, length u32LE=全长
// chunk: length u32LE, type u32LE ('JSON' 0x4E4F534A / 'BIN\0' 0x004E4942), 数据 4B 对齐
// JSON chunk 必须第一, 以空格 0x20 填充; BIN 以 0x00 填充; 至多一个 BIN
export const GLB_MAGIC=0x46546c67, GLB_JSON=0x4e4f534a, GLB_BIN=0x004e4942;
export function parseGLB(bytes){
 if(!bytes||bytes.length<12)throw new RangeError('GLB 太短: 至少 12B 头');
 const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const magic=dv.getUint32(0,true);
 if(magic!==GLB_MAGIC)throw new RangeError(
   'GLB magic 不符: 0x'+magic.toString(16)+' != 0x46546c67 (glTF), 拒载');
 const version=dv.getUint32(4,true), length=dv.getUint32(8,true);
 const issues=[];
 if(version!==2)issues.push('version='+version+' 非 2');
 if(length!==bytes.length)issues.push(
   'header.length='+length+' != 实际字节 '+bytes.length);
 if(length%4!==0)issues.push('总长非 4 对齐');
 const chunks=[];let off=12,json=null,bin=null;
 while(off+8<=bytes.length){
  const clen=dv.getUint32(off,true),type=dv.getUint32(off+4,true);
  if(clen%4!==0)issues.push('chunk@'+off+' length 非 4 对齐: '+clen);
  if(off+8+clen>bytes.length){issues.push('chunk@'+off+' 越界');break}
  const data=bytes.slice(off+8,off+8+clen);
  const name=type===GLB_JSON?'JSON':type===GLB_BIN?'BIN':'0x'+type.toString(16);
  chunks.push({type:name,length:clen,offset:off});
  if(name==='JSON'){
   if(chunks.length!==1)issues.push('JSON chunk 不是第一个');
   try{json=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data))}
   catch(e){issues.push('JSON chunk 解析失败: '+e.message)}}
  if(name==='BIN'){
   if(bin)issues.push('多个 BIN chunk');
   bin=data}
  off+=8+clen}
 if(off!==bytes.length)issues.push('chunk 链尾 offset='+off+' != '+bytes.length);
 if(!json)issues.push('缺 JSON chunk');
 return{version,length,chunks,json,bin,issues,ok:issues.length===0}}
// 自测构造器: 正确对齐填充 (JSON 空格 / BIN 零)
export function buildGLB(jsonObj,binBytes){
 const enc=new TextEncoder();
 let j=enc.encode(JSON.stringify(jsonObj));
 const jpad=(4-j.length%4)%4;
 const jchunk=new Uint8Array(j.length+jpad);jchunk.set(j);jchunk.fill(0x20,j.length);
 let bchunk=null;
 if(binBytes){const bp=(4-binBytes.length%4)%4;
  bchunk=new Uint8Array(binBytes.length+bp);bchunk.set(binBytes)}
 const total=12+8+jchunk.length+(bchunk?8+bchunk.length:0);
 const out=new Uint8Array(total),dv=new DataView(out.buffer);
 dv.setUint32(0,GLB_MAGIC,true);dv.setUint32(4,2,true);dv.setUint32(8,total,true);
 dv.setUint32(12,jchunk.length,true);dv.setUint32(16,GLB_JSON,true);out.set(jchunk,20);
 if(bchunk){const o=20+jchunk.length;
  dv.setUint32(o,bchunk.length,true);dv.setUint32(o+4,GLB_BIN,true);
  out.set(bchunk,o+8)}
 return out}

// ---------- 2) extensionsUsed / extensionsRequired 准入 ----------
// required 缺支持必须拒载; used 里非 required 缺支持只能降级并声明丢了什么
export function admitExtensions(gltf,supported){
 const sup=new Set(supported||[]),issues=[];
 const names=key=>{
  const list=gltf[key];
  if(list===undefined)return [];
  if(!Array.isArray(list)||list.some(v=>typeof v!=='string'||!v.trim())||new Set(list).size!==list.length){
   issues.push(key+' 必须是不重复的扩展名数组');return []}
  return list};
 const used=names('extensionsUsed'),req=names('extensionsRequired');
 for(const r of req)if(!used.includes(r))
  issues.push('extensionsRequired 含 '+r+' 但 extensionsUsed 未列 (规范要求 required ⊆ used)');
 const reject=req.filter(r=>!sup.has(r));
 const degrade=used.filter(u=>!req.includes(u)&&!sup.has(u));
 return{ok:!reject.length&&!issues.length,reject,degrade,issues,
  verdict:reject.length?'REJECT: required 缺失 '+reject.join(',')
    :issues.length?'REJECT: '+issues.join('; ')
    :degrade.length?'LOAD-DEGRADED: 忽略 '+degrade.join(',')
    :'LOAD: 全部支持'}}

// ---------- 3) KHR_lights_punctual ----------
// directional intensity=lux(无衰减无 range); point/spot=candela, 1/d²
// range 截断推荐式: clamp(1-(d/range)^4,0,1)/d²; 无 range 纯 1/d²
// spot: 内锥全亮, 外锥外全暗, 间 t=clamp((cosθ-cosOuter)/(cosInner-cosOuter)) 后 t²
// 方向: 节点局部 -Z; 节点 scale 不缩放 intensity/range
export function auditLight(light){
 const issues=[];
 if(!['directional','point','spot'].includes(light.type))
  issues.push('type 必须是 directional/point/spot: '+light.type);
 const intensity=light.intensity??1;
 if(!(intensity>=0))issues.push('intensity 须 >=0');
 const color=light.color??[1,1,1];
 if(!Array.isArray(color)||color.length!==3||color.some(c=>!(c>=0)))
  issues.push('color 须 3 个非负线性分量');
 if(light.range!==undefined){
  if(light.type==='directional')issues.push('directional 不许 range');
  if(!(light.range>0))issues.push('range 须 >0 (缺省=无限)')}
 let inner=null,outer=null;
 if(light.type==='spot'){
  inner=light.spot?.innerConeAngle??0;
  outer=light.spot?.outerConeAngle??Math.PI/4;
  if(!(inner>=0&&inner<outer))issues.push('须 0<=innerConeAngle<outerConeAngle');
  if(!(outer>0&&outer<=Math.PI/2))issues.push('outerConeAngle 须 (0,π/2] (半角弧度)')}
 return{type:light.type,intensity,
  unit:light.type==='directional'?'lux':'candela',
  color,range:light.range??Infinity,innerConeAngle:inner,outerConeAngle:outer,
  issues,ok:issues.length===0}}
export function punctualAttenuation(distance,range){
 fin(distance,'distance');
 if(!(distance>0))throw new RangeError('distance 须 >0 (d=0 处 1/d² 发散, 须钳最小距离)');
 if(range===undefined||range===Infinity)return 1/(distance*distance);
 if(!(range>0))throw new RangeError('range 须 >0');
 const q=distance/range;
 return clamp01(1-q*q*q*q)/(distance*distance)}
export function spotConeFactor(cosTheta,inner,outer){
 fin(cosTheta,'cosTheta');
 const ci=Math.cos(inner),co=Math.cos(outer);
 if(!(ci>co))throw new RangeError('inner<outer 才有锥衰减带');
 const t=clamp01((cosTheta-co)/(ci-co));
 return t*t}
// 返回照度 lux 量级: directional 直接 intensity; point/spot intensity(cd)*衰减(1/m²)
export function punctualIlluminance(light,distance,cosTheta){
 const a=auditLight(light);
 if(!a.ok)throw new RangeError('灯声明非法: '+a.issues.join('; '));
 if(a.type==='directional')return a.intensity;
 let e=a.intensity*punctualAttenuation(distance,a.range);
 if(a.type==='spot'){
  if(cosTheta===undefined)throw new RangeError('spot 须给 cosTheta (与 -Z 轴夹角余弦)');
  e*=spotConeFactor(cosTheta,a.innerConeAngle,a.outerConeAngle)}
 return e}
// 单位换算: 灯泡标 lumens, 点光全向 4π sr; spot 锥立体角 2π(1-cosOuter)
export const pointCandelaFromLumens=lm=>fin(lm,'lumens')/(4*Math.PI);
export const spotCandelaFromLumens=(lm,outer)=>
 fin(lm,'lumens')/(2*Math.PI*(1-Math.cos(fin(outer,'outer'))));
export const lumensFromPointCandela=cd=>fin(cd,'candela')*4*Math.PI;

// ---------- 4) KHR_mesh_quantization 反量化与误差界 ----------
// 核心 glTF 本只许 POSITION/NORMAL/TANGENT 等用 float, 量化扩展放宽到整数类型;
// normalized 整数按 [-1,1]/[0,1] 解码 (有符号 -max 钳到 -1); 非 normalized
// 整数靠节点 scale/translation 还原, 误差界由量化步长决定
export const COMPONENT={5120:{name:'BYTE',bits:8,signed:true},
 5121:{name:'UNSIGNED_BYTE',bits:8,signed:false},
 5122:{name:'SHORT',bits:16,signed:true},
 5123:{name:'UNSIGNED_SHORT',bits:16,signed:false},
 5125:{name:'UNSIGNED_INT',bits:32,signed:false},
 5126:{name:'FLOAT',bits:32,signed:true}};
export function dequantizeNormalized(value,componentType){
 const c=COMPONENT[componentType];
 if(!c||componentType===5126)throw new RangeError('非整数 componentType: '+componentType);
 const max=c.signed?2**(c.bits-1)-1:2**c.bits-1;
 return c.signed?Math.max(value/max,-1):value/max}
// normalized 步长与最大舍入误差 (半步); 有符号负端多一个码被钳, 不增误差
export function normalizedErrorBound(componentType){
 const c=COMPONENT[componentType];
 if(!c||componentType===5126)throw new RangeError('非整数 componentType: '+componentType);
 const levels=c.signed?2**(c.bits-1)-1:2**c.bits-1;
 const step=1/levels;
 return{step,maxError:step/2,levels}}
// 把 [min,max] 均匀量化到 bits 位的误差界 (位置量化常用口径)
export function rangeQuantizationError(min,max,bits){
 fin(min,'min');fin(max,'max');
 if(!(max>min&&bits>=1))throw new RangeError('须 max>min 且 bits>=1');
 const step=(max-min)/(2**bits-1);
 return{step,maxError:step/2}}

// ---------- 5) EXT_mesh_gpu_instancing 审计 ----------
// 节点扩展 attributes: TRANSLATION VEC3 / ROTATION VEC4(四元数) / SCALE VEC3,
// 至少一个; 各 accessor count 必须相等=实例数; 自定义属性 _ 前缀
export function auditInstancing(ext,accessors){
 const attrs=ext?.attributes||{},issues=[];
 const want={TRANSLATION:'VEC3',ROTATION:'VEC4',SCALE:'VEC3'};
 const names=Object.keys(attrs);
 if(!names.length)issues.push('attributes 为空: 至少一个实例属性');
 let count=null;
 for(const n of names){
  const acc=accessors?.[attrs[n]];
  if(!acc){issues.push(n+' accessor 索引无效: '+attrs[n]);continue}
  if(want[n]&&acc.type!==want[n])
   issues.push(n+' 须 '+want[n]+', 实为 '+acc.type);
  if(!want[n]&&!n.startsWith('_'))
   issues.push('自定义实例属性须 _ 前缀: '+n);
  if(count===null)count=acc.count;
  else if(acc.count!==count)
   issues.push(n+' count='+acc.count+' != 实例数 '+count)}
 return{instanceCount:count,attributes:names,issues,ok:issues.length===0}}

// ---------- 6) KHR_animation_pointer 路径合法性 ----------
// channel target.path='pointer', 扩展里 pointer 是 JSON Pointer (RFC6901):
// /nodes/{i}/translation|rotation|scale|weights, /materials/{i}/...,
// /cameras/{i}/..., /extensions/KHR_lights_punctual/lights/{i}/intensity 等
const POINTER_ROOTS=['nodes','materials','cameras','meshes','extensions'];
export function validateAnimationPointer(pointer,gltf){
 const issues=[];
 if(typeof pointer!=='string'||!pointer.startsWith('/'))
  return{ok:false,issues:['pointer 须以 / 开头的 JSON Pointer 字符串']};
 if(/~(?![01])/.test(pointer))issues.push('~ 转义只许 ~0 ~1 (RFC6901)');
 const seg=pointer.split('/').slice(1)
  .map(s=>s.replace(/~1/g,'/').replace(/~0/g,'~'));
 if(!POINTER_ROOTS.includes(seg[0]))
  issues.push('根段 '+seg[0]+' 不在已知可动画根 '+POINTER_ROOTS.join('/'));
 if(seg[0]==='nodes'){
  const idx=Number(seg[1]);
  if(!Number.isInteger(idx)||idx<0)issues.push('nodes 索引须非负整数');
  else if(gltf?.nodes&&idx>=gltf.nodes.length)
   issues.push('nodes/'+idx+' 越界 (共 '+gltf.nodes.length+')');
  const leaf=seg[2];
  if(!['translation','rotation','scale','weights','extensions'].includes(leaf))
   issues.push('nodes 叶段 '+leaf+' 非 TRS/weights/extensions')}
 if(seg[0]==='extensions'&&seg[1]==='KHR_lights_punctual'){
  if(seg[2]!=='lights'||!Number.isInteger(Number(seg[3])))
   issues.push('灯指针形如 /extensions/KHR_lights_punctual/lights/{i}/{prop}')}
 return{ok:issues.length===0,segments:seg,issues}}

// ---------- 7) 压缩/纹理格式声明审计 (不解码, 明报 BLOCKED) ----------
export function auditCompressionDeclarations(gltf){
 const out=[];
 const prims=(gltf.meshes||[]).flatMap(m=>m.primitives||[]);
 prims.forEach((p,i)=>{
  const d=p.extensions?.KHR_draco_mesh_compression;
  if(d)out.push({ext:'KHR_draco_mesh_compression',at:'primitive['+i+']',
   decoder:'BLOCKED: 需宿主 Draco 解码器 (WASM), 纯核不实现',
   issues:[...(Number.isInteger(d.bufferView)?[]:['缺 bufferView']),
     ...(d.attributes&&Object.keys(d.attributes).length?[]:['缺 attributes 映射'])]})});
 (gltf.bufferViews||[]).forEach((bv,i)=>{
  for(const name of['EXT_meshopt_compression','KHR_meshopt_compression']){
   const m=bv.extensions?.[name];if(!m)continue;
   const issues=[];
   for(const k of['buffer','byteLength','byteStride','count','mode'])
    if(m[k]===undefined)issues.push('缺 '+k);
   if(m.mode&&!['ATTRIBUTES','TRIANGLES','INDICES'].includes(m.mode))
    issues.push('mode 非法: '+m.mode);
   if(m.filter&&!['NONE','OCTAHEDRAL','QUATERNION','EXPONENTIAL','COLOR'].includes(m.filter))
    issues.push('filter 非法: '+m.filter);
   if(m.filter==='COLOR'&&name==='EXT_meshopt_compression')
    issues.push('COLOR filter 只属 KHR_meshopt_compression');
   out.push({ext:name,at:'bufferView['+i+']',issues,
    decoder:'BLOCKED: 需宿主 meshopt 解码器, 纯核不实现'})}});
 (gltf.textures||[]).forEach((t,i)=>{
  const b=t.extensions?.KHR_texture_basisu;
  if(b)out.push({ext:'KHR_texture_basisu',at:'texture['+i+']',
   issues:Number.isInteger(b.source)?[]:['缺 source (KTX2 image 索引)'],
   decoder:'BLOCKED: 需宿主 Basis 转码器把 KTX2(ETC1S/UASTC) 转目标 GPU 格式'});
  const w=t.extensions?.EXT_texture_webp;
  if(w)out.push({ext:'EXT_texture_webp',at:'texture['+i+']',
   issues:Number.isInteger(w.source)?[]:['缺 source'],
   decoder:'降级: 宿主图片解码 WebP; 无 fallback 且 required 时拒载'});
  const d=t.extensions?.MSFT_texture_dds;
  if(d)out.push({ext:'MSFT_texture_dds',at:'texture['+i+']',
   issues:Number.isInteger(d.source)?[]:['缺 source'],
   decoder:'降级: vendor 扩展, 需 DDS/BC 解码; 非 Windows 宿主多半无'})});
 return out}

// ---------- 8) 其余扩展声明审计 + 文件级 ----------
export function auditOtherDeclarations(gltf){
 const out=[];
 (gltf.nodes||[]).forEach((n,i)=>{
  const v=n.extensions?.KHR_node_visibility;
  if(v)out.push({ext:'KHR_node_visibility',at:'node['+i+']',
   visible:v.visible??true,
   issues:typeof (v.visible??true)==='boolean'?[]:['visible 须 boolean'],
   semantics:'visible=false 整棵子树不渲染 (含灯); 可被 animation_pointer 动画'});
  const inst=n.extensions?.EXT_mesh_gpu_instancing;
  if(inst)out.push({ext:'EXT_mesh_gpu_instancing',at:'node['+i+']',
   ...auditInstancing(inst,gltf.accessors)})});
 const xmp=gltf.extensions?.KHR_xmp_json_ld;
 if(xmp)out.push({ext:'KHR_xmp_json_ld',at:'root',
  packets:xmp.packets?.length??0,
  issues:Array.isArray(xmp.packets)?[]:['缺 packets 数组'],
  semantics:'元数据包 (JSON-LD), 对象以 extensions 引用 packet 索引; 不影响渲染'});
 const ibl=gltf.extensions?.EXT_lights_image_based;
 if(ibl)out.push({ext:'EXT_lights_image_based',at:'root',
  lights:ibl.lights?.length??0,
  issues:Array.isArray(ibl.lights)?[]:['缺 lights 数组'],
  semantics:'预过滤辐照度/辐射度立方图 IBL; 无此扩展降级为宿主环境光, 画面变但可载'});
 (gltf.meshes||[]).forEach((m,mi)=>(m.primitives||[]).forEach((p,pi)=>{
  const g=p.extensions?.KHR_gaussian_splatting;
  if(g)out.push({ext:'KHR_gaussian_splatting',at:'mesh['+mi+'].primitive['+pi+']',
   issues:p.mode===0?[]:['splat primitive mode 须 POINTS(0), 实为 '+p.mode],
   semantics:'每顶点一高斯: POSITION/ROTATION/SCALE/OPACITY(+SH); 渲染核 detail/gaussian-splat'});
  const f=p.extensions?.EXT_mesh_features;
  if(f)out.push({ext:'EXT_mesh_features',at:'mesh['+mi+'].primitive['+pi+']',
   featureIds:f.featureIds?.length??0,issues:[],
   semantics:'登记不做: 3D Tiles 系 feature ID (顶点/纹素), 查属性表用'});
  const s=p.extensions?.EXT_structural_metadata;
  if(s)out.push({ext:'EXT_structural_metadata',at:'mesh['+mi+'].primitive['+pi+']',
   issues:[],semantics:'登记不做: 3D Tiles 系属性表/纹理/属性'})}));
 const sm=gltf.extensions?.EXT_structural_metadata;
 if(sm)out.push({ext:'EXT_structural_metadata',at:'root',
  propertyTables:sm.propertyTables?.length??0,issues:[],
  semantics:'登记不做: schema+propertyTables, 配合 EXT_mesh_features 查元数据'});
 return out}
export function classifyUri(uri){
 if(typeof uri!=='string'||!uri)return{kind:'none'};
 if(uri.startsWith('data:')){
  const m=uri.match(/^data:([^;,]*)(;base64)?,/);
  return{kind:'data-uri',mime:m?.[1]||'',base64:!!m?.[2]}}
 if(/^[a-z][a-z0-9+.-]*:/i.test(uri))return{kind:'absolute-url'};
 return{kind:'relative',note:'相对 .gltf 位置解析, 须 URL 解码 %XX, 不许 .. 越出资产根 (宿主策略)'}}
export function auditFileLevel(gltf){
 const issues=[];
 const asset=gltf.asset||{};
 if(asset.version!=='2.0')issues.push('asset.version 应为 "2.0", 实为 '+asset.version);
 const targets={34962:'ARRAY_BUFFER',34963:'ELEMENT_ARRAY_BUFFER'};
 const bvTargets=(gltf.bufferViews||[]).map((bv,i)=>{
  if(bv.target!==undefined&&!targets[bv.target])
   issues.push('bufferView['+i+'].target 非法: '+bv.target);
  return bv.target?targets[bv.target]:'unspecified'});
 const uris=[...(gltf.buffers||[]).map(b=>({what:'buffer',...classifyUri(b.uri)})),
   ...(gltf.images||[]).map(im=>({what:'image',...classifyUri(im.uri)}))];
 return{asset:{version:asset.version,generator:asset.generator??null,
   copyright:asset.copyright??null},
  hasExtras:'extras' in gltf,
  extrasNote:'extras 是自由字段, 任何对象可带, 加载器须原样保留不解释',
  bvTargets,uris,issues,ok:issues.length===0}}
