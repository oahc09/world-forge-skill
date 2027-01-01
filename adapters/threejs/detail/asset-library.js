// detail/asset-library @exact — 外部资产库接入账纯核
// (spec/asset-library-mechanisms; MODELING HAPPY Charge Open Movie Library
//  介绍文只读学机制原创重写, 不下载/不打包任何第三方资产)
const str=(v,n)=>{if(typeof v!=='string'||!v)throw new RangeError(n+' 须非空字符串');return v};
const fin=(v,n)=>{if(!Number.isFinite(v))throw new RangeError(n+' 非有限');return v};

// 1) 许可逐件判定: 包级声明不代替逐件; unknown 一律 block 不猜
// use={commercial,modify,redistribute}; 返回 allow / allow-credit / block + 理由
const LIC={
 'CC0':{commercial:true,modify:true,redistribute:true,credit:false,shareAlike:false},
 'CC-BY':{commercial:true,modify:true,redistribute:true,credit:true,shareAlike:false},
 'CC-BY-SA':{commercial:true,modify:true,redistribute:true,credit:true,shareAlike:true},
 'CC-BY-NC':{commercial:false,modify:true,redistribute:true,credit:true,shareAlike:false},
 'CC-BY-ND':{commercial:true,modify:false,redistribute:true,credit:true,shareAlike:false},
 'MIT':{commercial:true,modify:true,redistribute:true,credit:true,shareAlike:false},
 'Apache-2.0':{commercial:true,modify:true,redistribute:true,credit:true,shareAlike:false},
};
export function licenseGate(license,use={}){
  const L=typeof license==='string'&&Object.hasOwn(LIC,license)?LIC[license]:null;
  if(!L)return{verdict:'block',reasons:['许可未知/未声明:'+String(license)+' 不猜']};
  const reasons=[];
  if(use.commercial&&!L.commercial)reasons.push(license+' 禁商用');
  if(use.modify&&!L.modify)reasons.push(license+' 禁改编');
  if(use.redistribute&&!L.redistribute)reasons.push(license+' 禁再分发');
  if(reasons.length)return{verdict:'block',reasons};
  if(L.shareAlike&&use.modify)reasons.push('改编须同许可分享(SA)');
  if(L.credit)reasons.push('须署名');
  return{verdict:L.credit?'allow-credit':'allow',reasons};
}

// 2) 库清单审计: 每件 id/kind/license/source/version/hash/units/deps 齐才算可复现
// kind: prop(小物)/kit(建筑件)/assembly(预组装)/material/vfx-cache(仿真缓存)
const KINDS=new Set(['prop','kit','assembly','material','vfx-cache']);
export function auditLibraryManifest(entries,use={}){
  if(!Array.isArray(entries))throw new RangeError('entries 须数组');
  const ids=new Set(),issues=[];
  for(const e of entries){
    const id=e&&e.id;
    if(!id){issues.push('无 id 条目');continue}
    if(ids.has(id))issues.push(id+': id 重复');ids.add(id);
    if(!KINDS.has(e.kind))issues.push(id+': kind 非法 '+e.kind);
    const g=licenseGate(e.license,use);
    if(g.verdict==='block')issues.push(id+': '+g.reasons.join(';'));
    for(const f of['source','version','hash'])
      if(!e[f])issues.push(id+': 缺 '+f+'(不可复现/不可回滚)');
    if(e.kind!=='material'&&e.units!=='m')
      issues.push(id+': units='+(e.units??'未声明')+' 须归一到米再入场');
    if(e.kind==='vfx-cache'&&!(e.frameRange&&e.fps>0))
      issues.push(id+': 仿真缓存缺 frameRange/fps,时间轴对不上');
  }
  for(const e of entries)for(const d of(e.deps||[]))
    if(!ids.has(d))issues.push(e.id+': 依赖缺失 '+d+'(贴图/材质未随包)');
  return{ok:issues.length===0,issues,count:entries.length};
}

// 3) 预组装展开: assembly 引用零件(可嵌套),展开成叶子计数+三角预算;环报错
export function expandAssembly(entries,rootId){
  const byId=new Map(entries.map(e=>[e.id,e]));
  if(!byId.has(rootId))throw new RangeError('根不存在:'+rootId);
  const leaves=new Map();let tris=0;
  const walk=(id,mult,stack)=>{
    if(stack.includes(id))throw new RangeError('组装成环:'+[...stack,id].join('>'));
    const e=byId.get(id);if(!e)throw new RangeError('零件缺失:'+id);
    if(e.kind==='assembly'){
      if(!e.parts||!e.parts.length)throw new RangeError(id+': 空组装');
      for(const p of e.parts)walk(p.id,mult*(p.count??1),[...stack,id]);
    }else{
      leaves.set(id,(leaves.get(id)||0)+mult);
      tris+=mult*fin(e.tris??0,id+'.tris');
    }};
  walk(rootId,1,[]);
  return{leaves:Object.fromEntries(leaves),leafKinds:leaves.size,
    instances:[...leaves.values()].reduce((a,b)=>a+b,0),tris};
}

// 4) 按材质分拣散布配额: 废料堆按材质族配额精确分配,同种子可复现
// quotas={metal:0.5,wood:0.3,rust:0.2}; 最大余数法保总数精确
export function materialQuota(total,quotas){
  if(!Number.isInteger(total)||total<0)throw new RangeError('total 须非负整数');
  const ks=Object.keys(quotas);if(!ks.length)throw new RangeError('quotas 空');
  let sum=0;for(const k of ks){fin(quotas[k],'quota.'+k);
    if(quotas[k]<0)throw new RangeError('quota 负');sum+=quotas[k]}
  if(!(sum>0))throw new RangeError('quota 和须>0');
  const raw=ks.map(k=>[k,total*quotas[k]/sum]);
  const out=Object.fromEntries(raw.map(([k,v])=>[k,Math.floor(v)]));
  let left=total-Object.values(out).reduce((a,b)=>a+b,0);
  raw.sort((a,b)=>(b[1]%1)-(a[1]%1)||a[0].localeCompare(b[0]));
  for(let i=0;left>0;i=(i+1)%raw.length){out[raw[i][0]]++;left--}
  return out;
}

// 5) 入场归一: 源单位/轴向→米制 Y-up 的缩放与轴映射声明,尺度异常报出不静默
const UNIT_M={m:1,cm:0.01,mm:0.001,in:0.0254,ft:0.3048};
export function normalizePlan(entry,expectedMeters){
  const u=UNIT_M[entry.units];
  if(!u)throw new RangeError('单位未知:'+entry.units);
  const size=fin(entry.sizeUnits,'sizeUnits')*u;
  const warnings=[];
  if(expectedMeters>0&&(size>expectedMeters*3||size<expectedMeters/3))
    warnings.push('实测 '+size.toFixed(3)+'m 与预期 '+expectedMeters+'m 差>3倍,疑单位/尺度标错');
  return{scaleToMeters:u,sizeMeters:size,
    axisMap:entry.up==='Z'?'Z-up→Y-up 绕X -90°':entry.up==='Y'?'Y-up 直入':'up 未声明须人工确认',
    warnings};
}

// T52–56. 静态、闭合、可换材质的三角网格。只复用内容与复核记录匹配的版本。
// 原始顶点按源单位存放，摘要不受 JSON 空白与字段顺序影响。
export async function meshDigest({positions,indices,units,up}){
  const bytes=new TextEncoder().encode(JSON.stringify([positions,indices,units,up]));
  const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
}

async function inspectProp(e,need){
  const permission=licenseGate(e.license,{commercial:need.commercial,modify:true,redistribute:true});
  if(permission.verdict==='block')throw Error('license');
  if(permission.verdict==='allow-credit'&&!e.credit?.trim())throw Error('credit');
  if(e.kind!=='prop'||e.role!==need.role||!['id','version','source','evidence'].every(
    k=>typeof e[k]==='string'&&e[k].trim()))throw Error('provenance');
  // 本路线不接受依赖贴图、骨骼或外部缓冲区，避免静默丢失数据。
  if(e.rig||e.skin!=null||['skins','images','animations','textures','deps'].some(k=>e[k]!=null&&(!Array.isArray(e[k])||e[k].length)))
    throw Error('requires full asset pipeline');
  const {positions:p,indices:f}=e;
  if(!Array.isArray(p)||!Array.isArray(f)||p.length<12||p.length%3||f.length<12||f.length%3
    ||f.length/3>need.maxTris||p.length>3*f.length)throw Error('budget or shape');
  if(!p.every(Number.isFinite)||!f.every(i=>Number.isInteger(i)&&i>=0&&3*i<p.length))
    throw Error('vertex or index');
  if(!['Y','Z'].includes(e.up)||!Object.hasOwn(UNIT_M,e.units))throw Error('axis or units');
  const vertices=[],lo=[Infinity,Infinity,Infinity],hi=lo.map(()=>-Infinity);
  for(let i=0;i<p.length;i+=3){
    const v=e.up==='Z'?[p[i],p[i+2],-p[i+1]]:p.slice(i,i+3);
    vertices.push(v);
    v.forEach((x,k)=>{lo[k]=Math.min(lo[k],x);hi[k]=Math.max(hi[k],x)});
  }
  const size=hi.map((x,k)=>x-lo[k]),width=Math.max(size[0],size[2]);
  const norm=normalizePlan({...e,sizeUnits:width},need.width);
  if(!width||Math.min(...size)<=0||norm.warnings.length||size[1]/width>need.maxAspect)
    throw Error('scale');
  const edges=new Set(),used=new Set(f);
  if(used.size!==vertices.length)throw Error('unused vertices');
  const points=vertices.map(v=>v.map((x,k)=>(x-lo[k]-(k===1?0:size[k]/2))/width));
  let volume=0;
  for(let i=0;i<f.length;i+=3){
    const [a,b,c]=f.slice(i,i+3);
    for(const [u,v] of [[a,b],[b,c],[c,a]]){
      const key=u+','+v;
      if(edges.has(key))throw Error('winding or non-manifold');
      edges.add(key);
    }
    const A=points[a],B=points[b],C=points[c];
    const n=A.map((_,k)=>{
      const j=(k+1)%3,l=(k+2)%3;
      return (B[j]-A[j])*(C[l]-A[l])-(C[j]-A[j])*(B[l]-A[l]);
    });
    if(!(Math.hypot(...n)>1e-9))throw Error('degenerate face');
    volume+=n.reduce((sum,x,k)=>sum+x*A[k],0)/6;
  }
  for(const key of edges)if(!edges.has(key.split(',').reverse().join(',')))throw Error('open mesh');
  if(!(volume>0))throw Error('inward or zero volume');
  if(await meshDigest(e)!==e.hash)throw Error('digest mismatch');
  return {id:e.id,version:e.version,hash:e.hash,source:e.source,evidence:e.evidence,
    license:e.license,credit:e.credit,obligations:permission.reasons,tris:f.length/3,
    positions:points.flat().map(x=>x*need.width),indices:f.slice(),height:size[1]/width*need.width};
}

export async function selectProp(entries,{role,width,maxTris,maxAspect=2,commercial=true,
  mode='auto',proceduralTris=0,fallbackTris=0}){
  if(!Array.isArray(entries)||typeof role!=='string'||!role.trim()||!Number.isFinite(width)||width<=0
    ||!Number.isFinite(maxAspect)||maxAspect<=0||!Number.isSafeInteger(maxTris)||maxTris<=0
    ||!Number.isSafeInteger(proceduralTris)||proceduralTris<0||typeof commercial!=='boolean'
    ||!Number.isSafeInteger(fallbackTris)||fallbackTris<0
    ||!['auto','library','procedural'].includes(mode))throw new RangeError('invalid prop request');
  const rejected=[],approved=[],ids=new Set(),duplicates=new Set();
  const candidates=entries.filter(e=>e?.role===role);
  for(const e of candidates){
    if(ids.has(e.id))duplicates.add(e.id);
    ids.add(e.id);
  }
  if(mode!=='procedural')for(const e of candidates){
    if(duplicates.has(e.id)){rejected.push({id:e.id,reason:'duplicate prop id'});continue}
    try{approved.push(await inspectProp(e,{role,width,maxAspect,commercial,maxTris:maxTris-proceduralTris}))}
    catch(error){rejected.push({id:e.id,reason:error.message})}
  }
  const asset=approved.sort((a,b)=>a.tris-b.tris||a.id.localeCompare(b.id))[0];
  if(asset)return {route:proceduralTris?'hybrid':'library',asset,rejected};
  return {route:mode==='library'||proceduralTris+fallbackTris>maxTris?'blocked':'procedural',rejected};
}
