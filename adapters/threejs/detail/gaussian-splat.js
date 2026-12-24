// detail/gaussian-splat @exact — 3DGS 文件识别/解析/EWA 投影/排序/合成纯核
// (spec/gaussian-splat-mechanisms; 格式与公式为公开规范: antimatter15 .splat
//  32B 记录、Niantic SPZ NGSP 头、Kerbl et al. SIGGRAPH 2023 EWA 投影;
//  原创实现, 未复制任何站点资产; 提取到的资产不进包、不分发)
const fin=(v,n)=>{if(!Number.isFinite(v))throw new RangeError(n+' 非有限');return v};
export const SH_C0=0.28209479177387814;
export const sigmoid=v=>1/(1+Math.exp(-fin(v,'logit')));
export const logit=p=>{fin(p,'p');if(!(p>0&&p<1))throw new RangeError('logit 域 (0,1)');
  return Math.log(p/(1-p))};
export const shDcToRgb=fdc=>fdc.map(v=>0.5+SH_C0*fin(v,'f_dc')); // 不钳制: 超域是数据事实

// 1) 格式嗅探: magic 优先, 扩展名兜底; .splat 无头只能靠扩展名+32 整除双证
export function sniffSplatFormat(bytes,filename=''){
  if(!bytes||bytes.length<4)throw new RangeError('bytes 太短');
  const b=bytes,ext=(filename.split('.').pop()||'').toLowerCase();
  const ascii=(o,n)=>String.fromCharCode(...b.slice(o,o+n));
  if(ascii(0,3)==='ply')return{format:'ply',evidence:'magic ply',needsHeaderParse:true};
  if(ascii(0,4)==='NGSP'){ // SPZ v4 明文头; v1-3 在 gzip 内, 见下
    const dv=new DataView(b.buffer,b.byteOffset,b.byteLength);
    return{format:'spz',evidence:'magic NGSP',version:dv.getUint32(4,true),
      count:dv.getUint32(8,true),shDegree:b[12]}};
  if(b[0]===0x1f&&b[1]===0x8b)return{format:'gzip-candidate',evidence:'gzip 头',
    note:'SPZ v1-3 是 gzip 包 NGSP, 须解压后复嗅 NGSP 才算证实, gzip 本身不算'};
  if(b[0]===0x50&&b[1]===0x4b)return{format:'zip-candidate',evidence:'PK 头',
    note:'SOG 是含 meta.json+WebP 的 zip, 须列目录见 meta.json 才算证实'};
  if(ext==='splat'&&b.length%32===0)return{format:'splat',evidence:'扩展名+32整除',
    count:b.length/32};
  if(ext==='ksplat')return{format:'ksplat',evidence:'仅扩展名(无 magic), 弱证据'};
  if(ext==='spz'||ext==='sog'||ext==='ply')return{format:ext+'-unverified',
    evidence:'仅扩展名且 magic 不符, 按坏文件/改名处理'};
  return{format:'unknown',evidence:'无 magic 无扩展名证据',
    splatShaped:b.length%32===0}; // 整除只是形状像, 不冒充识别
}

// 2) PLY 头解析: 训练 PLY 是 binary_little_endian, 62 float/高斯(deg3);
//    值是激活前: opacity=logit, scale=log, f_dc 是 SH 系数不是 RGB
const PLY_REQUIRED=['x','y','z','f_dc_0','f_dc_1','f_dc_2','opacity',
  'scale_0','scale_1','scale_2','rot_0','rot_1','rot_2','rot_3'];
export function parsePlyHeader(bytes){
  const text=new TextDecoder().decode(bytes.slice(0,Math.min(bytes.length,65536)));
  const end=text.indexOf('end_header');
  if(!text.startsWith('ply')||end<0)throw new RangeError('PLY 头不完整');
  const head=text.slice(0,end),lines=head.split(/\r?\n/);
  let format=null,count=null;const props=[];
  for(const ln of lines){const p=ln.trim().split(/\s+/);
    if(p[0]==='format')format=p[1];
    if(p[0]==='element'&&p[1]==='vertex')count=Number(p[2]);
    if(p[0]==='property')props.push({type:p[1],name:p[2]})}
  if(!(count>0))throw new RangeError('PLY vertex 数');
  const names=new Set(props.map(p=>p.name));
  const missing=PLY_REQUIRED.filter(n=>!names.has(n));
  const shRest=props.filter(p=>/^f_rest_\d+$/.test(p.name)).length;
  const headerBytes=new TextEncoder().encode(text.slice(0,end+'end_header'.length)).length
    +(text[end+'end_header'.length]==='\r'?2:1);
  const allFloat=props.every(p=>p.type==='float'||p.type==='float32');
  return{format,count,properties:props,missing,shRest,
    shDegree:shRest===0?0:shRest===9?1:shRest===24?2:shRest===45?3:null,
    headerBytes,bytesPerVertex:allFloat?props.length*4:null,
    expectedBytes:allFloat?headerBytes+count*props.length*4:null,
    is3dgs:missing.length===0};
}

// 3) .splat 32B 记录解析/编码: pos 3xf32, scale 3xf32(已 exp), RGBA u8,
//    quat wxyz u8 (b-128)/128 后归一化; 无 SH, 颜色是烘焙 DC
export function parseSplat32(bytes){
  if(bytes.length%32!==0)throw new RangeError('.splat 长度非 32 整除: '+bytes.length);
  const n=bytes.length/32,dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const position=new Float32Array(n*3),scale=new Float32Array(n*3);
  const color=new Float32Array(n*3),opacity=new Float32Array(n),quat=new Float32Array(n*4);
  for(let i=0;i<n;i++){const o=i*32;
    for(let k=0;k<3;k++){position[i*3+k]=dv.getFloat32(o+k*4,true);
      scale[i*3+k]=dv.getFloat32(o+12+k*4,true);
      if(!Number.isFinite(position[i*3+k])||!Number.isFinite(scale[i*3+k]))
        throw new RangeError('splat '+i+' 非有限');
      if(scale[i*3+k]<0)throw new RangeError('splat '+i+' scale 负(已 exp 应非负)');
      color[i*3+k]=bytes[o+24+k]/255}
    opacity[i]=bytes[o+27]/255;
    let q=[0,1,2,3].map(k=>(bytes[o+28+k]-128)/128);
    const l=Math.hypot(...q); if(!(l>0))throw new RangeError('splat '+i+' 零四元数');
    q=q.map(v=>v/l); quat.set(q,i*4)}
  return{count:n,position,scale,color,opacity,quat,shDegree:0,source:'splat32'};
}
export function encodeSplat32(s){ // 审计往返用; 量化损失: 颜色/不透明度 1/255, quat 约 1/128
  const out=new Uint8Array(s.count*32),dv=new DataView(out.buffer);
  const u8=v=>Math.min(255,Math.max(0,Math.round(v)));
  for(let i=0;i<s.count;i++){const o=i*32;
    for(let k=0;k<3;k++){dv.setFloat32(o+k*4,s.position[i*3+k],true);
      dv.setFloat32(o+12+k*4,s.scale[i*3+k],true);
      out[o+24+k]=u8(s.color[i*3+k]*255)}
    out[o+27]=u8(s.opacity[i]*255);
    const q=[0,1,2,3].map(k=>s.quat[i*4+k]),l=Math.hypot(...q);
    if(!(l>0))throw new RangeError('零四元数');
    for(let k=0;k<4;k++)out[o+28+k]=u8(q[k]/l*128+128)}
  return out;
}

// 4) 资产审计: 提取文件先过这关再谈效果; 退化/飞点/全透明逐项报数不静默删
export function auditSplats(s){
  if(!(s.count>0))throw new RangeError('空 splat 集');
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  let degenerate=0,invisible=0,scaleMax=0,opacitySum=0;
  for(let i=0;i<s.count;i++){
    for(let k=0;k<3;k++){const v=s.position[i*3+k];
      if(v<min[k])min[k]=v; if(v>max[k])max[k]=v}
    const sc=[s.scale[i*3],s.scale[i*3+1],s.scale[i*3+2]];
    if(Math.min(...sc)<=0)degenerate++;
    scaleMax=Math.max(scaleMax,...sc);
    opacitySum+=s.opacity[i]; if(s.opacity[i]<1/255)invisible++}
  return{count:s.count,bbox:{min,max},
    extent:max.map((v,k)=>v-min[k]),degenerate,invisible,scaleMax,
    meanOpacity:opacitySum/s.count,bytesPerSplat:32,
    overdrawRisk:scaleMax>0&&Math.max(...max.map((v,k)=>v-min[k]))>0
      ?scaleMax/Math.max(...max.map((v,k)=>v-min[k])):0};
}

// 5) 协方差 Sigma = R S S^T R^T (恒半正定); 返回上三角 6 元
export function covariance3(scale,quatWxyz){
  const [w,x,y,z]=quatWxyz,l=Math.hypot(w,x,y,z);
  if(!(l>0))throw new RangeError('零四元数');
  const r=w/l,a=x/l,b=y/l,c=z/l;
  const R=[[1-2*(b*b+c*c),2*(a*b-r*c),2*(a*c+r*b)],
           [2*(a*b+r*c),1-2*(a*a+c*c),2*(b*c-r*a)],
           [2*(a*c-r*b),2*(b*c+r*a),1-2*(a*a+b*b)]];
  const M=R.map(row=>row.map((v,k)=>v*fin(scale[k],'scale'))); // M=R*S
  const dot=(i,j)=>M[i][0]*M[j][0]+M[i][1]*M[j][1]+M[i][2]*M[j][2];
  return[dot(0,0),dot(0,1),dot(0,2),dot(1,1),dot(1,2),dot(2,2)];
}

// 6) EWA 投影: Sigma' = J W Sigma W^T J^T + lowPass*I (0.3 是参考实现低通,
//    防亚像素高斯闪烁; 是起始带不是物理常数)。相机系 +z 向前, t.z<=0 剔除。
export function projectSplat({position,scale,quat},cam){
  const {viewRotation:W,cameraPosition=[0,0,0],focal,center,lowPass=0.3,near=0.01}=cam;
  if(!W||W.length!==9)throw new RangeError('viewRotation 3x3 行主序');
  const d=position.map((v,k)=>fin(v,'pos')-cameraPosition[k]);
  const t=[0,1,2].map(i=>W[i*3]*d[0]+W[i*3+1]*d[1]+W[i*3+2]*d[2]);
  if(!(t[2]>near))return{visible:false,depth:t[2],reason:'behind-or-near'};
  const [fx,fy]=focal; fin(fx,'fx'); fin(fy,'fy');
  const J=[[fx/t[2],0,-fx*t[0]/(t[2]*t[2])],[0,fy/t[2],-fy*t[1]/(t[2]*t[2])]];
  const s=covariance3(scale,quat);
  const S=[[s[0],s[1],s[2]],[s[1],s[3],s[4]],[s[2],s[4],s[5]]];
  // A = J*W (2x3), Sigma' = A S A^T
  const A=J.map(row=>[0,1,2].map(k=>row[0]*W[k]+row[1]*W[3+k]+row[2]*W[6+k]));
  const AS=A.map(row=>[0,1,2].map(k=>row[0]*S[0][k]+row[1]*S[1][k]+row[2]*S[2][k]));
  let c00=AS[0][0]*A[0][0]+AS[0][1]*A[0][1]+AS[0][2]*A[0][2]+lowPass;
  let c01=AS[0][0]*A[1][0]+AS[0][1]*A[1][1]+AS[0][2]*A[1][2];
  let c11=AS[1][0]*A[1][0]+AS[1][1]*A[1][1]+AS[1][2]*A[1][2]+lowPass;
  const det=c00*c11-c01*c01;
  if(!(det>0))return{visible:false,depth:t[2],reason:'degenerate-cov2'};
  const conic=[c11/det,-c01/det,c00/det]; // Sigma'^-1 上三角
  const tr=c00+c11,disc=Math.sqrt(Math.max(0,tr*tr/4-det));
  const lambdaMax=tr/2+disc;
  return{visible:true,depth:t[2],
    centerPx:[center[0]+fx*t[0]/t[2],center[1]+fy*t[1]/t[2]],
    cov2:[c00,c01,c11],conic,radiusPx:Math.ceil(3*Math.sqrt(lambdaMax))};
}
export const gaussianAlpha=(opacity,conic,dx,dy)=>{
  const power=-0.5*(conic[0]*dx*dx+2*conic[1]*dx*dy+conic[2]*dy*dy);
  if(power>0)return 0; // 数值护栏: 二次型应非负, 正值只来自舍入
  return Math.min(0.99,fin(opacity,'opacity')*Math.exp(power))};

// 7) 排序: 前到后深度升序, 并列按原下标裁决(确定性, 同帧重渲逐像素一致的前提)
export function sortByDepth(depths){
  return Array.from(depths.keys()).sort((i,j)=>
    depths[i]!==depths[j]?depths[i]-depths[j]:i-j);
}
// tile 排序键: 高 32 位 tile, 低 32 位深度单调位模式(一次全局排序=分 tile 有序)
export function tileSortKey(tileId,depth){
  if(!Number.isInteger(tileId)||tileId<0||tileId>0xffffffff)throw new RangeError('tileId');
  fin(depth,'depth');
  const buf=new DataView(new ArrayBuffer(4)); buf.setFloat32(0,depth);
  let bits=buf.getUint32(0);
  bits=(bits&0x80000000)?(~bits>>>0):(bits|0x80000000); // float 序->整数序
  return (BigInt(tileId)<<32n)|BigInt(bits>>>0);
}

// 8) 前到后合成: C=sum c_i a_i T_i, T*=1-a_i, T<1e-4 早停; 顺序错=颜色错
export function compositeFrontToBack(samples,{background=[0,0,0],stopT=1e-4}={}){
  let T=1;const C=[0,0,0];let used=0;
  for(const s of samples){
    const a=Math.min(0.99,Math.max(0,fin(s.alpha,'alpha')));
    for(let k=0;k<3;k++)C[k]+=T*a*s.color[k];
    T*=1-a; used++;
    if(T<stopT)break}
  for(let k=0;k<3;k++)C[k]+=T*background[k];
  return{color:C,transmittance:T,used};
}

// 9) look 切换判定 (2026-12-23 浏览器实测: splat-model 站 look
// 切换换的是 .spz 资产, 一族模型而非着色层)。判定只看资产账:
// assetKey 变=换资产; assetKey 不变只 uniformHash 变=着色层;
// 两者都变=mixed。提取范围由此定: 资产族要逐 look 提取审计,
// 着色层只提取一个文件+参数表。
export function classifyLookSwitch(before,after){
  for(const [n,e] of [['before',before],['after',after]]){
    if(!e||typeof e!=='object')throw new TypeError('gaussian-splat: '+n);
    if(typeof e.look!=='string'||!e.look)throw new TypeError('gaussian-splat: '+n+'.look');
    if(typeof e.assetKey!=='string'||!e.assetKey)throw new TypeError('gaussian-splat: '+n+'.assetKey')}
  const assetChanged=before.assetKey!==after.assetKey;
  const uniformChanged=(before.uniformHash??null)!==(after.uniformHash??null);
  const kind=!assetChanged&&!uniformChanged?'no-op'
    :assetChanged&&uniformChanged?'mixed'
    :assetChanged?'asset-family':'shading-layer';
  return{kind,assetChanged,uniformChanged,
    extractScope:kind==='shading-layer'||kind==='no-op'?'one-asset+params':'per-look-asset',
    format:after.format??null};
}
// 资产族账: 每 look 一件 .spz, 逐件记字节/高斯数/SH 阶, 总量
// 对预算; 同 assetKey 挂两个 look 是登记错误或假切换, 报问题
// 不静默合并。缓存键带 look+assetKey, 防换 look 串旧资产。
export function auditSpzFamily(entries,{budgetBytes=null}={}){
  if(!Array.isArray(entries)||!entries.length)throw new RangeError('gaussian-splat: entries 非空');
  const issues=[],seenLook=new Set(),seenAsset=new Map();
  let totalBytes=0,maxBytes=0;
  for(const [i,e] of entries.entries()){
    if(!e||typeof e.look!=='string'||!e.look)throw new TypeError(`gaussian-splat: entries${i}.look`);
    if(typeof e.assetKey!=='string'||!e.assetKey)throw new TypeError(`gaussian-splat: entries${i}.assetKey`);
    if(seenLook.has(e.look))issues.push('duplicate-look:'+e.look);
    seenLook.add(e.look);
    if(seenAsset.has(e.assetKey)&&seenAsset.get(e.assetKey)!==e.look)
      issues.push('same-asset-two-looks:'+e.assetKey);
    seenAsset.set(e.assetKey,e.look);
    if(e.format!=='spz')issues.push('non-spz-in-family:'+e.look+':'+(e.format??'unknown'));
    fin(e.bytes,`entries${i}.bytes`);if(e.bytes<=0)throw new RangeError('gaussian-splat: bytes 须>0');
    totalBytes+=e.bytes;maxBytes=Math.max(maxBytes,e.bytes)}
  if(budgetBytes!==null){fin(budgetBytes,'budgetBytes');
    if(totalBytes>budgetBytes)issues.push('family-over-budget')}
  return{pass:issues.length===0,issues,lookCount:entries.length,totalBytes,maxBytes,
    cacheKeys:entries.map(e=>e.look+'@'+e.assetKey)};
}
// 切换计划: 新资产没下完/没解码完不许换下旧的 (半成品上屏是
// 招牌事故); 已缓存的 look 切换零抓取。原子换: ready 才 swap。
export function spzSwitchPlan(current,next,cachedKeys=[]){
  const c=classifyLookSwitch(current,next);
  const cacheKey=next.look+'@'+next.assetKey;
  const cached=cachedKeys.includes(cacheKey);
  return{kind:c.kind,cacheKey,needsFetch:c.assetChanged&&!cached,
    keepCurrentUntilReady:c.assetChanged&&!cached,
    atomicSwapAfterLoad:c.assetChanged};
}
