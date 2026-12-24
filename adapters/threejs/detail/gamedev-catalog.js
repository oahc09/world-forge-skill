// detail/gamedev-catalog @exact — GameDev-AI 全站对照补缺纯核
// (spec/gamedev-catalog-mechanisms; csdjk/GameDev-AI MIT 只读原创,
//  材质六机制见 detail/material-effects, 本件补其余真缺口)
const fin=(v,n)=>{if(!Number.isFinite(v))throw new RangeError(n+' 非有限');return v};
const clamp01=v=>Math.min(1,Math.max(0,v));

// 1) 战争迷雾: 网格 LOS(墙挡视线)+已探索记忆+敌方仅可见时显示
export function fogVisibility({w,h,walls,observers}){
  if(!(w>0&&h>0))throw new RangeError('尺寸');
  const vis=new Uint8Array(w*h);
  for(const o of observers){fin(o.x,'x');fin(o.y,'y');fin(o.r,'r');
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const dx=x+0.5-o.x,dy=y+0.5-o.y; if(dx*dx+dy*dy>o.r*o.r)continue;
      const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)*4)); let blocked=false;
      for(let i=1;i<steps;i++){const t=i/steps,px=Math.floor(o.x+dx*t),py=Math.floor(o.y+dy*t);
        if(px===x&&py===y)continue;
        if(px>=0&&py>=0&&px<w&&py<h&&walls[py*w+px]){blocked=true;break}}
      if(!blocked)vis[y*w+x]=1}}
  return vis}
export function fogMemoryUpdate(memory,vis){ // 记忆只增不减, 返回新探索数
  let fresh=0; for(let i=0;i<vis.length;i++)if(vis[i]&&!memory[i]){memory[i]=1;fresh++} return fresh}
export const fogCellState=(vis,memory,i)=>vis[i]?'visible':memory[i]?'explored':'unknown';
export const fogUnitShown=(vis,w,x,y)=>!!vis[Math.floor(y)*w+Math.floor(x)]; // 敌方离开视野即隐藏, 不吃记忆

// 2) 模型纹理绘制: UV 笔刷落章(接缝环绕)+衰减+texel 密度账
export function uvBrushStamp(tex,w,h,{u,v,radiusTexels,color,opacity=1,wrapU=true}){
  fin(u,'u');fin(v,'v'); if(!(radiusTexels>0))throw new RangeError('radius');
  let touched=0; const cx=u*w,cy=v*h,R=radiusTexels;
  for(let y=Math.floor(cy-R);y<=Math.ceil(cy+R);y++)for(let x=Math.floor(cx-R);x<=Math.ceil(cx+R);x++){
    const d=Math.hypot(x+0.5-cx,y+0.5-cy)/R; if(d>=1)continue;
    let px=x,py=y; if(wrapU)px=((x%w)+w)%w; else if(x<0||x>=w)continue;
    if(py<0||py>=h)continue;
    const a=opacity*(1-d)*(1-d)*(3-2*(1-d)); const i=(py*w+px)*4;
    for(let c=0;c<3;c++)tex[i+c]+= (color[c]-tex[i+c])*a;
    tex[i+3]=Math.min(1,tex[i+3]+a); touched++}
  return touched}
export const texelDensity=(texW,uvArea,worldAreaM2)=>{ // texels/m, 密度不均=笔迹粗细不一
  if(!(uvArea>0&&worldAreaM2>0))throw new RangeError('area');
  return texW*Math.sqrt(uvArea/worldAreaM2)};

// 3) Panini 投影: 广角压边缘拉伸, 直柱仍直(d=0 退化透视)
export function paniniProject([x,y],{d=1,s=1}={}){fin(x,'x');fin(y,'y');fin(d,'d');
  if(d<0)throw new RangeError('d');
  const lon=Math.atan(x), denom=Math.cos(lon)+d; // 柱面经度压缩
  return [(d+1)*Math.sin(lon)/denom*s, y*(d+1)/denom*s]}
export function paniniUnproject([px,py],{d=1,s=1}={}){
  const u=px/s, k=(d+1); // u=k sinL/(cosL+d) 反解 tan
  const A=k*k-u*u, B=-2*u*u*d, C=-u*u*(d*d+1)+0; // 由 sin/cos 恒等整理
  // 直接数值反解经度(单调), 稳健
  let lo=-Math.PI/2+1e-9,hi=Math.PI/2-1e-9;
  for(let i=0;i<60;i++){const mid=(lo+hi)/2;
    const val=k*Math.sin(mid)/(Math.cos(mid)+d); if(val<u)lo=mid;else hi=mid}
  const lon=(lo+hi)/2, denom=Math.cos(lon)+d;
  return [Math.tan(lon), py/s*denom/k]}

// 4) 调色套件: 通道混合/曲线/LUT/LGG/白平衡/锐化账
export function channelMixer(rgb,m){ // m 3x3 行和=1 保中灰
  return [0,1,2].map(r=>m[r][0]*rgb[0]+m[r][1]*rgb[1]+m[r][2]*rgb[2])}
export const mixerGrayError=m=>Math.max(...m.map(r=>Math.abs(r[0]+r[1]+r[2]-1)));
export function toneCurve(x,points){ // 单调分段 smoothstep, 控制点须 x 递增
  fin(x,'x'); if(points.length<2)throw new RangeError('points');
  for(let i=1;i<points.length;i++)if(points[i][0]<=points[i-1][0])throw new RangeError('x 须递增');
  if(x<=points[0][0])return points[0][1];
  const last=points[points.length-1]; if(x>=last[0])return last[1];
  for(let i=1;i<points.length;i++)if(x<=points[i][0]){
    const [x0,y0]=points[i-1],[x1,y1]=points[i],t=(x-x0)/(x1-x0);
    return y0+(y1-y0)*(t*t*(3-2*t))}}
export function lut3dSample(lut,size,rgb){ // 三线性, lut 为 size^3*3 恒等可验
  if(lut.length!==size*size*size*3)throw new RangeError('lut 尺寸');
  const c=rgb.map(v=>clamp01(v)*(size-1)), i0=c.map(Math.floor),
        i1=i0.map((v,k)=>Math.min(size-1,v+1)), f=c.map((v,k)=>v-i0[k]);
  const at=(r,g,b,ch)=>lut[((b*size+g)*size+r)*3+ch];
  return [0,1,2].map(ch=>{let v=0;
    for(const [r,fr]of[[i0[0],1-f[0]],[i1[0],f[0]]])
    for(const [g,fg]of[[i0[1],1-f[1]],[i1[1],f[1]]])
    for(const [b,fb]of[[i0[2],1-f[2]],[i1[2],f[2]]])
      v+=at(r,g,b,ch)*fr*fg*fb; return v})}
export function identityLut(size){const lut=new Float32Array(size**3*3);let i=0;
  for(let b=0;b<size;b++)for(let g=0;g<size;g++)for(let r=0;r<size;r++){
    lut[i++]=r/(size-1);lut[i++]=g/(size-1);lut[i++]=b/(size-1)}return lut}
export const lutBlend=(rgb,graded,t)=>rgb.map((v,i)=>v+(graded[i]-v)*clamp01(t));
export function liftGammaGain(rgb,{lift=[0,0,0],gamma=[1,1,1],gain=[1,1,1]}={}){
  return rgb.map((v,i)=>{if(!(gamma[i]>0))throw new RangeError('gamma');
    const x=v*gain[i]+lift[i]*(1-v); return Math.sign(x)*Math.abs(x)**(1/gamma[i])})}
export function whiteBalanceGains(tempK,tint=0){ // 相对 6500K 中性, 冷暖+绿洋红
  fin(tempK,'temp'); if(tempK<1000||tempK>20000)throw new RangeError('temp 域');
  const t=tempK/6500; // 暖光(低K)需抬蓝压红校正
  return [Math.pow(t,0.6),1+tint*0.1,Math.pow(1/t,0.6)]}
export function unsharpAudit(kernel){ // 核和=1 保平场亮度, 中心>1 才锐化
  const sum=kernel.flat().reduce((a,b)=>a+b,0), c=kernel[1][1];
  return {sum,center:c,flatPreserved:Math.abs(sum-1)<1e-9,sharpens:c>1}}

// 5) SDF 粒子碰撞: 球/圆角盒/圆环解析 SDF+反弹摩擦
export const sdfSphere=(p,c,r)=>Math.hypot(p[0]-c[0],p[1]-c[1],p[2]-c[2])-r;
export function sdfRoundBox(p,c,half,rad){const q=[0,1,2].map(i=>Math.abs(p[i]-c[i])-half[i]);
  const o=Math.hypot(...q.map(v=>Math.max(v,0)));
  return o+Math.min(Math.max(...q),0)-rad}
export function sdfTorus(p,c,R,r){const dx=p[0]-c[0],dy=p[1]-c[1],dz=p[2]-c[2];
  return Math.hypot(Math.hypot(dx,dz)-R,dy)-r}
export function sdfNormal(sdf,p,eps=1e-4){const g=[0,1,2].map(i=>{
  const a=[...p],b=[...p];a[i]+=eps;b[i]-=eps;return sdf(a)-sdf(b)});
  const l=Math.hypot(...g)||1;return g.map(v=>v/l)}
export function sdfCollide(pos,vel,sdf,{restitution=0.5,friction=0.1}={}){
  const d=sdf(pos); if(d>=0)return{pos,vel,hit:false};
  const n=sdfNormal(sdf,pos), p2=pos.map((v,i)=>v-n[i]*d);
  const vn=vel[0]*n[0]+vel[1]*n[1]+vel[2]*n[2];
  let v2=[...vel];
  if(vn<0)v2=vel.map((v,i)=>v-(1+restitution)*vn*n[i]);
  const vn2=v2[0]*n[0]+v2[1]*n[1]+v2[2]*n[2];
  v2=v2.map((v,i)=>{const tang=v-vn2*n[i];return vn2*n[i]+tang*(1-friction)});
  return{pos:p2,vel:v2,hit:true,penetration:-d}}

// 6) 网格粒子化出生账 + 视差闪卡层偏移
export function meshParticleBirth(surfacePoint,surfaceVel,{inherit=1}={}){
  return{birth:[...surfacePoint],vel:surfaceVel.map(v=>v*inherit)}} // 保留出生位置供拖尾回溯
export const trailPoint=(birth,pos,t)=>birth.map((v,i)=>v+(pos[i]-v)*clamp01(t));
export function parallaxFoilOffset(viewAngleDeg,depth,{maxShift=0.08}={}){
  fin(viewAngleDeg,'angle');fin(depth,'depth'); // depth 0 表面 1 最深, 深层移多
  return Math.sin(viewAngleDeg*Math.PI/180)*depth*maxShift}
export const foilGlint=(viewAngleDeg,bladeAngleDeg,widthDeg=12)=>{
  const d=Math.abs(((viewAngleDeg-bladeAngleDeg+540)%360)-180);
  return Math.exp(-(d*d)/(2*widthDeg*widthDeg))}; // 金光沿刀锋: 角度对齐才亮
