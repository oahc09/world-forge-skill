// forms/rock @approx 岩壁/岩石:多倍频位移+层理分带顶点色+坡积裙+碎石。
// 病灶:噪声团块土豆——岩石须读出成岩结构(spec/geology-assets.md):
// 层理带(硬层凸/软层凹的差异侵蚀)、节理面感(flatShading 分面)、
// 顶面覆盖(苔/尘按法线朝上+斑块)、坡脚坡积裙(凹剖面)+碎石粒径外衰减。
// 变体:cliff 岩壁(竖面+顶台+侧收)/boulder 巨石/outcrop 露头簇(主石+肩石)。
// 坐标:原点地面中心,岩壁正面朝 +Z,底部埋入地下防悬空。
// THREE 由调用方注入;纯函数核(fbm3/strataBand/rockDisplacement/
// talusProfile/rockPlan)确定性可单测,同 seed 必同形。
// 参数:{variant,width,height,depth,seed,layerThickness,strata(0-1),
//   roughness,moss(0-1),talus(0-1),color,detail}
import{rng,lerp,clamp,merge,M4,stdMat,mesh}from'./kit.js';

// ---- 纯函数核 ----
// 晶格 hash->[0,1),整数格点确定性(同 kit hash3 同族,独立盐)。
// 哈希纪律:必须无符号右移 >>>，有符号 >> 做 n^(n>>16) 会清掉最高位，
// 输出恒 <0.5、均值 0.25(fbm 恒偏负、层理 hard 永达不到 pale 带)。
// 乘法走 Math.imul 防 float64 溢出丢低位。2026-12-17 修复后同种子
// 岩体形态会变(种子同、形态变)，旧截图/标定不可直接对照。
const hash3=(x,y,z,seed)=>{
  let n=(Math.imul(x|0,374761393)+Math.imul(y|0,668265263)
    +Math.imul(z|0,1442695041)+Math.imul(seed|0,974634211))|0;
  n=Math.imul(n^(n>>>13),1274126177);
  return((n^(n>>>16))>>>0)/4294967296;};
const smooth=t=>t*t*(3-2*t);
// 三线性值噪声->[0,1),连续可微近似,同位置同值(接缝不裂)
export function valueNoise3(x,y,z,seed=1){
  const xi=Math.floor(x),yi=Math.floor(y),zi=Math.floor(z);
  const xf=smooth(x-xi),yf=smooth(y-yi),zf=smooth(z-zi);
  const L=(a,b,t)=>a+(b-a)*t;
  return L(L(L(hash3(xi,yi,zi,seed),hash3(xi+1,yi,zi,seed),xf),
             L(hash3(xi,yi+1,zi,seed),hash3(xi+1,yi+1,zi,seed),xf),yf),
           L(L(hash3(xi,yi,zi+1,seed),hash3(xi+1,yi,zi+1,seed),xf),
             L(hash3(xi,yi+1,zi+1,seed),hash3(xi+1,yi+1,zi+1,seed),xf),yf),zf);}
// 多倍频 fbm->[-1,1]:低频定剪影/中频定块面/高频定糙面,振幅归一
export function fbm3(x,y,z,{octaves=4,seed=1,lacunarity=2.03,gain=.52}={}){
  let amp=1,f=1,sum=0,norm=0;
  for(let i=0;i<octaves;i++){
    sum+=amp*(valueNoise3(x*f+i*17.3,y*f+i*9.1,z*f-i*13.7,seed+i*101)*2-1);
    norm+=amp;amp*=gain;f*=lacunarity;}
  return clamp(sum/norm,-1,1);}
// 层理带:y(米)+倾角项 -> {index 带号, frac 带内位置, hard 硬度 0-1}
// 硬度由带号 hash 派生:硬带凸出/软带凹进(差异侵蚀),带厚是米制绝对量
export function strataBand(y,{layerThickness=.55,tilt=0,x=0,seed=1}={}){
  const s=(y+x*tilt)/Math.max(layerThickness,.05);
  const index=Math.floor(s);
  return{index,frac:s-index,hard:hash3(index,seed,7,seed)};}
// 层理位移量(米):硬带外凸、软带内凹,带界附近平滑过渡防锯齿台阶过硬
export function strataOffset(y,opts={}){
  const amp=opts.strataAmp??.09;
  const b=strataBand(y,opts);
  const edge=smooth(clamp(Math.min(b.frac,1-b.frac)/.18,0,1));
  return amp*(b.hard-.5)*2*edge;}
// 径向位移因子:dir 单位向量->半径乘子,多倍频+层理台阶,有界
export function rockDisplacement(dir,plan){
  const f=Math.min(plan.freq,1.85);
  const n=fbm3(dir[0]*f,dir[1]*f,dir[2]*f,{octaves:4,seed:plan.seed});
  const n2=fbm3(dir[0]*f*3.1+9,dir[1]*f*3.1,dir[2]*f*3.1,
    {octaves:2,seed:plan.seed+55});
  const ledge=strataOffset(dir[1]*plan.height*.5+plan.height*.5,
    {layerThickness:plan.layerThickness,seed:plan.seed,
     strataAmp:plan.strata*.10});
  return clamp(1+plan.roughness*(n*.32+n2*.10)+ledge,0.58,1.52);}
// 坡积裙剖面:t 0(贴岩脚)..1(裙边)->高度比例,凹曲线(休止角上陡下缓)
export const talusProfile=t=>Math.pow(clamp(1-t,0,1),1.55);
export function rockPlan(o={}){
  const variant=['cliff','boulder','outcrop'].includes(o.variant)?o.variant:'boulder';
  const height=clamp(o.height??(variant==='cliff'?7:2.2),.6,30);
  const width=clamp(o.width??height*(variant==='cliff'?1.7:1.25),.6,60);
  const depth=clamp(o.depth??height*(variant==='cliff'?.62:1.0),.5,40);
  return{variant,width,height,depth,seed:o.seed??1,
    layerThickness:clamp(o.layerThickness??.55,.12,3),
    strata:clamp(o.strata??.8,0,1),roughness:clamp(o.roughness??1,.2,2),
    moss:clamp(o.moss??.35,0,1),talus:clamp(o.talus??.8,0,1),
    detail:clamp(o.detail??1,.25,1),
    freq:clamp(3.2/Math.max(height,1)*2.2,1.1,3.4)};}
export const hexRgb=hex=>{const n=typeof hex==='number'?hex:parseInt(String(hex).replace('#',''),16);
  return[((n>>16)&255)/255,((n>>8)&255)/255,(n&255)/255];};

// ---- 几何 ----
export function rock(THREE,o={}){
  const plan=rockPlan(o),R=rng(plan.seed*31337+3),g=new THREE.Group();
  const base=hexRgb(o.color??0x7a6f60);
  const warm=[.55,.44,.34],pale=[.66,.62,.56],mossC=[.24,.38,.18],soil=[.36,.3,.24];
  // 顶点色:层理带交替(基色/暖带/浅带)+带内渐变+凹处压暗+顶苔+脚土
  const colorAt=(x,y,z,ny,shade=1)=>{
    const b=strataBand(y,{layerThickness:plan.layerThickness,
      tilt:.06,x,seed:plan.seed});
    const bandPick=b.hard<.34?warm:b.hard>.72?pale:base;
    let c=base.map((v,i)=>lerp(v,bandPick[i],plan.strata*.68));
    const f=(.82+.3*b.frac)*shade;
    c=c.map(v=>v*f);
    const patch=fbm3(x*.55,y*.55,z*.55,{octaves:3,seed:plan.seed+9});
    const mossK=plan.moss*clamp((ny-.45)/.5,0,1)*clamp(patch*1.6+.35,0,1);
    c=c.map((v,i)=>lerp(v,mossC[i],mossK*.8));
    const soilK=clamp(1-y/Math.max(plan.height*.16,.3),0,1);
    c=c.map((v,i)=>lerp(v,soil[i],soilK*.55));
    return c.map(v=>clamp(v,0,1.15));};
  const paint=(geo,shadeFn=null)=>{
    geo.computeVertexNormals();
    const p=geo.attributes.position,n=geo.attributes.normal,col=[];
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const sh=shadeFn?shadeFn(x,y,z):1;
      col.push(...colorAt(x,y,z,n.getY(i),sh));}
    geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    return geo;};
  // 巨石体:二十面体径向位移+椭球缩放+底面压平埋地
  const boulderGeo=(w,h,dep,seedOff)=>{
    const det=plan.detail>.6?3:2;
    const geo=new THREE.IcosahedronGeometry(.5,det);
    const p=geo.attributes.position;
    const sub={...plan,height:h,seed:plan.seed+seedOff};
    const Rc=rng(plan.seed*7717+seedOff*131+1),cuts=[];
    for(let i=0;i<4;i++){
      const a=Rc()*Math.PI*2,e=(Rc()-.35)*.9;
      cuts.push({n:new THREE.Vector3(Math.cos(a)*Math.cos(e),Math.sin(e),
        Math.sin(a)*Math.cos(e)),d:.30+Rc()*.16});}
    for(let i=0;i<p.count;i++){
      const v=new THREE.Vector3(p.getX(i),p.getY(i),p.getZ(i));
      const dir=v.clone().normalize();
      const r=rockDisplacement([dir.x,dir.y,dir.z],sub);
      v.multiplyScalar(r);
      for(const cut of cuts){
        const dist=v.dot(cut.n);
        if(dist>cut.d)v.addScaledVector(cut.n,-(dist-cut.d)*.92);}
      v.x*=w;v.y*=h*1.16;v.z*=dep;
      if(v.y<-h*.34)v.y=-h*.34+(v.y+h*.34)*.25;
      p.setXYZ(i,v.x,v.y+h*.40,v.z);}
    return paint(geo,(x,y,z)=>.86+.22*fbm3(x*1.4,y*1.4,z*1.4,
      {octaves:2,seed:plan.seed+31}));};
  let rockGeo;
  if(plan.variant==='boulder'){
    rockGeo=boulderGeo(plan.width,plan.height,plan.depth,0);
  }else if(plan.variant==='outcrop'){
    const parts=[{geo:boulderGeo(plan.width*.72,plan.height,plan.depth*.8,0)}];
    const shoulders=3;
    for(let i=0;i<shoulders;i++){
      const a=i/shoulders*Math.PI*2+R()*1.2;
      const sw=plan.width*(.34+R()*.2),sh=plan.height*(.42+R()*.3);
      parts.push({geo:boulderGeo(sw,sh,sw*.85,(i+1)*17),
        matrix:M4(THREE,Math.cos(a)*plan.width*.34,0,
          Math.sin(a)*plan.depth*.3,0,R()*6.28,0)});}
    rockGeo=merge(THREE,parts);
  }else{
    // 岩壁:正面网格(层理台阶+fbm+两侧回卷)+顶台+背面+侧面,闭合体
    const nx=Math.round(lerp(16,30,plan.detail));
    const ny=Math.round(lerp(10,18,plan.detail));
    const W=plan.width,H=plan.height,D=plan.depth;
    const frontZ=(x,y)=>{
      const ty=clamp(y/H,0,1),tx=Math.abs(x)/(W/2);
      let z=D/2*(1-.16*ty+.10*Math.sin(ty*Math.PI));
      z-=Math.pow(tx,3.2)*D*.52;
      z+=strataOffset(y,{layerThickness:plan.layerThickness,tilt:.06,x,
        seed:plan.seed,strataAmp:plan.strata*Math.min(.16,H*.02)});
      z+=fbm3(x*plan.freq*.8,y*plan.freq*.8,plan.seed,
        {octaves:4,seed:plan.seed})*Math.min(.85,H*.115)*plan.roughness;
      const warp=x+fbm3(y*.35,plan.seed,3,{octaves:2,seed:plan.seed+41})*.9;
      const jf=Math.abs(((warp/1.65)%1+1)%1-.5)*2;
      z-=Math.pow(1-jf,10)*Math.min(.22,H*.03)*plan.strata;
      z+=fbm3(x*plan.freq*2.6,y*plan.freq*2.6,4,
        {octaves:2,seed:plan.seed+77})*Math.min(.14,H*.02);
      return z;};
    const patches=[];
    const patch=(nu,nv,fn,flip=false)=>{
      const pos=[],uv=[],idx=[];
      for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
        const p=fn(i/nu,j/nv);
        pos.push(p[0],p[1],p[2]);uv.push(i/nu,j/nv);}
      for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
        const a=j*(nu+1)+i,b=a+nu+1;
        if(flip)idx.push(a,b,a+1,a+1,b,b+1);
        else idx.push(a,a+1,b,a+1,b+1,b);}
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      geo.setIndex(idx);patches.push({geo});};
    const topY=x=>H*(1+.045*fbm3(x*plan.freq*.7,plan.seed,6,
      {octaves:2,seed:plan.seed+13}))
      -Math.pow(Math.abs(x)/(W/2),3)*H*.10;
    patch(nx,ny,(u,v)=>{
      const x=lerp(-W/2,W/2,u),y=lerp(-H*.12,topY(x),v);
      return[x,y,frontZ(x,Math.max(y,0))];});
    patch(nx,6,(u,v)=>{
      const x=lerp(-W/2,W/2,u);
      const zf=frontZ(x,H),z=lerp(zf,-D/2,v);
      const y=lerp(topY(x),H*.96,v)+Math.sin(v*Math.PI)*H*.03
        +fbm3(x*plan.freq,v*3,8,{octaves:2,seed:plan.seed+3})*H*.025;
      return[x,y,z];},true);
    patch(nx,4,(u,v)=>{
      const x=lerp(-W/2,W/2,u),y=lerp(-H*.12,H,v);
      return[x,y,-D/2+fbm3(x*plan.freq,y*plan.freq,12,
        {octaves:2,seed:plan.seed+5})*H*.03];},true);
    for(const s of[1,-1])patch(6,ny,(u,v)=>{
      const x=s*W/2,y=lerp(-H*.12,H,v);
      const z=lerp(frontZ(x,Math.max(y,0)),-D/2,u);
      return[x,y,z];},s<0);
    rockGeo=paint(merge(THREE,patches),(x,y,z)=>.88+.2*fbm3(
      x*1.2,y*1.2,z*1.2,{octaves:2,seed:plan.seed+31}));
  }
  const rockMesh=mesh(THREE,rockGeo,
    stdMat(THREE,0xffffff,.96,{vertexColors:true,flatShading:true}));
  rockMesh.name='rock';g.add(rockMesh);
  // 坡积裙:椭圆环凹剖面+径向噪声,碎石色带+斑点
  if(plan.talus>.02){
    const seg=48,rings=5;
    const talusW=Math.min(plan.height*(plan.variant==='cliff'?.30:.38),
      plan.width*.24)*plan.talus+.15;
    const talusH=plan.height*(plan.variant==='cliff'?.15:.30)*plan.talus;
    const rx0=plan.width*(plan.variant==='cliff'?.5:.42);
    const rz0=plan.depth*(plan.variant==='cliff'?.55:.42);
    const pos=[],col=[],uv=[],idx=[];
    for(let j=0;j<=rings;j++)for(let i=0;i<=seg;i++){
      const a=i/seg*Math.PI*2,t=j/rings;
      const jitter=1+.16*fbm3(Math.cos(a)*2.2,Math.sin(a)*2.2,t*2,
        {octaves:2,seed:plan.seed+21});
      const rx=(rx0+talusW*t)*jitter,rz=(rz0+talusW*t)*jitter;
      const y=talusH*talusProfile(t)-.04
        +.03*fbm3(a*3,t*5,0,{octaves:2,seed:plan.seed+23});
      pos.push(Math.cos(a)*rx,y,Math.sin(a)*rz);
      uv.push(i/seg,t);
      const speck=.8+.35*hash3(i,j,plan.seed,plan.seed);
      const c=base.map((v,k)=>lerp(v,pale[k],.45)*speck);
      col.push(...c.map(v=>clamp(v,0,1.1)));}
    for(let j=0;j<rings;j++)for(let i=0;i<seg;i++){
      const a=j*(seg+1)+i,b=a+seg+1;
      idx.push(a,b,a+1,a+1,b,b+1);}
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    geo.setIndex(idx);geo.computeVertexNormals();
    const talusMesh=mesh(THREE,geo,
      stdMat(THREE,0xffffff,.98,{vertexColors:true,flatShading:true}));
    talusMesh.name='talus';g.add(talusMesh);
    // 碎石:实例化小石,贴裙面散布,粒径随离岩距离衰减
    const nStone=Math.round(lerp(24,90,plan.detail)*plan.talus);
    const stoneGeo=new THREE.IcosahedronGeometry(.5,0);
    {const p=stoneGeo.attributes.position;
     for(let i=0;i<p.count;i++){
       const v=new THREE.Vector3(p.getX(i),p.getY(i),p.getZ(i));
       const dir=v.clone().normalize();
       v.multiplyScalar(rockDisplacement([dir.x,dir.y,dir.z],
         {...plan,height:1,seed:plan.seed+99}));
       p.setXYZ(i,v.x,v.y*.72,v.z);}
     stoneGeo.computeVertexNormals();}
    const stones=new THREE.InstancedMesh(stoneGeo,
      stdMat(THREE,0xffffff,.97,{flatShading:true}),nStone);
    const cc=new THREE.Color();
    for(let i=0;i<nStone;i++){
      const a=R()*Math.PI*2,t=Math.pow(R(),1.4);
      const rx=(rx0+talusW*t)*.94,rz=(rz0+talusW*t)*.94;
      const s=Math.min(lerp(plan.height*.055,plan.height*.016,t),.30)*(.6+R()*.9);
      const y=talusH*talusProfile(t)+s*.18;
      stones.setMatrixAt(i,M4(THREE,Math.cos(a)*rx,y,Math.sin(a)*rz,
        R()*3,R()*6.28,R()*3,s,s*(.6+R()*.5),s));
      const f=.55+R()*.45;
      stones.setColorAt(i,cc.setRGB(base[0]*f,base[1]*f,base[2]*f));}
    stones.castShadow=true;stones.receiveShadow=true;
    stones.name='scree';g.add(stones);}
  g.userData.plan=plan;
  return g;}

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 rock 保留兼容。
export { rock as makeRock };
