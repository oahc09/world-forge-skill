// forms/palm @approx 棕榈:弯干+根 flare+叶痕菱形鳞片+冠轴,羽状复叶(实体叶轴管+折V小叶)
// 反梳齿剪纸/冠伞状:三层叶层错高、黄金角方位、叶轴侧摆+沿程扭转,小叶双排错位逐片变长/变角,
// 折V截面+叶尖枯黄顶点色分区;枣串多股垂挂(青黄→琥珀),老叶裙三层下垂。参数:{height,seed,lean,fronds}
// 子 mesh 带 name(trunk/roots/leafScars/crownshaft/rachis/leaflets/dateStalk/dates/skirtStubs/skirt)供夜景重绑。
import{rng,lerp,profile,loft,merge,M4,stdMat,mesh}from'./kit.js';
const ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
export function palm(THREE,{height=7,seed=1,lean=.16,fronds=15}={}){
  const R=rng(seed*104729+7),g=new THREE.Group(),H=height;g.name='palm';
  const leanA=R()*Math.PI*2,lx=Math.cos(leanA)*lean*H,lz=Math.sin(leanA)*lean*H;
  const px=-Math.sin(leanA),pz=Math.cos(leanA); // 弯曲平面的侧向,给干一点S形摆动
  const centerAt=t=>{const f=Math.pow(t,1.65),sw=H*.008*Math.sin(t*Math.PI*1.2);
    return new THREE.Vector3(lx*f+px*sw,H*t,lz*f+pz*sw);};
  const crown=centerAt(1);
  const paint=(geo,fn)=>{const p=geo.attributes.position,c=[];
    for(let i=0;i<p.count;i++)c.push(...fn(p.getX(i),p.getY(i),p.getZ(i)));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(c,3));return geo;};
  const mix=(a,b,t)=>new THREE.Color(a).lerp(new THREE.Color(b),t).toArray();
  const basis=(x,y,z,p)=>{const m=new THREE.Matrix4().makeBasis(x,y,z);m.setPosition(p);return m;};
  // ---- 干:基部 flare 剖面 + 环纹半径/色调制 ----
  const trunkR=profile([[0,.042],[.03,.036],[.10,.030],[.35,.029],[.70,.026],[.92,.024],[1,.023]]);
  const ring=t=>Math.sin(t*H*18+1.3);
  const radiusAt=t=>trunkR(t)*H*(1+.035*ring(t)*ss(.04,.16,t)*(1-.5*ss(.9,1,t)));
  const trunkPts=[0,.12,.25,.4,.55,.7,.84,.93,1].map(centerAt);
  g.add(mesh(THREE,loft(THREE,trunkPts,radiusAt,{seg:72,rad:11,colorFn:(t,a)=>{
    const sh=.5+.5*ring(t),streak=.92+.08*Math.sin(a*7+t*40);
    const c=new THREE.Color(0x5d4a36).lerp(new THREE.Color(0x9a8264),.38+.42*sh);
    c.lerp(new THREE.Color(0x4c4632),(1-ss(0,.12,t))*.5); // 基部苔暗
    return[c.r*streak,c.g*streak,c.b*streak];}}),
    stdMat(THREE,0xffffff,.95,{vertexColors:true})));
  // ---- 根 flare:板根鳍片(压扁锥,尖贴干)+ 地面根趾放样 ----
  const rootItems=[],nRoot=8;
  for(let i=0;i<nRoot;i++){const a=i/nRoot*Math.PI*2+R()*.5;
    const rad=new THREE.Vector3(Math.cos(a),0,Math.sin(a));
    const tan=new THREE.Vector3(-Math.sin(a),0,Math.cos(a));
    const axis=rad.clone().multiplyScalar(-.30).add(new THREE.Vector3(0,1,0)).normalize();
    const cone=paint(new THREE.ConeGeometry(H*.016,H*.13,6),
      (x,y)=>mix(0x4e3d2c,0x8a7358,y/(H*.13)+.5));
    const zAx=new THREE.Vector3().crossVectors(tan,axis).normalize();
    rootItems.push({geo:cone,matrix:basis(tan.clone().multiplyScalar(.38),axis,zAx,
      rad.clone().multiplyScalar(H*.024).setY(H*.055))});
    const wig=(R()-.5)*H*.02;
    rootItems.push({geo:loft(THREE,[
      rad.clone().multiplyScalar(H*.016).setY(H*.022),
      rad.clone().multiplyScalar(H*.062).addScaledVector(tan,wig).setY(H*.004),
      rad.clone().multiplyScalar(H*.105).addScaledVector(tan,wig*1.6).setY(-H*.012)],
      t=>lerp(H*.010,H*.003,t),{seg:8,rad:6,colorFn:t=>mix(0x6b563e,0x453625,t)}),matrix:null});}
  g.add(mesh(THREE,merge(THREE,rootItems),
    stdMat(THREE,0xffffff,.95,{vertexColors:true,flatShading:true})));
  // ---- 叶痕菱形鳞片:八面体压扁成菱形片,螺旋错排贴干,逐片色差/缺失 ----
  {const rows=24,per=7,mats=[],cols=[];
   for(let row=0;row<rows;row++){const t=lerp(.07,.90,row/(rows-1)),c=centerAt(t),r=radiusAt(t);
     for(let k=0;k<per;k++){if(R()<.06)continue; // 缺失叶痕
       const a=row*.62+k/per*Math.PI*2+(R()-.5)*.06;
       const rad=new THREE.Vector3(Math.cos(a),0,Math.sin(a));
       const up=centerAt(Math.min(1,t+.02)).sub(centerAt(Math.max(0,t-.02))).normalize();
       const tan=new THREE.Vector3().crossVectors(up,rad).normalize();
       const shrink=.8+R()*.4;
       mats.push(basis(tan.multiplyScalar(2*Math.PI*r/per*.33*shrink),
         up.multiplyScalar(H*.012*shrink),rad.clone().multiplyScalar(H*.0026),
         c.clone().addScaledVector(rad,r*.955)));
       cols.push(R()<.12?new THREE.Color(0x5c4b38)
         :new THREE.Color(0x6d5942).lerp(new THREE.Color(0x8d7760),.18*R()+.38*t));}}
   const inst=new THREE.InstancedMesh(new THREE.OctahedronGeometry(1,0),
     stdMat(THREE,0xffffff,.95,{flatShading:true}),mats.length);
   mats.forEach((m,i)=>{inst.setMatrixAt(i,m);inst.setColorAt(i,cols[i]);});
   inst.castShadow=inst.receiveShadow=true;g.add(inst);}
  // ---- 冠轴(crownshaft):干顶绿色膨大光滑段,叶鞘由此出 ----
  {const shaftR=profile([[0,.030],[.35,.040],[.70,.037],[1,.026]]);
   g.add(mesh(THREE,loft(THREE,[.88,.93,.97,1].map(centerAt),t=>shaftR(t)*H,
     {seg:20,rad:12,colorFn:(t,a)=>{const c=new THREE.Color(0x4a6b35)
       .lerp(new THREE.Color(0x7fae4e),t);const s=.95+.05*Math.sin(a*9);
       return[c.r*s,c.g*s,c.b*s];}}),
     stdMat(THREE,0xffffff,.55,{vertexColors:true})));}
  // ---- 小叶几何:折V截面(中脉为谷、两翼上折)+沿程扭转+垂弯,顶点色叶尖枯黄分区 ----
  const leaflet=(()=>{const cols=[-1,-.45,0,.45,1],fold=[1,.35,0,.35,1],rows=4;
    const wp=profile([[0,.32],[.18,.85],[.55,1],[.85,.62],[1,.04]]);
    const stops=[[0,[.72,.88,.66]],[.55,[1,1,1]],[.80,[1.18,1.05,.62]],
      [.93,[1.45,1.12,.42]],[1,[1.25,.82,.34]]]; // 相对色:乘实例绿后尖端转枯黄
    const pos=[],col=[],uv=[],idx=[];
    for(let iy=0;iy<=rows;iy++){const y=iy/rows,w=wp(y),tw=.45*y*y;
      const ca=Math.cos(tw),sa=Math.sin(tw);
      let c=stops[stops.length-1][1];
      for(let s=1;s<stops.length;s++)if(y<=stops[s][0]){
        const[a,ca2]=stops[s-1],[b,cb]=stops[s],f=(y-a)/(b-a);
        c=ca2.map((v,i)=>lerp(v,cb[i],f));break;}
      for(let ix=0;ix<cols.length;ix++){const xb=cols[ix]*.0375*w,zb=fold[ix]*.030*w;
        pos.push(xb*ca-zb*sa,y,xb*sa+zb*ca-.20*y*y);col.push(...c);
        uv.push(cols[ix]*.5+.5,y);}}
    for(let iy=0;iy<rows;iy++)for(let ix=0;ix<cols.length-1;ix++){
      const a=iy*cols.length+ix,b=a+cols.length;idx.push(a,b,a+1,b,b+1,a+1);}
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setIndex(idx);geo.computeVertexNormals();return geo;})();
  // ---- 羽状复叶:三层叶层 + 实体叶轴管 + 双排错位小叶 ----
  const rachisItems=[],leafMats=[],leafCols=[];
  const cDeep=new THREE.Color(0x2f6b2e),cLight=new THREE.Color(0x6fae3f),
        cSen=new THREE.Color(0xa8a04a);
  const liftBase=[.95,.55,.18],lenBase=[.31,.40,.38],droopBase=[.70,1,1.15];
  const lenShape=profile([[.17,.45],[.35,.90],[.55,1],[.80,.78],[1,.42]]);
  const nFrond=Math.max(3,Math.round(fronds));
  for(let fi=0;fi<nFrond;fi++){const tier=fi%3,a=fi*2.399963+R()*.35; // 黄金角方位
    const rad=new THREE.Vector3(Math.cos(a),0,Math.sin(a));
    const side=new THREE.Vector3(-Math.sin(a),0,Math.cos(a));
    const lift=liftBase[tier]+(R()-.5)*.18,len=H*lenBase[tier]*(.88+R()*.24);
    const sway=(R()-.5)*len*.10,roll=(R()-.5)*.7,twist=(R()-.5)*1.1;
    const p0=crown.clone().addScaledVector(rad,H*.018);
    p0.y+=H*(tier===0?.018:tier===1?0:-.022);
    const P=[p0,
      p0.clone().addScaledVector(rad,len*.28).add(new THREE.Vector3(0,len*(lift*.55+.18),0)),
      p0.clone().addScaledVector(rad,len*.72).addScaledVector(side,sway*.6)
        .add(new THREE.Vector3(0,len*(lift*.62-.10),0)),
      p0.clone().addScaledVector(rad,len).addScaledVector(side,sway)
        .add(new THREE.Vector3(0,len*(lift*.32-.36*droopBase[tier]),0))];
    const pt=t=>{const u=1-t;return new THREE.Vector3()
      .addScaledVector(P[0],u*u*u).addScaledVector(P[1],3*u*u*t)
      .addScaledVector(P[2],3*u*t*t).addScaledVector(P[3],t*t*t);};
    const tg=t=>{const u=1-t;return new THREE.Vector3()
      .addScaledVector(P[1].clone().sub(P[0]),3*u*u)
      .addScaledVector(P[2].clone().sub(P[1]),6*u*t)
      .addScaledVector(P[3].clone().sub(P[2]),3*t*t).normalize();};
    // 叶轴实体管:基部叶鞘式膨大压扁,向梢收细
    rachisItems.push({geo:loft(THREE,[0,.14,.28,.42,.56,.70,.84,1].map(pt),
      t=>{const r=lerp(H*.0105,H*.0016,Math.pow(t,.8))*(1+.9*Math.exp(-t*8));
        return[r*1.15,r*.8];},
      {seg:22,rad:6,colorFn:t=>mix(0x6d7a3a,0x4e7d33,t)}),matrix:null});
    // 叶基鞘:压扁锥贴冠轴,尖顺叶轴
    {const T0=tg(0),zAx=new THREE.Vector3().crossVectors(side,T0).normalize();
     const sheath=paint(new THREE.ConeGeometry(H*.016,H*.09,7),
       (x,y)=>mix(0x7a6a3a,0x5d7d38,y/(H*.09)+.5));
     rachisItems.push({geo:sheath,matrix:basis(side.clone().multiplyScalar(1.4),T0,
       zAx.multiplyScalar(.55),p0.clone().addScaledVector(T0,-H*.02))});}
    const stations=36;
    for(let li=0;li<stations;li++){const tB=.17+li/(stations-1)*.825;
      for(const sgn of[-1,1]){const t=tB+(sgn>0?.5/(stations-1)*.825:0); // 双排错半格
        if(t>1||R()<.045)continue; // 缺片破梳齿
        const p=pt(t),T=tg(t);
        const U0=new THREE.Vector3().crossVectors(side,T).normalize();
        const S0=new THREE.Vector3().crossVectors(T,U0).normalize();
        const rt=roll+twist*(t-.17),cr=Math.cos(rt),sr=Math.sin(rt);
        const Sr=S0.clone().multiplyScalar(cr).addScaledVector(U0,sr);
        const Ur=S0.clone().multiplyScalar(-sr).addScaledVector(U0,cr);
        const fwd=lerp(.18,.78,ss(.17,1,t))+(R()-.5)*.12;   // 向梢渐前倾
        const vUp=lerp(.62,.18,t)*(tier===2?.75:1)+(R()-.5)*.16; // V形上扬角
        const D=Sr.clone().multiplyScalar(sgn).addScaledVector(T,fwd)
          .addScaledVector(Ur,vUp).normalize();
        let llen=len*.335*lenShape(t)*(.85+R()*.3);
        if(R()<.06)llen*=.55; // 折断小叶
        const xAx=new THREE.Vector3().crossVectors(D,Ur).normalize();
        const zAx=new THREE.Vector3().crossVectors(xAx,D).normalize();
        leafMats.push(basis(xAx.multiplyScalar(H*.125*(.8+R()*.45)),
          D.clone().multiplyScalar(llen),zAx.multiplyScalar(llen),
          p.addScaledVector(Sr,sgn*H*.002)));
        const c=cDeep.clone().lerp(cLight,Math.min(1,R()*.8+(tier===0?.25:0)));
        if(R()<(tier===2?.18:tier===1?.06:.02))c.lerp(cSen,.55); // 下层老叶泛黄
        leafCols.push(c);}}}
  // 冠心矛叶:未展开新叶直立,破冠伞空心
  for(let i=0;i<3;i++){const a=R()*Math.PI*2+i*2.1,tilt=.14+.12*i+R()*.08;
    const rad=new THREE.Vector3(Math.cos(a),0,Math.sin(a));
    const D=rad.clone().multiplyScalar(Math.sin(tilt))
      .add(new THREE.Vector3(0,Math.cos(tilt),0)).normalize();
    const xAx=new THREE.Vector3().crossVectors(D,rad).normalize();
    const zAx=new THREE.Vector3().crossVectors(xAx,D).normalize();
    const llen=H*(.17+R()*.04);
    leafMats.push(basis(xAx.multiplyScalar(H*.20),D.clone().multiplyScalar(llen),
      zAx.multiplyScalar(llen),crown.clone().add(new THREE.Vector3(0,H*.01,0))));
    leafCols.push(new THREE.Color(0x7fbf4d).lerp(cLight,R()*.5));}
  g.add(mesh(THREE,merge(THREE,rachisItems),
    stdMat(THREE,0xffffff,.8,{vertexColors:true})));
  {const inst=new THREE.InstancedMesh(leaflet,
     stdMat(THREE,0xffffff,.85,{side:THREE.DoubleSide,vertexColors:true}),leafMats.length);
   leafMats.forEach((m,i)=>{inst.setMatrixAt(i,m);inst.setColorAt(i,leafCols[i]);});
   inst.castShadow=inst.receiveShadow=true;g.add(inst);}
  // ---- 枣串簇:总柄+佛焰苞+多股垂串小枣 ----
  {const pedItems=[],nutItems=[],nb=2+(R()<.45?1:0);
   for(let b=0;b<nb;b++){const a=R()*Math.PI*2;
     const rad=new THREE.Vector3(Math.cos(a),0,Math.sin(a));
     const tan=new THREE.Vector3(-Math.sin(a),0,Math.cos(a));
     const attach=centerAt(.965).addScaledVector(rad,H*.030);
     const bunchC=crown.clone().addScaledVector(rad,H*.098);
     bunchC.y=H-H*.115-R()*H*.02;
     pedItems.push({geo:loft(THREE,[attach,
       attach.clone().addScaledVector(rad,H*.04).add(new THREE.Vector3(0,-H*.03,0)),
       bunchC.clone().add(new THREE.Vector3(0,H*.035,0))],
       t=>lerp(H*.0095,H*.006,t),
       {seg:12,rad:7,colorFn:t=>mix(0x8a9a44,0xb08a3e,t)}),matrix:null});
     const spathe=paint(new THREE.ConeGeometry(H*.019,H*.115,7),
       (x,y)=>mix(0x9a7d46,0xcbb27a,y/(H*.115)+.5));
     const sAxis=rad.clone().multiplyScalar(.55).add(new THREE.Vector3(0,-.85,0)).normalize();
     const sZ=new THREE.Vector3().crossVectors(tan,sAxis).normalize();
     pedItems.push({geo:spathe,matrix:basis(tan,sAxis,sZ.multiplyScalar(.45),
       attach.clone().addScaledVector(rad,H*.038).add(new THREE.Vector3(0,-H*.04,0)))});
     // 枣串:总柄下分 7-9 股垂串,每串 8-12 颗小枣沿微弯串轴排布,
     // 上青黄下琥珀橙(成熟度渐变),逐颗色差/大小差,串间长短不一
     const nStrand=7+Math.floor(R()*3);
     for(let si=0;si<nStrand;si++){const sa=si/nStrand*Math.PI*2+R()*.7;
       const srad=new THREE.Vector3(Math.cos(sa),0,Math.sin(sa));
       const top=bunchC.clone().addScaledVector(srad,H*.016)
         .add(new THREE.Vector3(0,H*.018,0));
       const sway=(R()-.5)*H*.03,slen=H*(.085+R()*.045),nd=8+Math.floor(R()*5);
       pedItems.push({geo:loft(THREE,[top,
         top.clone().addScaledVector(srad,H*.02).add(new THREE.Vector3(sway,-slen*.5,sway*.6)),
         top.clone().addScaledVector(srad,H*.026).add(new THREE.Vector3(sway*1.6,-slen,sway))],
         t=>lerp(H*.0032,H*.0016,t),
         {seg:8,rad:5,colorFn:t=>mix(0xb08a3e,0x8a6a2e,t)}),matrix:null});
       for(let di=0;di<nd;di++){const t=di/(nd-1);
         const pos=top.clone().addScaledVector(srad,H*(.008+.02*t))
           .add(new THREE.Vector3(sway*(.4+1.2*t)+(R()-.5)*H*.008,
             -slen*t-H*.006,(R()-.5)*H*.008));
         const r=H*(.0075+R()*.0028)*(1-.25*t),ripe=Math.min(1,t*1.15+R()*.25);
         const date=new THREE.SphereGeometry(1,7,6);
         paint(date,(x,y)=>mix(0x9aa04e,0xc96a24,ripe)
           .map((v,j)=>v*(y>.6?.82:1))); // 蒂端暗
         nutItems.push({geo:date,matrix:M4(THREE,pos.x,pos.y,pos.z,
           (R()-.5)*.5,R()*3,(R()-.5)*.5,r,r*1.45,r)});}}}
   g.add(mesh(THREE,merge(THREE,pedItems),
     stdMat(THREE,0xffffff,.8,{vertexColors:true})));
   g.add(mesh(THREE,merge(THREE,nutItems),
     stdMat(THREE,0xffffff,.55,{vertexColors:true})));}
  // ---- 老叶裙三层:上层橄榄半垂/中层棕垂/下层深棕贴干,带叶轴残桩 ----
  {const layers=[
     {n:9, y:.985,r:.030,out:.62,len:.20,col:0x8a8548},
     {n:11,y:.940,r:.038,out:.42,len:.26,col:0x9a7d46},
     {n:10,y:.885,r:.030,out:.26,len:.30,col:0x6e5636}];
   const mats=[],cols=[],stubItems=[];
   layers.forEach((L,li)=>{for(let i=0;i<L.n;i++){if(R()<.10)continue;
     const a=i/L.n*Math.PI*2+li*.7+R()*.45;
     const rad=new THREE.Vector3(Math.cos(a),0,Math.sin(a));
     const attach=centerAt(L.y).addScaledVector(rad,H*L.r);
     const D=rad.clone().multiplyScalar(L.out*(.85+R()*.3))
       .add(new THREE.Vector3(0,-1,0)).normalize();
     const llen=H*L.len*(.85+R()*.35);
     stubItems.push({geo:loft(THREE,[attach,
       attach.clone().addScaledVector(D,llen*.35).add(new THREE.Vector3(0,-llen*.08,0)),
       attach.clone().addScaledVector(D,llen*.62).add(new THREE.Vector3(0,-llen*.22,0))],
       t=>lerp(H*.0075,H*.002,t),
       {seg:10,rad:5,colorFn:t=>mix(L.col,0x54402a,t)}),matrix:null});
     const xAx=new THREE.Vector3().crossVectors(D,rad).normalize();
     const zAx=new THREE.Vector3().crossVectors(xAx,D).normalize();
     mats.push(basis(xAx.multiplyScalar(H*(.36+R()*.16)),
       D.clone().multiplyScalar(llen),zAx.multiplyScalar(llen),attach));
     cols.push(new THREE.Color(L.col).offsetHSL(0,0,(R()-.5)*.08));}}); 
   g.add(mesh(THREE,merge(THREE,stubItems),
     stdMat(THREE,0xffffff,.95,{vertexColors:true})));
   const inst=new THREE.InstancedMesh(leaflet,
     stdMat(THREE,0xffffff,.95,{side:THREE.DoubleSide,vertexColors:true}),mats.length);
   mats.forEach((m,i)=>{inst.setMatrixAt(i,m);inst.setColorAt(i,cols[i]);});
   inst.castShadow=inst.receiveShadow=true;g.add(inst);}
   ['trunk','roots','leafScars','crownshaft','rachis','leaflets',
    'dateStalk','dates','skirtStubs','skirt']
     .forEach((n,i)=>{if(g.children[i])g.children[i].name=n;});
   return g;}

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 palm 保留兼容。
export { palm as makePalm };
