// detail/section-terrain @bound 剖面地形:diorama浮岛块(草顶+地层剖面侧壁)
// 病灶(harukaze):Astra地形剖面/菜园完整,我方平面地+剪影山。diorama块=高度场顶面
// +四侧地层剖面(表土/黏土/岩层/基岩分带+层理扰动),边缘收分。纯数组核→THREE几何。
import{fbm}from'../systems/pbr-texture.js';
export const STRATA=[ // [名,色,厚度占比] 自上而下
  ['topsoil',[0.32,0.24,0.16],0.14],['clay',[0.55,0.38,0.24],0.24],
  ['sandstone',[0.72,0.58,0.38],0.3],['bedrock',[0.38,0.36,0.38],0.32]];
export function strataColor(t,seed=0,u=0){ // t深度比[0,1],层界噪声扰动
  const wob=(fbm(u,seed*0.13,4,2,seed)-0.5)*0.06;let acc=0;
  for(const[,c,th]of STRATA){acc+=th;if(t+wob<acc)return c;}
  return STRATA[STRATA.length-1][1];}
// 高度场顶面网格:positions/colors/indices;坡度分色(草/土/岩),hFn(x,z)→高
export function terrainTop({size=24,seg=48,hFn=null,seed=1,
  grass=[0.35,0.62,0.3],dirt=[0.5,0.38,0.24],rock=[0.45,0.44,0.46]}={}){
  const h=hFn||((x,z)=>(fbm(x/size+0.5,z/size+0.5,3,4,seed)-0.26)*9); // fbm实测[.10,.42]标定
  const pos=[],col=[],idx=[],hs=[];
  for(let j=0;j<=seg;j++)for(let i=0;i<=seg;i++){
    const x=(i/seg-0.5)*size,z=(j/seg-0.5)*size,y=h(x,z);hs.push(y);pos.push(x,y,z);}
  const at=(i,j)=>hs[Math.min(seg,Math.max(0,j))*(seg+1)+Math.min(seg,Math.max(0,i))];
  for(let j=0;j<=seg;j++)for(let i=0;i<=seg;i++){
    const slope=Math.hypot(at(i+1,j)-at(i-1,j),at(i,j+1)-at(i,j-1))/(2*size/seg);
    const c=slope>0.9?rock:slope>0.45?dirt:grass;
    const v=0.92+fbm(i/seg,j/seg,24,2,seed+9)*0.16;
    col.push(c[0]*v,c[1]*v,c[2]*v);}
  for(let j=0;j<seg;j++)for(let i=0;i<seg;i++){
    const a=j*(seg+1)+i,b=a+1,c2=a+seg+1,d=c2+1;idx.push(a,c2,b,b,c2,d);}
  return{positions:pos,colors:col,indices:idx,heights:hs,seg,size};}
// 剖面侧壁:沿顶面四边垂下depth,分层色+层理;返回同构数组(可与顶面合并)
export function sectionWalls(top,{depth=4,seed=1,rows=10}={}){
  const{positions,seg,size}=top,pos=[],col=[],idx=[];let base=0;
  const edgePoint=(side,t)=>{ // side0北1南2西3东,t∈[0,1]
    const i=Math.round(t*seg);
    const vi=side===0?i:side===1?seg*(seg+1)+i:side===2?i*(seg+1):i*(seg+1)+seg;
    return[positions[vi*3],positions[vi*3+1],positions[vi*3+2]];};
  for(let side=0;side<4;side++){
    for(let r=0;r<=rows;r++)for(let i=0;i<=seg;i++){
      const[x,y,z]=edgePoint(side,i/seg),t=r/rows;
      const taper=1-t*0.12; // 底部收分
      pos.push(x*taper,y-depth*t,z*taper);
      col.push(...strataColor(t,seed,i/seg));}
    for(let r=0;r<rows;r++)for(let i=0;i<seg;i++){
      const a=base+r*(seg+1)+i,b=a+1,c=a+seg+1,d=c+1;
      if(side===0||side===3)idx.push(a,b,c,b,d,c);else idx.push(a,c,b,b,c,d);}
    base+=(rows+1)*(seg+1);}
  return{positions:pos,colors:col,indices:idx};}
// THREE适配:顶面+侧壁合并单几何顶点色
export function dioramaBlock(THREE,opts={}){
  const top=terrainTop(opts),walls=sectionWalls(top,opts);
  const pos=[...top.positions,...walls.positions],col=[...top.colors,...walls.colors];
  const off=top.positions.length/3;
  const idx=[...top.indices,...walls.indices.map(i=>i+off)];
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.setIndex(idx);g.computeVertexNormals();
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.95});
  const mesh=new THREE.Mesh(g,mat);mesh.receiveShadow=true;
  return{mesh,topHeight:(x,z)=>{ // 供物件落位:双线性采样高度场
    const{seg,size,heights}=top;
    const fx=Math.min(seg-0.001,Math.max(0,(x/size+0.5)*seg));
    const fz=Math.min(seg-0.001,Math.max(0,(z/size+0.5)*seg));
    const i=Math.floor(fx),j=Math.floor(fz),tx=fx-i,tz=fz-j;
    const H=(a,b)=>heights[b*(seg+1)+a];
    return H(i,j)*(1-tx)*(1-tz)+H(i+1,j)*tx*(1-tz)+H(i,j+1)*(1-tx)*tz+H(i+1,j+1)*tx*tz;}};}
