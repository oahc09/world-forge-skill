// forms/person @approx 人物:比例骨架(头身比/肩宽/关节弯折)+长袍褶皱放样,非斗篷锥体
// 细节:面部五官(眼/眉/鼻/唇/耳/发际)+领口袖口下摆饰边+腰带扣/腰包+手指+鞋+袖褶+头饰多层缠绕
// 姿态 stand/walk/carry/sit;头饰 turban/hood/cap/none;袍色/肤色参数化。
// sit=盘腿:躯干下沉 .30H(原点仍地面,坐高约 .78H),大腿外展/小腿交叉贴地/足背外翻,
// 袍摆加宽成坐袍 puddle 覆腿根,前开叉露交叉小腿与鞋;弃椅子坐(大腿水平+小腿垂直悬空)。
// 各材质桶 mesh 带 name(cloth/skin/hw/…),供场景夜景材质重绑按名映射。
// 参数:{height,seed,pose,headwear,robe,skin,robeLen(0短衣-1长袍)} 返回 Group,原点在脚底
import{rng,lerp,profile,loft,merge,M4,displace,stdMat,mesh}from'./kit.js';
export function person(THREE,{height=1.72,seed=1,pose='stand',headwear='turban',
    robe=0x7a4a3a,skin=0xb07a52,robeLen=.85}={}){
  const R=rng(seed*31+5),g=new THREE.Group(),H=height,u=H/1.72;
  const sit=pose==='sit',DY=sit?-H*.30:0; // sit 躯干下沉,腿盘于地面
  const hipY=H*.52+DY,shY=H*.82+DY,headR=H*.082,r=headR;
  const lean=pose==='walk'?.10:pose==='carry'?.05:0,hz=lean*u; // hz=头/肩前倾 z
  const bun=R()<.5,pouchSide=R()<.5?-1:1,braceletSide=R()<.5?-1:1;
  // 按材质分桶合并:cloth/暗褶/肤/肤影(唇耳窝)/深色(发眉眼底)/眼白/饰边/皮革/金属/头饰/头饰影
  const cloth=[],clothShade=[],skinParts=[],shade=[],dark=[],eyeW=[],
        trim=[],leather=[],metal=[],hw=[],hwShade=[];
  const V=(x,y,z)=>new THREE.Vector3(x,y,z);
  const ball=(a,rr,x,y,z,sx=1,sy=1,sz=1,rx=0,ry=0,rz=0)=>a.push(
    {geo:new THREE.SphereGeometry(rr,9,6),matrix:M4(THREE,x,y,z,rx,ry,rz,sx,sy,sz)});
  const box=(a,w,h,d,x,y,z,rx=0,ry=0,rz=0)=>a.push(
    {geo:new THREE.BoxGeometry(w,h,d),matrix:M4(THREE,x,y,z,rx,ry,rz)});
  const tor=(a,rr,tb,x,y,z,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1)=>a.push(
    {geo:new THREE.TorusGeometry(rr,tb,6,16),matrix:M4(THREE,x,y,z,rx,ry,rz,sx,sy,sz)});
  const tube=(a,pts,r0,r1,seg=8,rad=6)=>a.push({geo:loft(THREE,pts,
    profile([[0,r0],[1,r1]]),{seg,rad})});
  // 右手系基矩阵:X×Y=Z,防镜像翻面;axisMat 让环面轴(Z)对齐 dir(袖口/褶环/手镯)
  const basis=(pos,X,Y,Z,sx=1,sy=1,sz=1)=>{const m=new THREE.Matrix4().makeBasis(
    X.clone().multiplyScalar(sx),Y.clone().multiplyScalar(sy),Z.clone().multiplyScalar(sz));
    m.setPosition(pos);return m;};
  const axisMat=(pos,dir,sx=1,sy=1,sz=1)=>{const Z=dir.clone().normalize();
    const X=new THREE.Vector3().crossVectors(Math.abs(Z.y)<.9?V(0,1,0):V(1,0,0),Z).normalize();
    return basis(pos,X,new THREE.Vector3().crossVectors(Z,X),Z,sx,sy,sz);};
  const ringAt=(a,pos,dir,rr,tb,squash=1)=>a.push(
    {geo:new THREE.TorusGeometry(rr,tb,6,14),matrix:axisMat(pos,dir,1,1,squash)});

  // ---- 长袍/下装:lathe 剖面(腰收-胯放-摆张)+角向褶皱位移,摆口不规则
  const robeTop=lerp(hipY,shY-.06*u,robeLen),
        hemY=sit?H*.012:lerp(H*.30,H*.045,robeLen); // sit 摆口贴地
  // A 字剖面:摆张 .148H→腰收 .070H(腰带下),中段不再等半径圆柱;腰凹加深加宽
  const robeR=t=>(lerp(H*(sit?.215:.148),H*.076,Math.pow(t,.62)) // sit 摆加宽覆盘腿
    -.020*H*Math.exp(-Math.pow((t-.80)*3.4,2)))*(1+.12*Math.sin(t*Math.PI)*(1-robeLen*.4));
  const foldK=(t,a)=>1+.075*(1-t)*Math.sin(a*9+seed)+.04*(1-t)*Math.sin(a*17+seed*2);
  const foldGeo=geo=>{const p=geo.attributes.position; // 褶皱:半径随角度正弦调制,越靠摆越大
    for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const a=Math.atan2(z,x),ft=1-(y-hemY)/Math.max(.01,robeTop-hemY);
      const k=foldK(1-ft,a);
      p.setX(i,x*k);p.setZ(i,z*k);}geo.computeVertexNormals();return geo;};
  // 前开叉:删去前中楔形三角(摆口半角 .36rad 向开叉顶收至 0),露腿/鞋;短衣不开
  const slitT=.36,slitHalf=.36;
  const cutSlit=geo=>{if(robeLen<=.3)return geo;
    const g=geo.index?geo.toNonIndexed():geo,p=g.attributes.position;
    const keep=[];for(let i=0;i<p.count;i+=3){
      const cx=(p.getX(i)+p.getX(i+1)+p.getX(i+2))/3,
            cy=(p.getY(i)+p.getY(i+1)+p.getY(i+2))/3,
            cz=(p.getZ(i)+p.getZ(i+1)+p.getZ(i+2))/3;
      const t=(cy-hemY)/Math.max(.01,robeTop-hemY);
      let d=Math.abs(Math.atan2(cz,cx)-Math.PI/2);if(d>Math.PI)d=2*Math.PI-d;
      if(!(t<slitT&&d<slitHalf*(1-t/slitT)))keep.push(i);}
    const out=new THREE.BufferGeometry();
    for(const name of['position','normal','uv']){const at=g.attributes[name];
      if(!at)continue;const arr=new Float32Array(keep.length*3*at.itemSize);
      keep.forEach((vi,k)=>{for(let j=0;j<3;j++)for(let c=0;c<at.itemSize;c++)
        arr[(k*3+j)*at.itemSize+c]=at.array[(vi+j)*at.itemSize+c];});
      out.setAttribute(name,new THREE.BufferAttribute(arr,at.itemSize));}
    return out;};
  const robePts=[];for(let i=0;i<=16;i++){const t=i/16;
    robePts.push(new THREE.Vector2(robeR(t),lerp(hemY,robeTop,t)));}
  cloth.push({geo:cutSlit(foldGeo(new THREE.LatheGeometry(robePts,40))),
    matrix:M4(THREE,0,0,0,lean*.4,0,0,1,1,.82)});
  // 下摆饰边:贴合褶皱的 lathe 带(同 foldGeo 调制,不悬空不埋没)+上一道细线,随开叉断开
  for(const[t0,t1]of[[0,.05],[.075,.095]]){const pts=[t0,t1].map(t=>
      new THREE.Vector2(robeR(t)*1.015+H*.002,lerp(hemY,robeTop,t)));
    trim.push({geo:cutSlit(foldGeo(new THREE.LatheGeometry(pts,40))),
      matrix:M4(THREE,0,0,0,lean*.4,0,0,1,1,.82)});}
  // 躯干前表面 z(饰边/纽扣贴合用):躯干与长袍取外者
  const frontZ=y=>{const tt=Math.min(1,Math.max(0,(y-hipY)/(shY-hipY)));
    let z=lean*u*tt+H*.066;
    if(y<robeTop){const t=(y-hemY)/Math.max(.01,robeTop-hemY);
      z=Math.max(z,robeR(t)*.82+y*Math.sin(lean*.4));}return z+H*.005;};
  // 前襟饰边:下段沿开叉边(摆口→开叉顶收拢),上段沿前中至腰带
  if(robeLen>.3)for(const side of[-1,1]){const pts=[];
    for(let i=0;i<=5;i++){const t=slitT*i/5,y=lerp(hemY,robeTop,t);
      const a=Math.PI/2-side*slitHalf*(1-t/slitT),rr=robeR(t)*foldK(t,a)*1.02+H*.004;
      pts.push(V(rr*Math.cos(a),y,rr*Math.sin(a)*.82+y*Math.sin(lean*.4)));}
    for(let i=1;i<=3;i++){const y=lerp(lerp(hemY,robeTop,slitT),Math.min(robeTop,H*.60),i/3);
      const t=(y-hemY)/Math.max(.01,robeTop-hemY),rr=robeR(t),x=side*H*.02*(1-t*.3);
      pts.push(V(x,y,rr*.82*Math.sqrt(Math.max(0,1-(x/rr)**2))+y*Math.sin(lean*.4)+H*.012));}
    tube(trim,pts,H*.0055,H*.0055,16,6);}

  // ---- 躯干:放样椭圆截面(胯-腰-胸-肩),前倾;斜方肌填肩颈
  cloth.push({geo:loft(THREE,[V(0,hipY-.05*u,0),V(0,H*.66,lean*.3*u),V(0,shY,hz)],
    t=>[lerp(H*.088,H*.105,Math.sin(t*Math.PI*.85)),lerp(H*.062,H*.07,t)],
    {seg:12,rad:12,up:V(0,0,1)})});
  for(const side of[-1,1])ball(cloth,H*.045,side*H*.07,shY+H*.008,hz,1.45,.6,.9);
  // 领口:饰边圆领+内领+ V 形前襟饰边+中线+双排纽扣
  tor(trim,H*.046,H*.0105,0,shY+H*.018,hz,Math.PI/2-.28,0,0,1,.85,1);
  tor(clothShade,H*.054,H*.009,0,shY+H*.006,hz,Math.PI/2-.2,0,0,1,.85,1);
  for(const side of[-1,1])tube(trim,[V(side*H*.040,shY+H*.004,frontZ(shY)-H*.012),
    V(side*H*.014,H*.735+DY,frontZ(H*.735+DY)-H*.002),V(0,H*.70+DY,frontZ(H*.70+DY))],H*.0075,H*.006,8,6);
  tube(trim,[V(0,H*.70+DY,frontZ(H*.70+DY)),V(0,H*.655+DY,frontZ(H*.655+DY)),
    V(0,H*.618+DY,frontZ(H*.618+DY))],H*.006,H*.006,6,6);
  for(const y of[H*.685+DY,H*.645+DY])for(const side of[-1,1])
    ball(metal,H*.0085,side*H*.016,y,frontZ(y)+H*.002,1,1,.6);

  // ---- 腰带:皮革环+上下缝线饰边+金属扣(框/芯/针)+垂带+腰包(袋身/盖/饰边/扣/挂带)
  const beltY=H*.60+DY,beltZ=lean*.15*u;
  tor(leather,H*.092,H*.015,0,beltY,beltZ,Math.PI/2,0,0,1,.78,1);
  for(const dy of[-1,1])tor(trim,H*.094,H*.0032,0,beltY+dy*H*.014,beltZ,Math.PI/2,0,0,1,.78,1);
  const buckleZ=beltZ+H*.088;
  box(metal,H*.052,H*.038,H*.010,0,beltY,buckleZ,lean*.3);
  box(leather,H*.039,H*.025,H*.012,0,beltY,buckleZ+H*.001,lean*.3);
  box(metal,H*.006,H*.025,H*.006,-H*.009,beltY,buckleZ+H*.008,lean*.3);
  box(leather,H*.026,H*.105,H*.008,H*.048,H*.542+DY,frontZ(H*.542+DY)+H*.008,.12,0,.07);
  box(trim,H*.027,H*.016,H*.009,H*.052,H*.492+DY,frontZ(H*.50+DY)+H*.012,.12,0,.07);
  {const ps=pouchSide,px=ps*H*.088,py=H*.556+DY,pz=H*.038+lean*.1*u;
   ball(leather,H*.05,px,py,pz,.85,1.05,.55);                       // 袋身
   ball(leather,H*.048,px,py+H*.034,pz+H*.006,.9,.55,.6);           // 袋盖
   box(trim,H*.072,H*.008,H*.010,px,py+H*.014,pz+H*.027,.25,0,0);   // 盖沿饰边
   ball(metal,H*.010,px,py+H*.002,pz+H*.029,1,1,.6);                // 袋扣
   tube(leather,[V(ps*H*.068,beltY+H*.004,H*.055),V(ps*H*.084,H*.60+DY,H*.045),
     V(px,py+H*.055,pz)],H*.008,H*.008,6,6);}                        // 挂带

  // ---- 腿+鞋:大腿/小腿关节弯折;鞋恒露(长袍下探出鞋头)
  const legPose=pose==='walk'?[[.55,-.25],[-.4,-.7]]:[[.06,-.06],[-.06,-.1]];
  for(const side of[-1,1]){const[th,kn]=legPose[side<0?0:1];
    const hip=V(side*H*.05,hipY,0);
    // sit 盘腿:膝外展贴地侧,踝交叉至对侧前方(左腿在上),小腿横贴地面
    const knee=sit?V(side*H*.205,H*.085,H*.105)
      :hip.clone().add(V(0,-Math.cos(th)*H*.26,Math.sin(th)*H*.26));
    const ankle=sit?V(-side*H*.055,H*(side<0?.052:.030),H*.185)
      :knee.clone().add(V(0,-Math.cos(th+kn)*H*.25,Math.sin(th+kn)*H*.25));
    if(pose==='stand'||pose==='carry')ankle.y=Math.max(ankle.y,H*.038);
    { // 腿恒绘:长袍前开叉露小腿,裤管取暗色与袍身分离
      clothShade.push({geo:loft(THREE,[hip,
        hip.clone().lerp(knee,.55).add(V(side*H*.02,H*.015,0)),knee],
        profile([[0,H*.056],[1,H*.038]]),{seg:8,rad:8})}); // 大腿(坐袍下隆起)
      if(!sit)ringAt(trim,hip.clone().lerp(knee,.93),knee.clone().sub(hip),H*.039,H*.007,.6); // 裤脚饰边
      skinParts.push({geo:loft(THREE,[knee,
        knee.clone().lerp(ankle,.5).add(V(0,H*.006,H*.012)),ankle],
        profile([[0,H*.035],[1,H*.020]]),{seg:8,rad:8})}); // 小腿交叉贴地
      ball(skinParts,H*.024,ankle.x,ankle.y,ankle.z,1,.9,1);}
    // 鞋:鞋底/鞋面/鞋头/鞋跟/鞋带饰边/带扣,离地时按踝高俯仰(蹬地趾下)
    const air=ankle.y>H*.045,pitch=air?Math.min(.75,(ankle.y/H-.035)*5):0;
    const shoeM=M4(THREE,ankle.x,sit?ankle.y:H*.018,ankle.z+(sit?H*.01:H*.032),pitch,sit?-side*.85:0,sit?side*.25:0); // sit 足外翻贴对侧腿
    const sp=(a,geo,x,y,z,rx=0)=>a.push({geo,matrix:new THREE.Matrix4()
      .multiplyMatrices(shoeM,M4(THREE,x,y,z,rx,0,0))});
    const sBall=(a,rr,x,y,z,sx,sy,sz)=>a.push({geo:new THREE.SphereGeometry(rr,12,8),
      matrix:new THREE.Matrix4().multiplyMatrices(shoeM,
        M4(THREE,x,y,z,0,0,0,sx,sy,sz))});
    sBall(dark,H*.05,0,0,0,.62,.28,1.55);                           // 鞋底
    sBall(leather,H*.048,0,H*.018,-H*.008,.58,.55,1.25);            // 鞋面
    sBall(leather,H*.04,0,H*.008,H*.052,.62,.42,.9);                // 鞋头
    sp(dark,new THREE.BoxGeometry(H*.045,H*.02,H*.04),0,-H*.006,-H*.055); // 鞋跟
    sp(trim,new THREE.BoxGeometry(H*.058,H*.012,H*.02),0,H*.038,H*.005,-.3); // 鞋带
    sp(metal,new THREE.BoxGeometry(H*.014,H*.014,H*.006),side*H*.03,H*.036,H*.005);}

  // ---- 臂:肩-肘-腕姿态弯折;袖褶环(暗褶)+袖口双饰边+手(掌/四指/拇指,姿态卷曲)
  const armPose=pose==='carry'?[[-.4,-2.4],[.5,-.9]]:pose==='walk'?[[.5,-.5],[-.5,-.9]]
    :pose==='sit'?[[.62,-.55],[.62,-.55]]:[[.12,-.35],[-.12,-.5]];
  const curl=pose==='carry'?.9:pose==='walk'?.45:pose==='sit'?.35:.3;
  for(const side of[-1,1]){const[sh,el]=armPose[side<0?0:1];
    const shP=V(side*H*.115,shY-.02*u,hz);
    const elP=shP.clone().add(V(side*H*.085,-Math.cos(sh)*H*.17,Math.sin(sh)*H*.17));
    const wrP=elP.clone().add(V(side*H*.02,-Math.cos(sh+el)*H*.16,Math.sin(sh+el)*H*.16));
    ball(cloth,H*.055,shP.x,shP.y,shP.z,1,.85,1);                    // 肩头
    cloth.push({geo:loft(THREE,[shP,elP],profile([[0,H*.052],[1,H*.060]]),{seg:6,rad:8})}); // 袖
    const armDir=elP.clone().sub(shP);
    for(const t of[.36,.70])  // 袖褶:仅两道浅收褶(密环读作分节),凸出减半
      ringAt(clothShade,shP.clone().lerp(elP,t),armDir,
        H*(lerp(.052,.060,t)+.0012),H*.0032,.5);
    ringAt(trim,shP.clone().lerp(elP,.985),armDir,H*.061,H*.0085,.7); // 袖口饰边
    ringAt(trim,shP.clone().lerp(elP,.945),armDir,H*.060,H*.0035,.7);
    skinParts.push({geo:loft(THREE,[elP,wrP],profile([[0,H*.028],[1,H*.02]]),{seg:6,rad:8})});
    ball(skinParts,H*.026,elP.x,elP.y,elP.z);                        // 肘
    if(side===braceletSide)ringAt(metal,elP.clone().lerp(wrP,.86),
      wrP.clone().sub(elP),H*.023,H*.0048,.8);                       // 手镯
    // 手:掌面法向取内前混合,指沿前臂方向伸出并向掌心卷曲
    const D=wrP.clone().sub(elP).normalize();
    let N=V(-side*.65,0,.75);N.addScaledVector(D,-N.dot(D)).normalize(); // 掌心朝向
    const W=new THREE.Vector3().crossVectors(D,N);                   // 掌宽轴
    const palmC=wrP.clone().addScaledVector(D,H*.026);
    skinParts.push({geo:new THREE.SphereGeometry(H*.03,10,7),
      matrix:basis(palmC,W,D,N,1.05,1.25,.48)});                    // 掌
    const lens=[.032,.038,.036,.028],offs=[-.0195,-.0065,.0065,.0195];
    for(let f=0;f<4;f++){const len=H*lens[f];
      const base=palmC.clone().addScaledVector(D,H*.030).addScaledVector(W,H*offs[f]);
      const j1=base.clone().addScaledVector(D,len*.55).addScaledVector(N,len*.20*curl);
      const tip=j1.clone().addScaledVector(D,len*.42*(1-.35*curl))
        .addScaledVector(N,len*.42*curl).addScaledVector(W,-H*offs[f]*.18);
      skinParts.push({geo:loft(THREE,[base,j1,tip],
        profile([[0,H*.0062],[.55,H*.0054],[1,H*.0042]]),{seg:7,rad:6})});}
    const ts=Math.sign(W.z)||1;                                      // 拇指朝前
    const tb=palmC.clone().addScaledVector(W,ts*H*.026)
      .addScaledVector(D,-H*.004).addScaledVector(N,H*.010);
    const tj=tb.clone().add(D.clone().multiplyScalar(.55)
      .addScaledVector(W,ts*.45).addScaledVector(N,.25).normalize().multiplyScalar(H*.026));
    const tt=tj.clone().add(D.clone().multiplyScalar(.75)
      .addScaledVector(W,ts*.1).addScaledVector(N,.35*curl).normalize().multiplyScalar(H*.022));
    skinParts.push({geo:loft(THREE,[tb,tj,tt],
      profile([[0,H*.007],[1,H*.005]]),{seg:6,rad:6})});}

  // ---- 头颈与面部:颅形下颌收窄;眼(白/瞳/睑/睫线)眉鼻(梁/尖/翼/孔)唇耳发际
  const neckTop=shY+H*.055;
  skinParts.push({geo:loft(THREE,[V(0,shY-.02*u,hz),V(0,neckTop,hz)],
    profile([[0,H*.034],[1,H*.03]]),{seg:4,rad:8})});
  const headGeo=new THREE.SphereGeometry(r,18,14);
  {const p=headGeo.attributes.position;
   for(let i=0;i<p.count;i++){const y=p.getY(i)/r;
     const jaw=1-.30*Math.max(0,-y-.15);p.setX(i,p.getX(i)*jaw*.88);
     p.setZ(i,p.getZ(i)*(y<0?.92:1));p.setY(i,p.getY(i)*1.14);}
   headGeo.computeVertexNormals();}
  const headY=neckTop+r*1.05;
  skinParts.push({geo:headGeo,matrix:M4(THREE,0,headY,hz)});
  for(const side of[-1,1]){
    ball(eyeW,r*.125,side*r*.34,headY+r*.10,hz+r*.88,1.3,.78,.55);  // 眼白
    ball(dark,r*.062,side*r*.34,headY+r*.10,hz+r*.965,1,1.15,.5);   // 瞳
    ball(shade,r*.13,side*r*.34,headY+r*.205,hz+r*.85,1.3,.5,.5);   // 上睑
    tube(dark,[V(side*r*.20,headY+r*.17,hz+r*.93),V(side*r*.34,headY+r*.20,hz+r*.95),
      V(side*r*.48,headY+r*.17,hz+r*.90)],r*.018,r*.018,6,5);       // 睫线
    tube(dark,[V(side*r*.14,headY+r*.30,hz+r*.90),V(side*r*.36,headY+r*.36,hz+r*.86),
      V(side*r*.58,headY+r*.30,hz+r*.72)],r*.05,r*.034,6,6);        // 眉
    ball(skinParts,r*.22,side*r*.48,headY-r*.18,hz+r*.66,1,.75,.6); // 颧
    ball(skinParts,r*.32,side*r*.84,headY-r*.02,hz-r*.02,.30,.58,.44); // 耳
    ball(shade,r*.20,side*r*.905,headY-r*.02,hz-r*.02,.18,.42,.30); // 内耳
    ball(skinParts,r*.13,side*r*.16,headY-r*.30,hz+r*.84,1,.7,.7);  // 鼻翼
    ball(dark,r*.045,side*r*.09,headY-r*.37,hz+r*.92,1,.6,.5);}     // 鼻孔
  skinParts.push({geo:loft(THREE,[V(0,headY+r*.18,hz+r*.88),V(0,headY-r*.12,hz+r*1.02),
    V(0,headY-r*.30,hz+r*.86)],profile([[0,r*.10],[.55,r*.16],[1,r*.20]]),{seg:8,rad:8})}); // 鼻梁-尖-底
  ball(shade,r*.16,0,headY-r*.50,hz+r*.78,1.5,.42,.55);             // 上唇
  ball(shade,r*.15,0,headY-r*.62,hz+r*.74,1.35,.5,.6);              // 下唇
  tube(dark,[V(-r*.20,headY-r*.565,hz+r*.82),V(0,headY-r*.575,hz+r*.85),
    V(r*.20,headY-r*.565,hz+r*.82)],r*.02,r*.02,6,5);               // 口线
  // 发际:发盖后仰(前发际高/后颈低)+鬓角+颈后发;hood 时全隐跳过
  if(headwear!=='hood'){
    const hairGeo=displace(THREE,new THREE.SphereGeometry(r*1.03,14,10,0,Math.PI*2,0,Math.PI*.60),
      r*.025,9/r,seed);
    dark.push({geo:hairGeo,matrix:M4(THREE,0,headY+r*.16,hz-r*.12,-.55,0,0,.90,1.16,1)});
    for(const side of[-1,1])box(dark,r*.14,r*.62,r*.20,side*r*.80,headY-r*.18,hz+r*.30,0,0,side*.06); // 鬓角
    ball(dark,r*.55,0,headY-r*.55,hz-r*.72,1.15,.9,.55);            // 颈后发
    if(headwear==='none'&&bun){ball(dark,r*.42,0,headY+r*1.02,hz-r*.55,1,.9,1); // 发髻
      tor(trim,r*.30,r*.07,0,headY+r*.88,hz-r*.48,Math.PI/2-.5,0,0);}}

  // ---- 头饰多层缠绕
  if(headwear==='turban'){
    tor(hw,r*1.00,r*.43,0,headY+r*.39,hz,Math.PI/2-.16,0,.10,1,1,1);         // 缠层1(加厚,竖向不压扁)
    tor(hwShade,r*.96,r*.37,r*.06,headY+r*.63,hz-r*.04,Math.PI/2+.10,0,-.14,1,1,1); // 缠层2
    tor(hw,r*.84,r*.33,-r*.04,headY+r*.87,hz-r*.06,Math.PI/2-.06,0,.22,1,1,1);      // 缠层3
    tor(hwShade,r*.68,r*.28,r*.03,headY+r*1.07,hz-r*.08,Math.PI/2+.08,0,-.18,1,1,1); // 缠层4(加高一层,收口)
    tor(hwShade,r*1.02,r*.16,0,headY+r*.70,hz,Math.PI/2-.55,.35,.3,1,1,1);  // 斜缠带
    ball(hw,r*.60,0,headY+r*1.14,hz-r*.10,1,.76,.95);                        // 顶(随加层抬高)
    ball(hwShade,r*.26,r*.20,headY+r*.54,hz+r*1.02,1.2,.8,.7);               // 前结
    ball(metal,r*.13,0,headY+r*.50,hz+r*1.38,1,1.15,.55);                   // 额饰座(随加厚外移防埋)
    ball(trim,r*.075,0,headY+r*.50,hz+r*1.48,1,1.15,.6);                    // 额饰珠
    box(hw,r*.5,r*1.15,r*.14,r*.85,headY-r*.35,hz-r*.2,.15,0,.2);            // 垂尾
    box(trim,r*.09,r*1.1,r*.16,r*1.06,headY-r*.38,hz-r*.2,.15,0,.2);         // 垂尾饰边
    box(hwShade,r*.42,r*.8,r*.12,r*.72,headY-r*.55,hz-r*.34,.2,0,.28);       // 副垂尾
    for(let i=0;i<3;i++)box(trim,r*.07,r*.22,r*.05,r*(.68+i*.17),headY-r*1.0,hz-r*.2,.15,0,.2);} // 穗
  else if(headwear==='hood'){
    hw.push({geo:new THREE.SphereGeometry(r*1.32,14,10,0,Math.PI*2,0,Math.PI*.72),
      matrix:M4(THREE,0,headY+r*.16,hz-r*.22,-.35,0,0,1,1.18,1)});          // 兜帽壳
    tor(hwShade,r*1.05,r*.13,0,headY+r*.16,hz+r*.42,-.15,0,0,.92,1.12,1);    // 面口沿
    tor(trim,r*1.05,r*.045,0,headY+r*.16,hz+r*.50,-.15,0,0,.92,1.12,1);     // 沿饰边
    for(const side of[-1,0,1])tube(hwShade,[                                 // 帽褶脊
      V(side*r*.55,headY+r*.95,hz+r*.55),V(side*r*.75,headY+r*1.28,hz-r*.25),
      V(side*r*.8,headY+r*.55,hz-r*1.05)],r*.07,r*.09,8,6);
    hw.push({geo:new THREE.CylinderGeometry(H*.058,H*.16,H*.15,20,1,true),  // 肩披
      matrix:M4(THREE,0,shY+H*.005,hz,lean*.3,0,0,1,1,.85)});
    tor(trim,H*.16,H*.007,0,shY-H*.068,hz+lean*.02,Math.PI/2+lean*.3,0,0,1,.85,1);} // 披下摆饰边
  else if(headwear==='cap'){ // 帽墙下沿在眉上(.39r,眼 .10r),檐前缘 .33r 不压眼
    hw.push({geo:new THREE.SphereGeometry(r*1.06,14,9,0,Math.PI*2,0,Math.PI*.5),
      matrix:M4(THREE,0,headY+r*.52,hz,0,0,0,.92,.8,.98)});                  // 帽顶
    hwShade.push({geo:new THREE.CylinderGeometry(r*1.0,r*1.04,r*.22,18),    // 帽墙
      matrix:M4(THREE,0,headY+r*.50,hz,0,0,0,.92,1,.98)});
    tor(trim,r*.99,r*.04,0,headY+r*.40,hz,Math.PI/2,0,0,.92,.98,1);         // 墙饰边
    hw.push({geo:new THREE.CylinderGeometry(r*1.10,r*1.10,r*.06,18,1,false,-Math.PI/2,Math.PI),
      matrix:M4(THREE,0,headY+r*.44,hz+r*.22,.10,0,0,1,1,1.05)});           // 前帽檐(收窄上抬)
    tor(trim,r*.97,r*.028,0,headY+r*.86,hz,Math.PI/2,0,0,.92,.98,1);        // 缝线圈(贴帽顶面)
    tor(trim,r*.75,r*.028,0,headY+r*1.12,hz,Math.PI/2,0,0,.92,.98,1);
    ball(hwShade,r*.13,0,headY+r*1.38,hz,1,.7,1);                           // 顶钮
    for(const side of[-1,1])box(hw,r*.16,r*.72,r*.5,side*r*.95,headY+r*.02,hz,0,0,side*.05);} // 耳 flap

  const robeC=new THREE.Color(robe),skinC=new THREE.Color(skin);
  const hwC=robeC.clone().offsetHSL(.02,.05,.16);
  const add=(a,mat,name)=>{if(a.length){const m=mesh(THREE,merge(THREE,a),mat);
    m.name=name;g.add(m);}};
  add(cloth,stdMat(THREE,robe,.92,{side:THREE.DoubleSide}),'cloth'); // 双面:开叉内衬可见
  add(clothShade,stdMat(THREE,robeC.clone().offsetHSL(0,0,-.09).getHex(),.92),'clothShade');
  add(skinParts,stdMat(THREE,skin,.62),'skin');
  add(shade,stdMat(THREE,skinC.clone().offsetHSL(0,.08,-.16).getHex(),.65),'skinShade');
  add(dark,stdMat(THREE,0x241812,.55),'dark');
  add(eyeW,stdMat(THREE,0xf5efe6,.35),'eyeW');
  add(trim,stdMat(THREE,robeC.clone().offsetHSL(.07,.08,.24).getHex(),.8),'trim');
  add(leather,stdMat(THREE,0x54382a,.75),'leather');
  add(metal,stdMat(THREE,0xc9a24b,.35,{metalness:.7}),'metal');
  const hwMat=stdMat(THREE,hwC.getHex(),.9,headwear==='hood'?{side:THREE.DoubleSide}:{});
  add(hw,hwMat,'hw');
  add(hwShade,stdMat(THREE,hwC.clone().offsetHSL(0,0,-.10).getHex(),.9,
    headwear==='hood'?{side:THREE.DoubleSide}:{}),'hwShade');
  return g;}

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 person 保留兼容。
export { person as makePerson };
