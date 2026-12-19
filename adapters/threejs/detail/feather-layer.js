// detail/feather-layer @approx 羽片叠压:行列羽片瓦叠布局(鸟翼/身/尾)
// 病灶(pelican):翼面白团块——单面+贴图无叠压层次。真羽:行间压叠(上行压下行根部)、
// 羽片尖端外露、逐片角度/色差、飞羽长覆羽短。布局纯函数→变换表,几何由调用方实例化。
import{rng}from'../forms/kit.js';
// 翼面羽布局:rows行(根→尖),cols列(前缘→后缘);返回每片{pos,rotZ,len,wid,shade,row}
// 坐标:u沿翼展[0,span],v沿弦[0,chord];后缘飞羽更长
export function featherLayout({span=1.6,chord=0.55,rows=5,cols=14,seed=1,
  overlap=0.45,primaryBoost=0.7}={}){
  const rand=rng(seed),out=[];
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
    const u=c/(cols-1),v=r/(rows-1);                 // v=1后缘
    const len=chord/rows*(1+overlap)*(1+primaryBoost*v*v)*(0.92+rand()*0.16);
    out.push({x:u*span,y:-v*chord,z:(rows-r)*0.004, // 上行z高压下行根
      rotZ:-0.12-0.35*v+(rand()-.5)*0.06,             // 后掠角随后缘增
      len:+len.toFixed(3),wid:+(span/cols*1.25).toFixed(3),
      shade:+(0.88+rand()*0.2-0.1*v).toFixed(3),row:r,col:c});}
  return out;}
// 身羽:沿体表经纬小羽,胸密背疏;返回球面坐标变换(调用方贴合体型缩放)
export function bodyFeathers({count=260,seed=2,breastBoost=1.6}={}){
  const rand=rng(seed),out=[];let guard=count*30;
  while(out.length<count&&guard-->0){
    const th=rand()*Math.PI*2,ph=Math.acos(2*rand()-1);
    const breast=Math.max(0,Math.sin(ph)*Math.cos(th)); // 前胸方向
    if(rand()>0.45+0.55*breast*breastBoost/1.6)continue;
    out.push({theta:+th.toFixed(3),phi:+ph.toFixed(3),
      len:+(0.05+rand()*0.035).toFixed(3),shade:+(0.9+rand()*0.18).toFixed(3)});}
  return out;}
// 羽片几何:泪滴形平面(根窄尖圆),带中脊微折;THREE注入
export function featherGeometry(THREE,len=0.16,wid=0.045){
  const seg=6,pos=[],idx=[],uv=[];
  for(let i=0;i<=seg;i++){const t=i/seg;
    const w=wid*Math.sin(Math.PI*Math.min(1,t*1.15))*(1-t*0.25);
    pos.push(-w,t*len,0, 0,t*len,wid*0.18*(1-t), w,t*len,0); // 中脊隆起
    uv.push(0,t,0.5,t,1,t);}
  for(let i=0;i<seg;i++){const a=i*3;idx.push(a,a+3,a+1,a+1,a+3,a+4,a+1,a+4,a+2,a+2,a+4,a+5);}
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx);g.computeVertexNormals();return g;}
// 叠压审计:行间重叠率=1-行距/羽长,目标0.3-0.6;尖端外露检查
export function overlapRatio(layout,chord=0.55,rows=5){
  const rowGap=chord/(rows-1||1);
  const avgLen=layout.reduce((s,f)=>s+f.len,0)/layout.length;
  return{avgLen:+avgLen.toFixed(3),ratio:+(1-rowGap/avgLen).toFixed(2)};}
