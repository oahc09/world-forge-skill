// detail/portal-render @approx PARTIAL 来源2026-12-19 felixpy/vitrine(MIT)portal机制评估原创实现(spec/vitrine-mechanisms.md)
// 光栅离轴portal纯核:虚拟相机变换/斜切近平面/双面剔除/穿越状态变换/递归预算。列主序mat4,零依赖。
export const mat4Identity=()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
export function mat4Mul(a,b){const o=new Array(16).fill(0);
  for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+r]*b[c*4+k];o[c*4+r]=s;}return o;}
// 刚体逆(旋转转置+平移取负旋转),portal门框/相机均为刚体变换
export function mat4RigidInverse(m){const o=mat4Identity();
  for(let c=0;c<3;c++)for(let r=0;r<3;r++)o[c*4+r]=m[r*4+c];
  for(let r=0;r<3;r++)o[12+r]=-(o[r]*m[12]+o[4+r]*m[13]+o[8+r]*m[14]);return o;}
export function mat4FromBasisPos(x,y,z,p){return [x[0],x[1],x[2],0,y[0],y[1],y[2],0,z[0],z[1],z[2],0,p[0],p[1],p[2],1];}
export function transformPoint(m,p){const w=m[3]*p[0]+m[7]*p[1]+m[11]*p[2]+m[15];
  return [(m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12])/w,(m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13])/w,(m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14])/w];}
export function transformDir(m,d){return [m[0]*d[0]+m[4]*d[1]+m[8]*d[2],m[1]*d[0]+m[5]*d[1]+m[9]*d[2],m[2]*d[0]+m[6]*d[1]+m[10]*d[2]];}
// 虚拟相机 = exit * inverse(entry) * camera;门面以screenUV采样RT(离轴投影无需UV映射)
export function virtualCameraMatrix(entry,exit,camera){return mat4Mul(exit,mat4Mul(mat4RigidInverse(entry),camera));}
// 双面门剔除:sideDot=dot(camPos-doorPos,doorNormal);带内双渲防边缘闪烁
export function portalFacesToRender(sideDot,band=0.8){
  if(!Number.isFinite(sideDot)||!(band>=0))throw new Error('portal side params');
  if(sideDot>band)return ['front']; if(sideDot<-band)return ['back']; return ['front','back'];}
// 斜切近平面(Lengyel推广):把投影近平面换成出口平面,裁掉虚拟相机与出口间几何。
// clipPlane为相机空间平面[nx,ny,nz,d](n·p+d>=0保留侧);ndcNear/ndcFar为深度端点(GL -1/1,WebGPU 0/1)。
// 返回新投影;check:clipPlane为原近平面时应复现原投影(近似,第三行)。
export function obliqueProjection(proj,clipPlane,ndcNear=-1,ndcFar=1){
  const [nx,ny,nz,d]=clipPlane; if(!(Math.hypot(nx,ny,nz)>0))throw new Error('clip plane normal');
  // q:近平面对角点(符号取平面法线符号),标准Lengyel构造
  const sx=Math.sign(nx), sy=Math.sign(ny);
  const qx=(sx+proj[8])/proj[0], qy=(sy+proj[9])/proj[5], qz=-1, qw=(1+proj[10])/proj[14];
  const denom=nx*qx+ny*qy+nz*qz+d*qw; if(Math.abs(denom)<1e-12)throw new Error('clip plane degenerate');
  const s=(ndcFar-ndcNear)/denom; // 使平面上点映射到ndcNear的缩放(推广端点)
  const o=proj.slice();
  o[2]=nx*s; o[6]=ny*s; o[10]=nz*s-ndcNear; o[14]=d*s;
  return o;}
export function perspective(fovY,aspect,near,far){const f=1/Math.tan(fovY/2),nf=1/(near-far);
  return [f/aspect,0,0,0,0,f,0,0,0,0,(far+near)*nf,-1,0,0,2*far*near*nf,0];}
// 穿越状态变换:位置/速度/朝向经 entry->exit 刚体映射,带迟滞防抖(须越过平面hysteresis才触发)
export function crossingTransform(entry,exit,state){
  const m=mat4Mul(exit,mat4RigidInverse(entry));
  return {pos:transformPoint(m,state.pos),vel:transformDir(m,state.vel),fwd:transformDir(m,state.fwd)};}
export function shouldCross(prevSideDist,sideDist,hysteresis=0.02){
  return prevSideDist>hysteresis&&sideDist<=-hysteresis||prevSideDist<-hysteresis&&sideDist>=hysteresis;}
// 递归/分辨率预算:深度按门屏占比衰减,RT长边钳制
export function portalBudget({screenFraction,depth=0,maxDepth=2,baseLongEdge=1280,minLongEdge=256}){
  if(!(screenFraction>=0))throw new Error('screen fraction');
  if(depth>maxDepth||screenFraction<0.002)return {render:false,longEdge:0};
  const scale=Math.min(1,Math.sqrt(screenFraction)*2)*(0.72**depth);
  return {render:true,longEdge:Math.max(minLongEdge,Math.min(baseLongEdge,Math.round(baseLongEdge*scale)))};}
