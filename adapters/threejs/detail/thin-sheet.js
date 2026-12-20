// detail/thin-sheet @approx PARTIAL 来源2026-12-19 jeantimex/camellia(MIT)薄片/介质/标定传播机制原创实现(spec/camellia-mechanisms.md)
// 薄组织透射+shadow-through多层+介质状态机+解析薄壳出口+同瓣传播(颜色/置信度解耦)。零依赖。
const clamp=(x,a,b)=>x<a?a:x>b?b:x;
export const smooth=(x)=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
// 薄片散射:正面漫反射+背光染色透射(thin随瓣缘v增)+rim;albedo=[r,g,b],nl=dot(n,l)
export function thinSheetScatter(albedo,nl,v,{rim=0.03}={}){
  const thin=smooth((v-0.14)/0.8), back=Math.max(-nl,0)*(0.24+0.76*thin), front=Math.max(nl,0);
  return albedo.map((a,k)=>a*front+[0.71,0.69,0.62][k]*back*a+rim);
}
// shadow-through:layers=[{kind}] kind=petal|crystal|glass|opaque|leaf;透射率乘积(染色)
const TRANS={petal:[0.135,0.089,0.043],crystal:[0.72,0.72,0.72],glass:[0.015,0.015,0.015],opaque:[0.015,0.015,0.015],leaf:[0.08,0.14,0.05]};
export function shadowThrough(layers){
  const out=[1,1,1];
  for(const l of layers){const t=TRANS[l.kind]??TRANS.opaque;for(let k=0;k<3;k++)out[k]*=t[k];}
  return out;
}
export const blockerTransmittance=(kind)=>[...(TRANS[kind]??TRANS.opaque)];
// 介质状态机:interfaceKind=dryWall(air|glass)/wetWall(water|glass)/meniscus(air|water)
const IOR={air:1,water:1.333,glass:1.515};
const IFACE={dryWall:['air','glass'],wetWall:['water','glass'],meniscus:['air','water']};
export function nextMedium(kind,entering){
  const p=IFACE[kind]; if(!p)throw new Error('unknown interface '+kind);
  const name=entering?p[1]:p[0]; return {name,ior:IOR[name]};
}
export function fresnelSchlick(cosTheta,iorFrom,iorTo){
  const r0=((iorFrom-iorTo)/(iorFrom+iorTo))**2; return r0+(1-r0)*Math.pow(1-clamp(cosTheta,0,1),5);
}
// 解析薄壳:无背面网格,exitN=base-bevelK*bevel;返回{tir,front,back,path,outside}
export function thinShellExit({dir,baseNormal,bevel,ior=1.515,thickness=0.022,bevelK=0.77}){
  const norm=a=>{const L=Math.hypot(...a)||1;return a.map(c=>c/L);};
  const refract=(d,n,eta)=>{const cosI=-d.reduce((s,c,k)=>s+c*n[k],0),k=1-eta*eta*(1-cosI*cosI);
    return k<0?null:d.map((c,i)=>eta*c+(eta*cosI-Math.sqrt(k))*n[i]);};
  const nIn=norm(baseNormal.map((c,k)=>c+bevel[k]));
  const inside=refract(dir,nIn,1/ior);
  const front=fresnelSchlick(Math.abs(dir.reduce((s,c,k)=>s+c*nIn[k],0)),1,ior);
  if(!inside)return {tir:true,front,back:1,path:0,outside:null};
  const exitN=norm(baseNormal.map((c,k)=>c-bevelK*bevel[k]));
  const outside=refract(inside,exitN,ior);
  const ng=norm(baseNormal);
  if(!outside||outside.reduce((s,c,k)=>s+c*ng[k],0)>0)
    return {tir:true,front,back:1,path:thickness/Math.max(0.55,-inside.reduce((s,c,k)=>s+c*nIn[k],0)),outside:null};
  const back=fresnelSchlick(Math.abs(inside.reduce((s,c,k)=>s+c*exitN[k],0)),ior,1);
  const path=thickness/Math.max(0.55,-inside.reduce((s,c,k)=>s+c*nIn[k],0)); // 掠射钳制防发散
  return {tir:false,front,back,path,outside:norm(outside)};
}
// --- 标定去遮挡:owner栅格+接缝距离BFS+同瓣传播 ---
// tris2d=[{pts:[[x,y]x3],z:[z0,z1,z2],owner}] 网格size x size,坐标[0,size)
export function ownerRaster(tris2d,size){
  const owner=new Int32Array(size*size).fill(-1),depth=new Float64Array(size*size).fill(-Infinity);
  for(const t of tris2d){const [a,b,c]=t.pts,det=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
    if(Math.abs(det)<1e-9)continue; // edge-on跳过
    const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(size-1,Math.ceil(Math.max(a[0],b[0],c[0])));
    const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(size-1,Math.ceil(Math.max(a[1],b[1],c[1])));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const l0=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/det;
      const l1=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/det,l2=1-l0-l1;
      if(l0<0||l1<0||l2<0)continue;
      const z=l0*t.z[0]+l1*t.z[1]+l2*t.z[2],k=y*size+x;
      if(z>depth[k]){depth[k]=z;owner[k]=t.owner;}
    }}
  return {owner,depth,size};
}
// 接缝距离:多源BFS(边界钳制,修原作边缘绕行),到最近异owner格的距离,上限maxDist
export function seamDistance(owner,size,maxDist=7){
  const dist=new Float64Array(size*size).fill(Infinity),q=[];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){const k=y*size+x;if(owner[k]<0)continue;
    const nb=[[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>{const nx=x+dx,ny=y+dy;
      return nx<0||ny<0||nx>=size||ny>=size||owner[ny*size+nx]!==owner[k];});
    if(nb){dist[k]=0;q.push(k);}}
  for(let h=0;h<q.length;h++){const k=q[h];if(dist[k]>=maxDist)continue;
    const x=k%size,y=(k/size)|0;
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy;
      if(nx<0||ny<0||nx>=size||ny>=size)continue;const nk=ny*size+nx;
      if(owner[nk]===owner[k]&&dist[nk]>dist[k]+1){dist[nk]=dist[k]+1;q.push(nk);}}}
  return dist;
}
// 同瓣传播:只借同owner,接缝降权,远距淡出防条纹;颜色可远借,置信度只看邻近(解耦)
// samples:Float64Array size*size*3;query{x,y,owner,radius}
export function propagateSameSheet(samples,owner,dist,size,{x,y,owner:id,radius=8}){
  let wsum=0,col=[0,0,0],closest=Infinity;
  const cx=Math.round(x),cy=Math.round(y);
  for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
    const nx=cx+dx,ny=cy+dy; if(nx<0||ny<0||nx>=size||ny>=size)continue;
    const k=ny*size+nx; if(owner[k]!==id)continue;
    const r2=dx*dx+dy*dy, w=(0.002+0.998*smooth(dist[k]/3))/Math.pow(0.6+r2,2);
    wsum+=w; for(let c=0;c<3;c++)col[c]+=w*samples[k*3+c];
    if(dist[k]>=2)closest=Math.min(closest,r2);
  }
  if(wsum===0)return {value:null,confidence:0,weight:0,nearestSafe:Infinity};
  const fade=closest===Infinity?0:smooth((10-Math.sqrt(closest))/8);
  // 置信度:仅查询点2x2邻域的接缝距离
  let conf=0,cnt=0;
  for(const [dx,dy] of [[0,0],[1,0],[0,1],[1,1]]){const nx=cx+dx,ny=cy+dy;
    if(nx<0||ny<0||nx>=size||ny>=size)continue;const k=ny*size+nx;
    if(owner[k]===id){conf+=smooth((dist[k]-0.65)/3.35);cnt++;}}
  return {value:col.map(c=>c/wsum),confidence:cnt?conf/cnt:0,weight:fade,nearestSafe:Math.sqrt(closest)};
}
// 三角边高度差切平面梯度:平面h=ax+by精确回收
export function tangentGradient(e,f,he,hf,n,clampAbs=0.075){
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const denom=Math.max(Math.hypot(...cross(e,f)),3e-6);
  const cf=cross(f,n),cn=cross(n,e);
  return [0,1,2].map(k=>clamp((he*cf[k]+hf*cn[k])/denom,-clampAbs,clampAbs));
}
