// forms/tent @approx A 形脊杆帐篷:双坡微垂篷布+三角端+门洞活帘+脊杆/端杆
// +风绳地钉+地布+缝线压条。病灶:两块斜板拼三角棱柱=纸模型——篷布须有
// 脊线垂度(两端杆间悬链)、坡面内凹肚腹、缝线分幅、门洞进深与内暗面,
// 风绳有垂度且落点出帐外,地布裙边压住坡脚,剪影才读作"支起来的布"。
// 坐标:原点地面中心,脊线沿 Z,门朝 +Z。THREE 由调用方注入;
// 纯函数核(tentPlan/roofPoint/doorContains/guyPoints/seamStations)可单测。
// 参数:{width,length,height,color,trimColor,seed,sag,doorOpen(0-1),detail}
import{lerp,clamp,loft,merge,M4,stdMat,mesh}from'./kit.js';

// ---- 纯函数核 ----
// 尺寸钳制+派生量:门宽/门高不越三角端,垂度不越高度比例
export function tentPlan(o={}){
  const width=clamp(o.width??2.2,1.2,4),length=clamp(o.length??3,1.8,6);
  const height=clamp(o.height??1.6,.9,2.6);
  const sag=clamp(o.sag??.05,0,.14);
  const doorW=Math.min(width*.34,.78),doorH=height*.72,doorSideH=doorH*.72;
  return{width,length,height,sag,seed:o.seed??1,
    doorOpen:clamp(o.doorOpen??.75,0,1),detail:clamp(o.detail??1,.25,1),
    doorW,doorH,doorSideH,eaveY:.04,
    pitch:Math.atan2(height,width/2),
    slopeLen:Math.hypot(width/2,height),
    ridgeSag:height*sag,panelBelly:Math.min(width,height)*sag*.8};}
// 缝线站位:沿脊长等分幅宽约 .75m,站位 u∈(0,1) 不含两端
export function seamStations(plan){
  const n=Math.max(1,Math.round(plan.length/.75)-1),out=[];
  for(let i=1;i<=n;i++)out.push(i/(n+1));
  return out;}
// 坡面点:side=±1,u 沿脊 0(-Z 端)..1(+Z 门端),v 坡脚 0..脊 1。
// 脊线中段下垂 ridgeSag·sin(πu);坡面肚腹向内凹 panelBelly·sin(πv)·sin(πu)^.7;
// 微皱纹只在幅内(sin πv 门控),边缘/脊/坡脚恒精确落位。
export function roofPoint(plan,side,u,v){
  const ridgeY=plan.height-plan.ridgeSag*Math.sin(Math.PI*u);
  const x=lerp(side*plan.width/2,0,v);
  let y=lerp(plan.eaveY,ridgeY,v);
  const z=lerp(-plan.length/2,plan.length/2,u);
  const belly=plan.panelBelly*Math.sin(Math.PI*v)*Math.pow(Math.sin(Math.PI*u),.7);
  const wrinkle=.006*Math.sin(u*plan.length*9+plan.seed*3.1)*Math.sin(Math.PI*v)
    *Math.sin(Math.PI*u);
  // 内凹沿坡面法线反向(法线≈(side·sinPitch,cosPitch,0))
  const nx=side*Math.sin(plan.pitch),ny=Math.cos(plan.pitch);
  return[x-nx*(belly-wrinkle),y-ny*(belly-wrinkle),z];}
// 门洞判定(三角端平面坐标):竖边至 doorSideH 后斜收至门顶尖
export function doorContains(plan,x,y){
  if(y<0||y>plan.doorH||Math.abs(x)>plan.doorW/2)return false;
  if(y<=plan.doorSideH)return true;
  const t=(y-plan.doorSideH)/(plan.doorH-plan.doorSideH);
  return Math.abs(x)<=plan.doorW/2*(1-t);}
// 风绳垂线:二次 Bezier,中点下垂 sagAmt(绳长比例),端点精确
export function guyPoints(a,b,sagRatio=.06,n=6){
  const len=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
  const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2-len*sagRatio,(a[2]+b[2])/2];
  const out=[];
  for(let i=0;i<=n;i++){const t=i/n,s=1-t;
    out.push([s*s*a[0]+2*s*t*mid[0]+t*t*b[0],
      s*s*a[1]+2*s*t*mid[1]+t*t*b[1],
      s*s*a[2]+2*s*t*mid[2]+t*t*b[2]]);}
  return out;}
export const hexRgb=hex=>{const n=typeof hex==='number'?hex:parseInt(String(hex).replace('#',''),16);
  return[((n>>16)&255)/255,((n>>8)&255)/255,(n&255)/255];};

// ---- 几何 ----
export function tent(THREE,o={}){
  const plan=tentPlan(o),g=new THREE.Group();
  const base=hexRgb(o.color??0xb8573a),trim=o.trimColor??0x5d4630;
  const inner=base.map(c=>c*.42);
  const d=plan.detail;
  // 通用参数网格:fn(u,v)->[x,y,z],colFn(u,v,p)->[r,g,b]
  const grid=(nu,nv,fn,colFn,flip=false)=>{
    const pos=[],col=[],uv=[],idx=[];
    for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
      const u=i/nu,v=j/nv,p=fn(u,v);
      pos.push(p[0],p[1],p[2]);uv.push(u,v);
      const c=colFn(u,v,p);col.push(c[0],c[1],c[2]);}
    for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
      const a=j*(nu+1)+i,b=a+nu+1;
      if(flip)idx.push(a,b,a+1,a+1,b,b+1);
      else idx.push(a,a+1,b,a+1,b+1,b);}
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    geo.setIndex(idx);geo.computeVertexNormals();return geo;};
  const seams=seamStations(plan);
  // 篷布色:分幅微差+坡脚泥溅压暗+近缝线压暗+脊部提亮
  const flyCol=(side)=>(u,v)=>{
    const panel=Math.floor(u*(seams.length+1));
    let f=.94+((panel*37+plan.seed*11)%5)*.025;
    f*=lerp(.72,1,clamp(v*3.2,0,1));
    f*=lerp(1,1.07,clamp((v-.82)/.18,0,1));
    for(const s of seams)if(Math.abs(u-s)<.012)f*=.82;
    return base.map(c=>clamp(c*f,0,1.2));};
  const nu=Math.round(lerp(14,30,d)),nv=Math.round(lerp(6,12,d));
  const flyGeos=[1,-1].map(side=>({geo:grid(nu,nv,
    (u,v)=>roofPoint(plan,side,u,v),flyCol(side),side<0)}));
  const fly=mesh(THREE,merge(THREE,flyGeos),
    stdMat(THREE,0xffffff,.92,{vertexColors:true,side:THREE.DoubleSide}));
  fly.name='flysheet';g.add(fly);
  // 三角端:绝对站位网格,门端按 doorContains 挖洞(站位对齐门边/门顶)
  const endGeo=(front)=>{
    const W=plan.width,H=plan.height;
    const xs0=[-W/2,-W*.36,-plan.doorW/2,-plan.doorW/4,0,
      plan.doorW/4,plan.doorW/2,W*.36,W/2];
    const ys0=[0,plan.doorSideH*.5,plan.doorSideH,
      (plan.doorSideH+plan.doorH)/2,plan.doorH,H*.86,H];
    const densify=a=>a.flatMap((v,i)=>i<a.length-1?[v,(v+a[i+1])/2]:[v]);
    const xs=densify(xs0),ys=densify(ys0);
    const pos=[],col=[],uv=[],idx=[];
    const topY=x=>H*(1-Math.abs(x)/(W/2));
    ys.forEach((y,j)=>xs.forEach((x,i)=>{
      const yy=Math.min(y,topY(x));
      pos.push(x,yy,front?plan.length/2:-plan.length/2);
      uv.push(i/(xs.length-1),j/(ys.length-1));
      let f=lerp(.74,1.02,clamp(yy/H*1.6,0,1));
      // 背端通风口:顶心小三角区压暗
      if(!front&&Math.abs(x)<W*.09&&yy>H*.74&&yy<H*.9)f*=.45;
      col.push(...base.map(c=>clamp(c*f,0,1.2)));}));
    for(let j=0;j<ys.length-1;j++)for(let i=0;i<xs.length-1;i++){
      const cx=(xs[i]+xs[i+1])/2,cy=(ys[j]+ys[j+1])/2;
      if(front&&doorContains(plan,cx,cy))continue;
      const a=j*xs.length+i,b=a+xs.length;
      if(front)idx.push(a,a+1,b,a+1,b+1,b);
      else idx.push(a,b,a+1,a+1,b,b+1);}
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    geo.setIndex(idx);geo.computeVertexNormals();return geo;};
  const ends=mesh(THREE,merge(THREE,[{geo:endGeo(true)},{geo:endGeo(false)}]),
    stdMat(THREE,0xffffff,.92,{vertexColors:true,side:THREE.DoubleSide}));
  ends.name='ends';g.add(ends);
  // 门帘:铰链在左门边,doorOpen 折向帐外+帘面卷曲;内侧色深一档
  if(plan.doorOpen>.02){
    const hingeX=-plan.doorW/2,z0=plan.length/2;
    const flap=grid(8,8,(u,v)=>{
      const xc=hingeX+u*plan.doorW;
      const top=plan.doorH-Math.max(0,Math.abs(xc)-0)*
        (plan.doorH-plan.doorSideH)/(plan.doorW/2);
      const y=v*Math.max(top,.05);
      const th=plan.doorOpen*(1.55+.55*u);
      const dx=u*plan.doorW;
      return[hingeX+dx*Math.cos(th),y,z0+dx*Math.sin(th)+.015];},
      (u,v)=>base.map((c,i)=>clamp(lerp(c,inner[i],.35)*lerp(.8,1,v),0,1.2)));
    const flapMesh=mesh(THREE,flap,
      stdMat(THREE,0xffffff,.94,{vertexColors:true,side:THREE.DoubleSide}));
    flapMesh.name='doorFlap';g.add(flapMesh);}
  // 内暗面:门洞后退 .4m 的深色面,防看穿空壳;暖暗非纯黑
  const inGeo=new THREE.BufferGeometry();
  inGeo.setAttribute('position',new THREE.Float32BufferAttribute([
    -plan.width*.46,0,0,plan.width*.46,0,0,0,plan.height*.92,0],3));
  inGeo.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,.5,1],2));
  inGeo.computeVertexNormals();
  const interior=mesh(THREE,inGeo,
    stdMat(THREE,0x2a1d14,.98,{side:THREE.DoubleSide}));
  interior.position.set(0,0,plan.length/2-.45);
  interior.castShadow=false;interior.name='interior';g.add(interior);
  // 地布:略出坡脚的薄垫+四边压暗,承接门洞地面
  const sheet=mesh(THREE,new THREE.BoxGeometry(
    plan.width+.18,.025,plan.length+.2),
    stdMat(THREE,new THREE.Color(o.color??0xb8573a).lerp(new THREE.Color(0x4a3a2a),.55).multiplyScalar(.8),.96));
  sheet.position.y=.018;sheet.name='groundsheet';g.add(sheet);
  // 杆件:端杆(门/背外侧)+脊杆出头+杆头圆钮,木色合并一 mesh
  const woodGeos=[];
  const rod=(pts,r0,r1)=>woodGeos.push({geo:loft(THREE,
    pts.map(p=>new THREE.Vector3(p[0],p[1],p[2])),
    t=>lerp(r0,r1,t),{seg:Math.max(3,pts.length*2),rad:7})});
  for(const s of[1,-1])rod([[0,0,s*(plan.length/2-.08)],
    [0,plan.height+.02,s*(plan.length/2-.08)]],.028,.022);
  const ridgePts=[[0,plan.height+.045,-plan.length/2-.3]];
  for(let i=0;i<=4;i++){const u=i/4;
    ridgePts.push([0,plan.height-plan.ridgeSag*Math.sin(Math.PI*u)+.045,
      lerp(-plan.length/2,plan.length/2,u)]);}
  ridgePts.push([0,plan.height+.045,plan.length/2+.3]);
  rod(ridgePts,.026,.026);
  for(const s of[1,-1])woodGeos.push({geo:new THREE.SphereGeometry(.042,10,8),
    matrix:M4(THREE,0,plan.height+.05,s*(plan.length/2+.32))});
  const poles=mesh(THREE,merge(THREE,woodGeos),stdMat(THREE,0x8a6a48,.85));
  poles.name='poles';g.add(poles);
  // 缝线压条:坡面分幅缝+脊缝+坡脚包边,沿 roofPoint 外偏 .012
  const seamGeos=[];
  const cord=(pts,r=.011)=>seamGeos.push({geo:loft(THREE,
    pts.map(p=>new THREE.Vector3(p[0],p[1],p[2])),()=>r,
    {seg:Math.round(lerp(6,16,d)),rad:d>.5?5:4})});
  for(const side of[1,-1]){
    for(const s of seams){
      const pts=[];
      for(let i=0;i<=6;i++){const p=roofPoint(plan,side,s,i/6);
        pts.push([p[0]+side*.012,p[1]+.012,p[2]]);}
      cord(pts);}
    const hem=[];
    for(let i=0;i<=8;i++){const p=roofPoint(plan,side,i/8,.015);
      hem.push([p[0]+side*.01,p[1]+.008,p[2]]);}
    cord(hem,.013);}
  const ridgeCord=[];
  for(let i=0;i<=8;i++){const p=roofPoint(plan,1,i/8,1);
    ridgeCord.push([0,p[1]+.014,p[2]]);}
  cord(ridgeCord,.013);
  // 门边包条(拉链线):沿门洞轮廓
  const dz=plan.length/2+.012,dw=plan.doorW/2;
  cord([[-dw,0,dz],[-dw,plan.doorSideH,dz],[0,plan.doorH,dz],
    [dw,plan.doorSideH,dz],[dw,0,dz]],.013);
  const seamMesh=mesh(THREE,merge(THREE,seamGeos),stdMat(THREE,trim,.9));
  seamMesh.name='seams';g.add(seamMesh);
  // 风绳+地钉:脊端两根沿轴、坡脚四角+两侧中点外拉;绳垂线 loft
  const guyGeos=[],stakeGeos=[];
  const guys=[];
  for(const s of[1,-1])guys.push([[0,plan.height+.02,s*(plan.length/2+.26)],
    [0,.02,s*(plan.length/2+1.05)]]);
  for(const sx of[1,-1]){
    for(const sz of[1,-1])guys.push([[sx*plan.width/2,.1,sz*plan.length*.44],
      [sx*(plan.width/2+.72),.02,sz*(plan.length/2+.4)]]);
    guys.push([[sx*plan.width/2,.1,0],[sx*(plan.width/2+.85),.02,.18]]);}
  for(const[a,b]of guys){
    guyGeos.push({geo:loft(THREE,
      guyPoints(a,b,.05,6).map(p=>new THREE.Vector3(p[0],p[1],p[2])),
      ()=>.008,{seg:Math.round(lerp(5,12,d)),rad:4})});
    const tilt=Math.atan2(b[0]-a[0],b[2]-a[2]);
    stakeGeos.push({geo:new THREE.CylinderGeometry(.012,.02,.3,6),
      matrix:M4(THREE,b[0],.07,b[2],.5*Math.cos(tilt),0,-.5*Math.sin(tilt))});}
  const guyMesh=mesh(THREE,merge(THREE,guyGeos),stdMat(THREE,0xd8cbb2,.95));
  guyMesh.name='guys';guyMesh.castShadow=false;g.add(guyMesh);
  const stakes=mesh(THREE,merge(THREE,stakeGeos),stdMat(THREE,0x6b5138,.9));
  stakes.name='stakes';g.add(stakes);
  // 合并前的实际组成件，避免把一整批风绳当一根。
  for(const [m,n] of [[fly,flyGeos.length],[ends,2],[poles,woodGeos.length],
    [seamMesh,seamGeos.length],[guyMesh,guyGeos.length],[stakes,stakeGeos.length]])
    m.userData.partCount=n;
  // 宿主注入 materials/material-router.bindSurface。灰模阶段不调用。
  if(o.bindSurface){
    const slope=Math.hypot(plan.width/2,plan.height);
    for(const [m,kind,meters] of [[fly,'fabric',[slope,plan.length]],
      [ends,'fabric',[plan.width,plan.height]],[sheet,'fabric',[plan.width+.18,plan.length+.2]],
      [poles,'wood',[.12,plan.height]],[seamMesh,'fabric',[.07,slope]],
      [guyMesh,'fabric',[.03,plan.height]],[stakes,'metal',[.1,.3]],
      [g.getObjectByName('doorFlap'),'fabric',[plan.width/2,plan.height]]]){
      if(!m)continue;
      const old=m.material;
      o.bindSurface(THREE,m,kind,meters,{seed:o.seed,size:o.mapSize??128,color:old.color.getHex()});
      if(m.material!==old)old.dispose();
    }
  }
  g.userData.plan=plan;
  return g;}

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 tent 保留兼容。
export { tent as makeTent };
