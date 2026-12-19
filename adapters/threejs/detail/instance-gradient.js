// detail/instance-gradient @bound 实例密度梯度:焦点密远疏+最小距+逐实例扰动
// 病灶:均匀散布=复制感/远景浪费/前景稀疏(松锥复制、草簇均匀)。Astra密度:
// 前景/焦点密、远景疏但轮廓可读,逐实例尺色朝向差。确定性种子,纯函数。
import{rng}from'../forms/kit.js';
// 散布:rect=[w,d]中心原点,focus=[x,z]密度焦点,falloff梯度陡度,minDist最小距(焦点处)
// 拒绝采样:接受概率∝exp(-falloff*d/maxR);scale随距离略增(远景轮廓补偿)
export function scatterGradient({count=500,rect=[40,40],focus=[0,0],falloff=2.9,
  minDist=0.4,seed=1,scaleRange=[0.8,1.25],tintJitter=0.12}={}){
  const rand=rng(seed),pts=[],maxR=Math.hypot(rect[0],rect[1])/2;
  let guard=count*40;
  while(pts.length<count&&guard-->0){
    const x=(rand()-.5)*rect[0],z=(rand()-.5)*rect[1];
    const d=Math.hypot(x-focus[0],z-focus[1]),t=d/maxR;
    if(rand()>Math.exp(-falloff*t))continue;              // 密度梯度
    const md=minDist*(0.6+0.8*t);                        // 远处最小距放宽(疏)
    let ok=true;
    for(const p of pts){const dx=p.x-x,dz=p.z-z;
      if(dx*dx+dz*dz<md*md){ok=false;break;}}
    if(!ok)continue;
    const s=(scaleRange[0]+rand()*(scaleRange[1]-scaleRange[0]))*(1+0.25*t);
    pts.push({x,z,scale:+s.toFixed(3),rotY:+(rand()*Math.PI*2).toFixed(3),
      tint:+(1+(rand()-.5)*2*tintJitter).toFixed(3),dist:+d.toFixed(2)});}
  return pts;}
// 梯度审计:内圈(焦点1/3半径)密度 vs 外圈密度比;均匀=1,目标≥2.5
export function gradientRatio(pts,rect=[40,40],focus=[0,0]){
  const maxR=Math.hypot(rect[0],rect[1])/2,rIn=maxR/3;
  let inner=0,outer=0;
  for(const p of pts)(Math.hypot(p.x-focus[0],p.z-focus[1])<rIn?inner++:outer++);
  const aIn=Math.PI*rIn*rIn,aOut=rect[0]*rect[1]-aIn;
  return{inner,outer,ratio:+((inner/aIn)/Math.max(outer/aOut,1e-9)).toFixed(2)};}
// THREE适配:InstancedMesh逐实例矩阵+色(tint乘baseColor)
export function fillInstances(THREE,mesh,pts,{y=0,baseColor=null}={}){
  const m=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),
    v=new THREE.Vector3(),sv=new THREE.Vector3(),c=baseColor?new THREE.Color(baseColor):null;
  pts.forEach((p,i)=>{e.set(0,p.rotY,0);q.setFromEuler(e);
    v.set(p.x,typeof y==='function'?y(p):y,p.z);sv.setScalar(p.scale);
    m.compose(v,q,sv);mesh.setMatrixAt(i,m);
    if(c)mesh.setColorAt(i,c.clone().multiplyScalar(p.tint));});
  mesh.count=pts.length;mesh.instanceMatrix.needsUpdate=true;
  if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;return mesh;}
