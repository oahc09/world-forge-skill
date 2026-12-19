// detail/uv-pole @bound UV极点规避:球面极点挤压/接缝撕裂的程序化对策
// 病灶:球体贴花纹→极点纹理放射挤压+接缝错位(planet/鱼眼/果实/头)。对策三档:
// 1)极点藏面:旋转几何使极点朝下/朝内(最便宜) 2)三平面权重混合 3)立方体投影UV。
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
// 三平面权重:|n|^k 归一,k=4锐利/k=2柔和;返回[wx,wy,wz]和=1
export function triplanarWeights(nx,ny,nz,k=4){
  const ax=Math.abs(nx)**k,ay=Math.abs(ny)**k,az=Math.abs(nz)**k,s=ax+ay+az||1;
  return[ax/s,ay/s,az/s];}
// 极点挤压量:纬度φ处经线间距∝cosφ,纹理横向拉伸=1/cosφ;>3判挤压区
export const poleStretch=latDeg=>1/Math.max(Math.cos(latDeg*Math.PI/180),1e-3);
export const inPoleZone=(latDeg,limit=3)=>poleStretch(latDeg)>limit; // |lat|>70.5°
// 立方体投影UV:方向→面+面内uv,无极点;接缝在棱上(藏棱/低对比花纹可接受)
export function cubeUV(x,y,z){
  const ax=Math.abs(x),ay=Math.abs(y),az=Math.abs(z);let face,u,v;
  if(ax>=ay&&ax>=az){face=x>0?'px':'nx';u=z/x;v=y/ax;}
  else if(ay>=az){face=y>0?'py':'ny';u=x/ay;v=z/y;}
  else{face=z>0?'pz':'nz';u=x/z;v=y/az;}
  return{face,u:u*.5+.5,v:v*.5+.5};}
// 几何UV重写:球面UV→立方体投影(按位置方向),duck-typed BufferGeometry
export function applyCubeUV(geo,scale=1){
  const p=geo.attributes.position,uv=geo.attributes.uv;
  if(!uv)throw new Error('geometry has no uv attribute');
  for(let i=0;i<p.count;i++){const{x,y,z}={x:p.getX(i),y:p.getY(i),z:p.getZ(i)};
    const c=cubeUV(x,y,z);uv.setXY(i,c.u*scale,c.v*scale);}
  uv.needsUpdate=true;return geo;}
// 极点藏面旋转:把极点轴转到背向相机/朝下;返回欧拉角[rx,ry,rz](极点原+Y)
export function hidePoleRotation({cameraDir=[0,0.3,1],preferDown=true}={}){
  // 朝下:rx=π(极点-Y,地面接触面藏);否则极点背相机:绕X转 asin(dirY)+π/2 近似
  if(preferDown)return[Math.PI,0,0];
  const tilt=Math.asin(clamp(cameraDir[1],-1,1));
  return[Math.PI/2+tilt,0,0];}
// 接缝检测:UV u跨度>0.5的三角面=接缝撕裂面计数(审计用)
export function seamTriangles(geo){
  const uv=geo.attributes.uv,idx=geo.index;let bad=0,total=0;
  const tri=(a,b,c)=>{total++;const us=[uv.getX(a),uv.getX(b),uv.getX(c)];
    if(Math.max(...us)-Math.min(...us)>0.5)bad++;};
  if(idx)for(let i=0;i<idx.count;i+=3)tri(idx.getX(i),idx.getX(i+1),idx.getX(i+2));
  else for(let i=0;i<uv.count;i+=3)tri(i,i+1,i+2);
  return{bad,total,ratio:total?+(bad/total).toFixed(4):0};}
