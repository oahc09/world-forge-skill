// forms/grass-clump @approx 草丛:弯叶带簇(非锥体阵列),实例化友好。
// 病灶:锥体/尖刺阵列读作刺猬——草叶是薄带:二次 Bezier 中心线基竖直
// 尖弯垂、宽度 (1-t)^.8 收分、V 形折截面(中脉谷两翼)、根暗尖亮渐变,
// 簇内叶长/倾角/方位分层(外圈垂/内圈扬)留负空间。
// 与 systems/grass-system 分工:grass-system 是相机锚定大面积草地;
// 本件是单簇形体件(路边/岩脚/营地前景),几何可直接 InstancedMesh 复用,
// 顶点带 aT(叶程)/aPhase(逐叶相位)供场景层注入风弯(弯量∝aT²)。
// 坐标:原点簇心地面。THREE 由调用方注入;纯函数核(bladePlan/bladePoint/
// bladeColor/clumpPlacements)确定性可单测。
// 参数:{radius,height,blades,seed,color,dry(0-1 枯尖比),seedHeads(0-1),detail}
import{rng,lerp,clamp,merge,M4,stdMat,mesh}from'./kit.js';

// ---- 纯函数核 ----
export function clumpPlan(o={}){
  return{radius:clamp(o.radius??.32,.08,1.5),
    height:clamp(o.height??.55,.12,2.2),
    blades:Math.round(clamp(o.blades??46,6,220)),
    seed:o.seed??1,dry:clamp(o.dry??.25,0,1),
    seedHeads:clamp(o.seedHeads??.3,0,1),
    detail:clamp(o.detail??1,.25,1)};}
// 叶宽收分:基 1->尖 0,指数<1 中段饱满(同 grass-system 口径)
export const bladeWidthProfile=t=>Math.pow(clamp(1-t,0,1),.8);
// 逐叶描述子:外圈叶更长更垂、内圈短而扬;全部量由 seed 流派生
export function bladePlan(plan){
  const R=rng(plan.seed*27183+5),out=[];
  for(let i=0;i<plan.blades;i++){
    const ring=Math.pow(R(),.65);
    const angle=R()*Math.PI*2;
    out.push({
      angle,r:plan.radius*ring,
      height:plan.height*(1.02-ring*.34)*(.72+R()*.55),
      width:plan.height*.045*(.75+R()*.6),
      lean:.16+ring*.62+R()*.34,
      leanDir:angle+(R()-.5)*1.1,
      twist:(R()-.5)*1.5,fold:.35+R()*.4,
      hueJitter:(R()-.5)*.14,phase:R()});}
  return out;}
// 叶面点:blade 描述子,t 叶程 0..1,side -1/0/1(V 折三站)。
// 中心线二次 Bezier:基点->控制(竖直)->尖(外倾下垂);宽度沿程收分,
// 尖端三站汇合;折面把两翼向背侧压 fold·半宽。
export function bladePoint(blade,t,side=0){
  const bx=Math.cos(blade.angle)*blade.r,bz=Math.sin(blade.angle)*blade.r;
  const lx=Math.cos(blade.leanDir),lz=Math.sin(blade.leanDir);
  const tipOut=blade.height*blade.lean*.72;
  const tipY=blade.height*(1-blade.lean*blade.lean*.34);
  const s=1-t;
  const cx=bx+lx*tipOut*t*t,cz=bz+lz*tipOut*t*t;
  const cy=2*s*t*blade.height*.72+t*t*tipY;
  const half=blade.width*.5*bladeWidthProfile(t);
  const tw=blade.twist*t;
  const px=-lz*Math.cos(tw),pz=lx*Math.cos(tw);
  const back=blade.fold*Math.abs(side)*half;
  return[cx+px*side*half-lx*back,
    cy+Math.sin(tw)*side*half*.6,
    cz+pz*side*half-lz*back];}
export const hexRgb=hex=>{const n=typeof hex==='number'?hex:parseInt(String(hex).replace('#',''),16);
  return[((n>>16)&255)/255,((n>>8)&255)/255,(n&255)/255];};
// 叶色:根深绿(接地 AO)->尖黄绿,dry 把尖端推向枯黄;逐叶色相抖动
export function bladeColor(plan,blade,t,baseHex=0x4d7a34){
  const base=hexRgb(baseHex);
  const root=base.map(c=>c*.38),tip=base.map(c=>clamp(c*1.55+.1,0,1.15));
  let c=root.map((v,i)=>lerp(v,tip[i],Math.pow(t,.75)));
  const dryK=plan.dry*clamp((t-.68)/.32,0,1);
  const straw=[.76,.64,.34];
  c=c.map((v,i)=>lerp(v,straw[i],dryK*.85));
  const f=1+blade.hueJitter;
  return[clamp(c[0]*(2-f),0,1.15),clamp(c[1]*f,0,1.15),clamp(c[2]*(2-f),0,1.15)];}
// 簇散布位:抖动网格(防重叠成团/防规则阵列),确定性;返回 [{x,z,scale,rotY,tint}]
export function clumpPlacements({seed=1,count=40,radius=6,spacing=null}={}){
  const R=rng(seed*49999+11),out=[];
  const cell=spacing??(radius*2/Math.ceil(Math.sqrt(count)));
  const n=Math.ceil(Math.sqrt(count));
  for(let j=0;j<n&&out.length<count;j++)for(let i=0;i<n&&out.length<count;i++){
    const x=-radius+cell*(i+.5)+(R()-.5)*cell*.72;
    const z=-radius+cell*(j+.5)+(R()-.5)*cell*.72;
    if(Math.hypot(x,z)>radius)continue;
    out.push({x,z,scale:.75+R()*.6,rotY:R()*Math.PI*2,tint:.82+R()*.36});}
  // 圆域裁剪后不足 count 时随机补齐(count 是保证值非上限)
  while(out.length<count){
    const a=R()*Math.PI*2,r=radius*Math.sqrt(R())*.96;
    out.push({x:Math.cos(a)*r,z:Math.sin(a)*r,
      scale:.75+R()*.6,rotY:R()*Math.PI*2,tint:.82+R()*.36});}
  return out;}

// ---- 几何 ----
// 单簇合并几何(顶点色+aT+aPhase),可直接喂 InstancedMesh 批量复用
export function grassClumpGeometry(THREE,o={}){
  const plan=clumpPlan(o),blades=bladePlan(plan);
  const seg=Math.round(lerp(3,5,plan.detail));
  const pos=[],col=[],uv=[],aT=[],aPhase=[],idx=[];
  let base=0;
  for(const blade of blades){
    for(let j=0;j<=seg;j++){
      const t=j/seg;
      for(const side of[-1,0,1]){
        const p=bladePoint(blade,t,side);
        pos.push(p[0],p[1],p[2]);
        const c=bladeColor(plan,blade,t,o.color);
        const edge=side===0?1.06:.9;
        col.push(clamp(c[0]*edge,0,1.15),clamp(c[1]*edge,0,1.15),
          clamp(c[2]*edge,0,1.15));
        uv.push((side+1)/2,t);aT.push(t);aPhase.push(blade.phase);}}
    for(let j=0;j<seg;j++)for(let k=0;k<2;k++){
      const a=base+j*3+k,b=a+3;
      idx.push(a,b,a+1,a+1,b,b+1);}
    base+=(seg+1)*3;}
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('aT',new THREE.Float32BufferAttribute(aT,1));
  geo.setAttribute('aPhase',new THREE.Float32BufferAttribute(aPhase,1));
  geo.setIndex(idx);geo.computeVertexNormals();
  geo.userData={plan,blades};
  return geo;}
export function grassClump(THREE,o={}){
  const plan=clumpPlan(o),g=new THREE.Group();
  const geo=grassClumpGeometry(THREE,o);
  const bladesMesh=mesh(THREE,geo,
    stdMat(THREE,0xffffff,.92,{vertexColors:true,side:THREE.DoubleSide}));
  bladesMesh.castShadow=false;
  bladesMesh.name='blades';g.add(bladesMesh);
  // 根冠:压扁暗色团压住叶基,防叶从地面凭空长出
  const crown=mesh(THREE,new THREE.SphereGeometry(plan.radius*.62,12,8),
    stdMat(THREE,new THREE.Color(o.color??0x4d7a34).multiplyScalar(.34),.98));
  crown.scale.set(1,.16,1);crown.position.y=.008;
  crown.castShadow=false;crown.name='crown';g.add(crown);
  // 穗头:高叶子集顶端小纺锤,枯黄;茎由叶本身充当,只加穗
  if(plan.seedHeads>.02){
    const R=rng(plan.seed*8191+3),heads=[];
    for(const blade of geo.userData.blades){
      if(blade.height<plan.height*.92||R()>plan.seedHeads)continue;
      const tip=bladePoint(blade,.97,0);
      const s=plan.height*.085*(.8+R()*.5);
      heads.push({geo:new THREE.SphereGeometry(.5,7,6),
        matrix:M4(THREE,tip[0],tip[1]+s*.4,tip[2],
          Math.cos(blade.leanDir)*.5,0,-Math.sin(blade.leanDir)*.5,
          s*.42,s,s*.42)});}
    if(heads.length){
      const headMesh=mesh(THREE,merge(THREE,heads),
        stdMat(THREE,0xc9a95e,.95));
      headMesh.castShadow=false;headMesh.name='seedHeads';g.add(headMesh);}}
  g.userData.plan=plan;
  return g;}
// 批量实例化:一份簇几何+placements -> 单 InstancedMesh(逐簇缩放/转/色差)
// o:{placements|seed,count,radius,spacing 散布域,clump:{...簇参数},groundY}
// 散布 radius 与簇 radius 分开传,勿混(混传簇会被散布半径撑大)
export function scatterGrassClumps(THREE,o={}){
  const placements=o.placements??clumpPlacements(o);
  const geo=grassClumpGeometry(THREE,o.clump??{});
  const inst=new THREE.InstancedMesh(geo,
    stdMat(THREE,0xffffff,.92,{vertexColors:true,side:THREE.DoubleSide}),
    placements.length);
  const cc=new THREE.Color();
  placements.forEach((p,i)=>{
    const y=o.groundY?o.groundY(p.x,p.z):0;
    inst.setMatrixAt(i,M4(THREE,p.x,y,p.z,0,p.rotY??0,0,p.scale??1));
    const tint=p.tint??1;
    inst.setColorAt(i,cc.setRGB(tint,tint,tint));});
  inst.receiveShadow=true;inst.castShadow=false;
  inst.name='grassClumps';
  return inst;}

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 grassClump 保留兼容。
export { grassClump as makeGrassClump };
