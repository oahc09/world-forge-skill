// forms/kit 形体库共享核:种子RNG / 沿曲线放样(变椭圆截面) / 几何合并 / 噪声位移
// 反团块原则:剪影先行——锥度、弯曲、次级形、负空间;禁止等半径胶囊与正球堆叠冒充有机形体。
// THREE 由调用方注入,本文件不 import three。
export function rng(seed=1){let s=seed>>>0||1;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
export const lerp=(a,b,t)=>a+(b-a)*t;
export const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
// 分段半径剖面:pts=[[t,r],...] 线性插值,t∈[0,1]
export function profile(pts){return t=>{if(t<=pts[0][0])return pts[0][1];
  for(let i=1;i<pts.length;i++)if(t<=pts[i][0]){const[a,ra]=pts[i-1],[b,rb]=pts[i];
    return lerp(ra,rb,(t-a)/Math.max(1e-6,b-a));}return pts[pts.length-1][1];};}
// 哈希纪律(同 thickness-volume 已修版):必须无符号右移 >>>，有符号
// >> 做 n^(n>>16) 会清掉最高位，输出恒 <0.5、均值 0.25(位移恒向内)。
// 乘法走 Math.imul 防 float64 溢出丢低位。2026-12-17 修复后同种子
// 位移形态会变(种子同、形态变)，旧截图/标定不可直接对照。
const hash3=(x,y,z)=>{
  let n=(Math.imul(Math.round(x*127.1)|0,374761393)
    +Math.imul(Math.round(y*311.7)|0,668265263)
    +Math.imul(Math.round(z*74.7)|0,1442695041))|0;
  n=Math.imul(n^(n>>>13),1274126177);
  return((n^(n>>>16))>>>0)/4294967296;};
// 顶点噪声位移(沿法线),freq 世界尺度;同位置同位移→接缝不裂
export function displace(THREE,geo,amp,freq,seed=0){const p=geo.attributes.position,n=geo.attributes.normal;
  for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const d=(hash3(x*freq+seed,y*freq,z*freq)-.5)*2*amp;
    p.setXYZ(i,x+n.getX(i)*d,y+n.getY(i)*d,z+n.getZ(i)*d);}
  geo.computeVertexNormals();return geo;}
// 沿曲线放样:pts 控制点(Vector3[]),radius(t)→r 或 [rx,ry];seg 沿程分段,rad 截面边数
// cap 两端封口(半径>0.01时);colorFn(t,angle,y)→[r,g,b] 可选顶点色
export function loft(THREE,pts,radius,{seg=24,rad=10,cap=true,colorFn=null,up=null}={}){
  const curve=new THREE.CatmullRomCurve3(pts),frames=curve.computeFrenetFrames(seg,false);
  const pos=[],nor=[],uv=[],col=[],idx=[];
  for(let i=0;i<=seg;i++){const t=i/seg,c=curve.getPointAt(t);
    let N=frames.normals[i],B=frames.binormals[i];
    if(up){const T=curve.getTangentAt(t);
      B=new THREE.Vector3().crossVectors(T,up).normalize(); // (N,B,T) 右手系,与 Frenet 一致
      if(B.lengthSq()<.01)B=frames.binormals[i];N=new THREE.Vector3().crossVectors(B,T).normalize();}
    const r=radius(t),rx=Array.isArray(r)?r[0]:r,ry=Array.isArray(r)?r[1]:r;
    for(let j=0;j<=rad;j++){const a=j/rad*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);
      const off=new THREE.Vector3().addScaledVector(N,ca*rx).addScaledVector(B,sa*ry);
      pos.push(c.x+off.x,c.y+off.y,c.z+off.z);
      const nrm=new THREE.Vector3().addScaledVector(N,ca/Math.max(rx,1e-4)).addScaledVector(B,sa/Math.max(ry,1e-4)).normalize();
      nor.push(nrm.x,nrm.y,nrm.z);uv.push(j/rad,t);
      if(colorFn)col.push(...colorFn(t,a,c.y+off.y));}}
  for(let i=0;i<seg;i++)for(let j=0;j<rad;j++){const a=i*(rad+1)+j,b=a+rad+1;
    idx.push(a,a+1,b,a+1,b+1,b);} // 右手系 (N,B,T) 下此绕序法线朝外(旧序无 up 时里外翻转,绿洲 v6 实测)
  if(cap)for(const end of[0,1]){const t=end,c=curve.getPointAt(t),tan=curve.getTangentAt(t);
    const ci=pos.length/3;pos.push(c.x,c.y,c.z);
    const s=end?1:-1;nor.push(tan.x*s,tan.y*s,tan.z*s);uv.push(.5,t);
    if(colorFn)col.push(...colorFn(t,0,c.y));
    const ring=end?seg*(rad+1):0;
    for(let j=0;j<rad;j++)end?idx.push(ci,ring+j,ring+j+1):idx.push(ci,ring+j+1,ring+j);}
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  if(colorFn)g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.setIndex(idx);return g;}
// 合并几何(同属性集):items=[{geo,matrix}] → 单 BufferGeometry,压 draw call
export function merge(THREE,items){const P=[],N=[],U=[],C=[];let hasC=false;
  for(const{geo,matrix}of items){let g=geo.index?geo.toNonIndexed():geo.clone();
    if(matrix)g.applyMatrix4(matrix);
    const p=g.attributes.position,n=g.attributes.normal,u=g.attributes.uv,c=g.attributes.color;
    if(c)hasC=true;
    for(let i=0;i<p.count;i++){P.push(p.getX(i),p.getY(i),p.getZ(i));
      N.push(n?n.getX(i):0,n?n.getY(i):1,n?n.getZ(i):0);
      U.push(u?u.getX(i):0,u?u.getY(i):0);
      C.push(c?c.getX(i):1,c?c.getY(i):1,c?c.getZ(i):1);}}
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(U,2));
  if(hasC)g.setAttribute('color',new THREE.Float32BufferAttribute(C,3));
  return g;}
export const M4=(THREE,x=0,y=0,z=0,rx=0,ry=0,rz=0,sx=1,sy=sx,sz=sx)=>
  new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)),
    new THREE.Vector3(sx,sy,sz));
// 压扁的噪声团块(叶垫/岩石/雪盖):icosahedron 位移+非均匀缩放,flatShading 用
export function blob(THREE,r,seed=0,amp=.22){const g=new THREE.IcosahedronGeometry(r,1);
  displace(THREE,g,r*amp,2.2/Math.max(r,.01),seed);return g;}
export function stdMat(THREE,color,rough=.85,extra={}){return new THREE.MeshStandardMaterial(
  {color,roughness:rough,metalness:0,...extra});}
export function mesh(THREE,geo,mat){const m=new THREE.Mesh(geo,mat);
  m.castShadow=true;m.receiveShadow=true;return m;}
