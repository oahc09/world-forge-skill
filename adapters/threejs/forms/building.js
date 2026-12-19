// forms/building @approx 建筑构件:墙体分格缝/石块基座+凹进窗(拱楣/百叶/窗帘分区)+门板格把手铰链
// +坡屋顶(逐瓦色差错缝/弱纵沟/脊瓦分段/檐沟落水管)+砖缝烟囱+条纹扇贝边雨棚
// critic R1:瓦色强制降饱和+逐瓦色差/错位/抖动破棋盘网格;扇贝边压扁缩小只露浅弧。
// 反贴纸:一切开口有进深与框料,屋面有厚度/瓦垄/出檐阴影,墙面有分格缝与分层(基座/墙身/檐口)。
// R3 精细化:瓦片加厚+筒瓦肋+逐行搭接外挑(行影可辨)、瓦色差加大、底板压暗衬缝;
// wallStyle:'wood' 横挂板程序纹理(DataTexture 木纹/板缝/钉疤+bump,四面按宽 repeat)+角板/立柱/斜撑
// 半木构;石基程序石纹(逐块色差/灰浆缝);窗六格棂+洞口侧壁进深+斜窗台+可选百叶窗扇(shutters);
// snow(0-1):屋面雪斑/檐口分段积雪/冰凌/脊雪/烟囱雪帽。旧参数默认不变(plaster/无雪/无窗扇)。
// detail 三档构建期参数化(2026-12-17,spec/perf-tiers.md §4/§7 古镇登记):
// high=旧行为逐件不变(默认);medium 瓦宽加倍/窗棂帘幕减半/分格缝疏半/省小构件;
// low 瓦逐片→行带+疏肋/十字棂/单片帘/只留水平分层线/省托座铰链等小构件,
// 保剪影/屋顶轮廓/开口进深(洞口侧壁+框料+玻璃三档全留)。材质组合并:
// medium 瓦色四档→两档(+灰泥墙面同材质合并),low 同族材质折叠(见文末 groups),
// draw 只降不增;low/medium 细节组关 castShadow(影图提交账,小件影不可读)。
// 参数:{w,d,floors,seed,roof gable/hip/flat,wall,roofColor,lit(亮窗比),awning,
//   wallStyle,snow,shutters,detail 'low'|'medium'|'high'(默认 high,未知值回退 high)}
// 原点地面中心,正立面+Z
import{rng,lerp,merge,M4,stdMat,mesh}from'./kit.js';
export function building(THREE,{w=6,d=5,floors=2,seed=1,roof='gable',
    wall=0xcbb59a,roofColor=0x8a4a3a,lit=.35,awning=false,
    wallStyle='plaster',snow=0,shutters=false,detail='high'}={}){
  const D=detail==='low'?0:(detail==='medium'||detail==='med')?1:2;
  const lo=D===0,mid=D===1;
  const R=rng(seed*613+11),g=new THREE.Group();
  g.userData.detail=['low','medium','high'][D];
  const fh=2.9,H=fh*floors,woodWall=wallStyle==='wood';
  const parts={wall:[],wallSide:[],gable:[],stone:[],stoneSide:[],trim:[],trimDark:[],seam:[],
    roof:[],roofA:[],roofB:[],roofC:[],roofDark:[], // 瓦色四档(逐瓦随机选,破棋盘)
    glass:[],litGlass:[],wood:[],woodDark:[],curtain:[],curtainDark:[],metal:[],brick:[],snow:[]};
  // 程序纹理(确定性种子,DataTexture 无 DOM 依赖):近白亮度图×材质色,兼作 bump
  const makeTex=(draw,rx,ry)=>{const N=lo?128:mid?192:256,data=new Uint8Array(N*N*4),Rt=rng(seed*331+7);
    const px=(x,y,v,r=1,g=1,b=1)=>{const i=(y*N+x)*4,c=Math.max(0,Math.min(255,v*255));
      data[i]=c*r;data[i+1]=c*g;data[i+2]=c*b;data[i+3]=255;};
    draw(px,N,Rt);
    const t=new THREE.DataTexture(data,N,N);t.colorSpace=THREE.SRGBColorSpace;
    t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rx,ry);t.anisotropy=4;
    t.needsUpdate=true;return t;};
  const sidingTex=(rx,ry)=>makeTex((px,N,Rt)=>{const bh=N/8; // 8 板/砖,板高≈.33m@2.6m砖
    const tint=[],joint=[];for(let i=0;i<8;i++){tint.push(.91+Rt()*.13);joint.push(Rt()*N);}
    for(let y=0;y<N;y++){const b=Math.floor(y/bh),fy=(y-bh*b)/bh;
      for(let x=0;x<N;x++){let v=tint[b]*(.93+.07*Math.sin(x*.32+b*17+Math.sin(x*.045+b)*3.2)); // 木纹
        v*=.97+.05*Math.sin(x*1.7+y*.9);                                    // 细纤维
        if(fy>.9)v*=.52;else if(fy<.07)v*=1.1;                              // 板底影缝/板口高光
        if(Math.abs(((x-joint[b])%N+N)%N)<1.6)v*=.55;                       // 板端对接缝
        px(x,y,v,1,.97,.93);}}
    for(let k=0;k<9;k++){const kx=Rt()*N,ky=Rt()*N;                          // 木疤
      for(let dy=-5;dy<=5;dy++)for(let dx=-7;dx<=7;dx++){const r=Math.hypot(dx/1.5,dy);
        if(r<5)px((kx+dx+N)%N,(ky+dy+N)%N,.62+.3*Math.abs(Math.sin(r*1.6)),1,.95,.9);}}},rx,ry);
  const stoneTex=(rx,ry)=>makeTex((px,N,Rt)=>{const rh2=N/4,bw=N/3,tint=[];
    for(let i=0;i<16;i++)tint.push(.72+Rt()*.34);
    for(let y=0;y<N;y++){const row=Math.floor(y/rh2),off=(row%2)*bw/2;
      for(let x=0;x<N;x++){const col=Math.floor((x+off)/bw)%3;
        const ex=Math.min((x+off)%bw,bw-(x+off)%bw),ey=Math.min(y%rh2,rh2-y%rh2);
        let v=tint[row*3+col]*(.92+.08*Math.sin(x*.8+y*1.3));
        if(ex<3||ey<3)v*=.48;else if(ex<6||ey<6)v*=1.08;                     // 灰浆缝+石边受光
        px(x,y,v,.97,.98,1.02);}}},rx,ry);
  const box=(list,sx,sy,sz,x,y,z,rx=0,ry=0,rz=0)=>list.push(
    {geo:new THREE.BoxGeometry(sx,sy,sz),matrix:M4(THREE,x,y,z,rx,ry,rz)});
  // 立面局部坐标放盒:中心(cx,cy,cz)+朝向ry,局部+z朝外,rz立面内转,rx绕局部x倾(百叶)
  const fbox=(list,sx,sy,sz,lx,ly,lz,cx,cy,cz,ry,rz=0,rx=0)=>{
    const c=Math.cos(ry),s=Math.sin(ry);
    const m=new THREE.Matrix4().makeTranslation(cx+lx*c+lz*s,cy+ly,cz-lx*s+lz*c)
      .multiply(new THREE.Matrix4().makeRotationY(ry))
      .multiply(new THREE.Matrix4().makeRotationZ(rz))
      .multiply(new THREE.Matrix4().makeRotationX(rx));
    list.push({geo:new THREE.BoxGeometry(sx,sy,sz),matrix:m});};
  const tube=(list,r,a,b,seg=8)=>{seg=lo?Math.max(4,Math.round(seg*.55))
      :mid?Math.max(5,Math.round(seg*.75)):seg; // 管段数随档(三角∝seg)
    const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b);
    const dir=B.clone().sub(A),len=dir.length(),midPt=A.clone().add(B).multiplyScalar(.5);
    const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize());
    list.push({geo:new THREE.CylinderGeometry(r,r,len,seg),
      matrix:new THREE.Matrix4().compose(midPt,q,new THREE.Vector3(1,1,1))});};
  const ball=(list,r,x,y,z,sx=1,sy=1,sz=1)=>list.push(
    {geo:new THREE.SphereGeometry(r,lo?6:mid?7:9,lo?5:mid?6:7),
     matrix:M4(THREE,x,y,z,0,0,0,sx,sy,sz)});
  const faces=[{cx:0,cz:d/2,ry:0,wid:w},{cx:0,cz:-d/2,ry:Math.PI,wid:w},
    {cx:w/2,cz:0,ry:Math.PI/2,wid:d},{cx:-w/2,cz:0,ry:-Math.PI/2,wid:d}];
  if(woodWall){ // 挂板墙四面分板(各面 repeat 按宽,板高恒定)
    for(const sz of[-1,1])box(parts.wall,w,H,.18,0,H/2,sz*(d/2-.09));
    for(const sx of[-1,1])box(parts.wallSide,.18,H,d-.36,sx*(w/2-.09),H/2,0);
  }else box(parts.wall,w,H,d,0,H/2,0);                        // 墙身
  for(const sz of[-1,1])box(parts.stone,w+.24,.55,.3,0,.27,sz*(d/2-.03)); // 石基(程序石纹)
  for(const sx of[-1,1])box(parts.stoneSide,.3,.55,d-.24,sx*(w/2-.03),.27,0);
  box(parts.trim,w+.34,.1,d+.34,0,.58,0);                     // 石基压顶线
  box(parts.trim,w+.3,.22,d+.3,0,H+.08,0);                    // 檐口线脚
  for(let f=1;f<floors;f++)box(parts.trim,w+.12,.14,d+.12,0,f*fh,0); // 层间腰线
  for(const sx of[-1,1])for(const sz of[-1,1])                // 角石
    box(parts.trim,.34,H,.34,sx*(w/2-.05),H/2,sz*(d/2-.05));
  // 墙面分格缝:水平分层线+错缝竖缝(暗线微凸,读作凹缝阴影);基座石块缝更密更深
  for(const f of faces){
    const course=(lo||mid)?1.44:.72; // medium/low 水平分层线疏半
    if(woodWall){const bcx=f.cx+Math.sign(f.cx)*.12,bcz=f.cz+Math.sign(f.cz)*.12;
      fbox(parts.seam,f.wid+.05,.03,.02,0,.28,.005,bcx,0,bcz,f.ry);continue;}
    for(let y=.95;y<H-.2;y+=course)
      fbox(parts.seam,f.wid-.55,.024,.018,0,y,.004,f.cx,0,f.cz,f.ry);
    if(!lo)for(let band=0,y0=.59;y0<H-.3;band++,y0+=course){ // low 省错缝竖缝
      const off=(band%2)*(mid?1.04:.52);
      for(let x=-f.wid/2+.6+off;x<f.wid/2-.45;x+=(mid?2.08:1.04))
        fbox(parts.seam,.024,course-.07,.018,x,y0+course/2,.004,f.cx,0,f.cz,f.ry);}
    const bcx=f.cx+Math.sign(f.cx)*.12,bcz=f.cz+Math.sign(f.cz)*.12; // 基座面外移.12
    fbox(parts.seam,f.wid+.05,.03,.02,0,.28,.005,bcx,0,bcz,f.ry);
    if(!lo)for(let x=-f.wid/2+.35;x<f.wid/2-.2;x+=(mid?1.52:.76))
      fbox(parts.seam,.03,.5,.02,x,.27,.005,bcx,0,bcz,f.ry);}
  // 窗:暗洞进深+框料+十字棂+拱楣(楣石分段+楣心石)+窗台托座;帘幕三式种子选:百叶/双开窗帘/下半纱帘
  const win=(x,y,z,ry)=>{
    const put=(list,sx,sy,sz,lx,ly,lz,rz=0,rx=0)=>fbox(list,sx,sy,sz,lx,ly,lz,x,y,z,ry,rz,rx);
    if(!lo)put(parts.seam,.98,1.36,.03,0,0,.002);             // 洞口暗影边(low 玻璃+侧壁自带)
    put(R()<lit?parts.litGlass:parts.glass,.86,1.24,.06,0,0,.015); // 玻璃(凹进)
    const kind=R();
    if(kind<.4){                                               // 百叶帘:上半斜片+底轨
      put(parts.wood,.9,.07,.05,0,.6,.06);
      if(lo)put(parts.curtain,.8,.52,.02,0,.32,.055);          // low 单片上半遮光
      else for(let i=0;i<(mid?3:6);i++)put(i%2?parts.curtainDark:parts.curtain,
        .8,mid?.14:.075,.018,0,.5-i*(mid?.21:.105),.055,0,.55);
      put(parts.curtainDark,.82,.045,.03,0,-.06,.06);}
    else if(kind<.78){                                         // 双开窗帘:两侧褶皱分区+帘杆
      if(lo){for(const s of[-1,1])put(parts.curtain,.2,1.16,.035,s*.32,-.02,.05);
        put(parts.curtainDark,.86,.16,.04,0,.52,.06);}         // low 双侧片+帘头带
      else{for(const s of[-1,1])for(let i=0;i<(mid?2:3);i++)
          put(i%2?parts.curtainDark:parts.curtain,.09,1.16,.035,s*(.365-i*.09),-.02,.05+(i%2)*.018);
        for(let i=0;i<(mid?3:5);i++)put(i%2?parts.curtainDark:parts.curtain,
          mid?.3:.15,.16,.04,-.32+i*(mid?.32:.16),.52,.06);
        put(parts.metal,1.0,.035,.035,0,.66,.1);
        if(!mid){put(parts.metal,.06,.06,.06,-.52,.66,.1);
          put(parts.metal,.06,.06,.06,.52,.66,.1);}}}
    else{                                                      // 下半纱帘:竖褶缝+上部透光
      put(parts.curtain,.8,.6,.02,0,-.3,.05);
      if(!lo)for(let i=0;i<(mid?3:5);i++)put(parts.curtainDark,.02,.58,.012,
        (mid?-.24:-.32)+i*(mid?.24:.16),-.3,.062);
      if(!lo)put(parts.wood,.86,.05,.04,0,.02,.06);}
    // 洞口侧壁进深(暗侧壁衬出凹进,非贴纸)
    put(parts.trimDark,.07,1.3,.2,-.465,0,.02);put(parts.trimDark,.07,1.3,.2,.465,0,.02);
    put(parts.trimDark,.99,.07,.2,0,.645,.02);put(parts.trimDark,.99,.07,.2,0,-.645,.02);
    put(parts.trim,1.02,.1,.16,0,.67,.06);put(parts.trim,1.02,.1,.16,0,-.67,.06);
    if(!lo){put(parts.trim,.1,1.44,.16,-.51,0,.06);           // low 侧框由洞口侧壁代
      put(parts.trim,.1,1.44,.16,.51,0,.06);}
    if(lo){put(parts.wood,.045,1.24,.045,0,0,.075);            // low 十字棂
      put(parts.wood,.86,.045,.045,0,0,.075);}
    else if(mid){for(const mx of[-.145,.145])                  // medium 六格棂(2竖1横)
        put(parts.wood,.045,1.24,.045,mx,0,.075);
      put(parts.wood,.86,.045,.045,0,0,.075);}
    else{for(const mx of[-.29,0,.29])put(parts.wood,.045,1.24,.045,mx,0,.075);
      put(parts.wood,.86,.045,.045,0,.21,.075);
      put(parts.wood,.86,.045,.045,0,-.21,.075);}
    if(shutters)for(const s of[-1,1]){ // 百叶窗扇:框+斜片+铰链
      put(parts.woodDark,.44,1.4,.05,s*.8,0,.045);
      if(!lo)for(let i=0;i<(mid?3:5);i++)put(parts.wood,.36,mid?.26:.15,.02,
        s*.8,.52-i*(mid?.52:.26),.085,0,.6);
      if(!lo&&!mid){put(parts.metal,.05,.12,.03,s*.565,.45,.08);
        put(parts.metal,.05,.12,.03,s*.565,-.45,.08);}}
    if(lo)put(parts.trim,1.24,.14,.15,0,.72,.05);              // low 单楣梁代浅拱
    else for(let i=0;i<(mid?3:7);i++){const a=Math.PI*(i+.5)/(mid?3:7); // 浅拱楣分段
      put(i%2?parts.trimDark:parts.trim,mid?.55:.27,.13,.15,
        Math.cos(a)*.6,.66+Math.sin(a)*.26,.05,(a-Math.PI/2)*.55);}
    if(!lo)put(parts.trimDark,.15,.24,.17,0,.94,.055);         // 楣心石
    put(parts.trim,1.16,.08,.3,0,-.77,.1,0,.16);                // 斜窗台(滴水)
    if(snow>0)put(parts.snow,1.05,.06,.2,0,-.7,.12);            // 窗台积雪
    if(!lo&&!mid){put(parts.trimDark,.12,.16,.16,-.38,-.88,.05); // 托座(low/medium 省)
      put(parts.trimDark,.12,.16,.16,.38,-.88,.05);}};
  const cols=Math.max(2,Math.round(w/2.1));
  for(let f=0;f<floors;f++){const y=f*fh+1.75;
    for(let i=0;i<cols;i++){const x=lerp(-w/2+1.1,w/2-1.1,cols===1?.5:i/(cols-1));
      if(!(f===0&&Math.abs(x)<1.0))win(x,y,d/2,0);
      win(x,y,-d/2,Math.PI);}
    const sideZ=d>6.5?[-d/4,d/4]:[0];
    for(const sz of[-1,1])for(const zz of sideZ)win(sz*w/2,y,zz,sz*Math.PI/2);}
  if(woodWall){ // 半木构:角板+窗间立柱+层间横梁+檐下斜撑(深木压挂板)
    for(const sx of[-1,1])for(const sz of[-1,1])
      box(parts.woodDark,.26,H,.26,sx*(w/2-.02),H/2,sz*(d/2-.02));
    for(let f=1;f<floors;f++){box(parts.woodDark,w+.06,.2,.1,0,f*fh,d/2+.02);
      box(parts.woodDark,w+.06,.2,.1,0,f*fh,-d/2-.02);
      box(parts.woodDark,.1,.2,d+.06,w/2+.02,f*fh,0);box(parts.woodDark,.1,.2,d+.06,-w/2-.02,f*fh,0);}
    const postXs=[];for(let i=0;i<cols-1;i++)
      postXs.push(lerp(-w/2+1.1,w/2-1.1,cols===1?.5:i/(cols-1))+ (w-2.2)/Math.max(1,cols-1)/2);
    if(!lo)for(const x of postXs)for(const sz of[-1,1]) // low 省窗间立柱/斜撑,留角板+横梁
      box(parts.woodDark,.17,H,.09,x,H/2,sz*(d/2+.015));
    if(!lo)for(const sz of[-1,1])for(const sx of[-1,1]) // 檐下斜撑
      box(parts.woodDark,.14,1.5,.09,sx*(w/2-.75),H-.62,sz*(d/2+.03),0,0,sx*.72);
    box(parts.woodDark,w+.1,.24,.12,0,H-.1,d/2+.03);box(parts.woodDark,w+.1,.24,.12,0,H-.1,-d/2-.03);}
  // 门:门扇四板格(凸框+凹板)+把手/铰链/信箱口/踢脚板+门楣/台阶/门灯
  const zf=d/2+.07;                                            // 门扇前面
  box(parts.wood,1.1,2.25,.1,0,1.13,d/2+.02);
  if(lo)for(const[py,ph]of[[1.68,.68],[.58,.78]])              // low 上下两凹板
    box(parts.woodDark,.84,ph,.02,0,py,zf+.005);
  else for(const px of[-.27,.27])for(const[py,ph]of[[1.68,.8],[.58,.9]]){
    box(parts.woodDark,.3,ph-.12,.02,px,py,zf+.005);           // 凹板
    box(parts.wood,.4,.05,.035,px,py+ph/2,zf+.015);box(parts.wood,.4,.05,.035,px,py-ph/2,zf+.015);
    if(!mid){box(parts.wood,.05,ph,.035,px-.185,py,zf+.015);   // medium 省板格竖框
      box(parts.wood,.05,ph,.035,px+.185,py,zf+.015);}}
  box(parts.wood,.06,2.1,.04,0,1.1,zf+.01);                    // 中梃
  box(parts.metal,.07,.3,.025,.42,1.06,zf+.012);               // 把手底板
  tube(parts.metal,.02,[.42,1.13,zf+.02],[.42,1.13,zf+.1],8);  // 把手颈
  tube(parts.metal,.023,[.2,1.13,zf+.1],[.44,1.13,zf+.1],8);   // 执手横杆
  if(!lo)box(parts.seam,.03,.07,.02,.42,.94,zf+.02);           // 锁孔
  if(!lo)for(const hy of[.35,1.15,1.95]){                      // 铰链:合页片+轴销
    box(parts.metal,.1,.15,.02,-.5,hy,zf+.01);
    if(!mid)tube(parts.metal,.026,[-.56,hy-.09,zf+.01],[-.56,hy+.09,zf+.01],8);}
  if(!lo)box(parts.metal,.36,.07,.025,0,1.15,zf+.02);          // 信箱口
  box(parts.metal,1.02,.14,.02,0,.1,zf+.008);                  // 踢脚板
  box(parts.trim,1.34,.16,.2,0,2.36,d/2+.06);
  box(parts.trim,.14,2.4,.18,-.62,1.2,d/2+.05);box(parts.trim,.14,2.4,.18,.62,1.2,d/2+.05);
  box(parts.trim,1.7,.16,.62,0,.08,d/2+.34);box(parts.trim,1.45,.16,.42,0,.24,d/2+.24);
  if(!lo)tube(parts.metal,.025,[.95,2.42,d/2],[.95,2.42,d/2+.2],6); // 门灯挑臂
  box(parts.metal,.22,.05,.22,.95,2.4,d/2+.2);                 // 灯盖
  box(parts.litGlass,.16,.22,.16,.95,2.25,d/2+.2);
  if(!lo&&!mid)box(parts.metal,.05,.07,.05,.95,2.1,d/2+.2);    // 灯底坠
  if(awning){                                                  // 雨棚:红白条纹+扇贝边垂帘
    const aw=w*.72,n0=Math.max(4,Math.round(aw/.36));
    const n=lo?Math.max(3,Math.round(n0/3)):mid?Math.max(4,Math.round(n0/2)):n0,sw=aw/n;
    for(let i=0;i<n;i++){const x=-aw/2+sw*(i+.5),mat=i%2?parts.curtain:parts.roof;
      box(mat,sw+.006,.06,1.25,x,2.72,d/2+.62,.42,0,0);        // 条纹坡面
      box(mat,sw+.006,.15,.035,x,2.41,d/2+1.205);              // 前垂帘
      if(!lo)ball(mat,sw*.34,x,2.365,d/2+1.205,1,.45,.18);}    // 扇贝边(low 省)
    for(const s of[-1,1])box(parts.roofDark,.035,.15,1.18,s*aw/2,2.63,d/2+.62,.42,0,0);
    box(parts.wood,aw,.09,.06,0,2.98,d/2+.04);                 // 挂墙横梁
    box(parts.wood,aw,.06,.06,0,2.42,d/2+1.12);                // 前横杆
    for(const sx of[-1,1]){box(parts.wood,.07,2.5,.07,sx*w*.33,1.25,d/2+1.12);
      if(!lo){box(parts.wood,.16,.08,.16,sx*w*.33,2.5,d/2+1.12); // 柱头
        box(parts.trim,.2,.12,.2,sx*w*.33,.06,d/2+1.12);}      // 柱础
      tube(parts.wood,.03,[sx*w*.33,2.28,d/2+1.12],[sx*w*.33,2.72,d/2+.06],6);}} // 斜撑
  // 檐沟(三面槽盒)+落水管(弯头/管箍/排水弯头)
  const gutter=(len,cx,cz,ry)=>{
    fbox(parts.metal,len,.035,.2,0,0,0,cx,H+.06,cz,ry);
    fbox(parts.metal,len,.15,.035,0,.06,.085,cx,H+.06,cz,ry);  // 外唇
    if(!lo)for(const s of[-1,1])fbox(parts.metal,.035,.15,.2,s*len/2,.06,0,cx,H+.06,cz,ry);
    if(!lo)for(let x=-len/2+.5;x<len/2;x+=(mid?2.5:1.25))
      fbox(parts.metal,.05,.04,.26,x,-.045,0,cx,H+.06,cz,ry);}; // 托架
  const downpipe=(x,sz,top=H-.3,zOff=.19,fromY=H+.04,fromZ=null)=>{
    const pz=sz*(d/2+zOff);
    tube(parts.metal,.055,[x,fromY,sz*(d/2+(fromZ??.42))],[x,top,pz],10); // 弯头
    tube(parts.metal,.055,[x,.3,pz],[x,top,pz],10);            // 立管
    if(!lo){tube(parts.metal,.055,[x,.3,pz],[x,.07,sz*(d/2+zOff+.16)],10); // 排水弯头
      for(const t of(mid?[.55]:[.25,.55,.85]))
        box(parts.metal,.15,.05,zOff+.06,x,H*t,sz*(d/2+zOff/2));}}; // 管箍
  // 屋顶
  const rh=Math.min(w,d)*.42,ov=.42;
  if(roof==='flat'){box(parts.roof,w+.5,.24,d+.5,0,H+.3,0);
    box(parts.trim,w+.56,.34,.18,0,H+.55,d/2+.2);box(parts.trim,w+.56,.34,.18,0,H+.55,-d/2-.2);
    box(parts.trim,.18,.34,d+.56,-w/2-.2,H+.55,0);box(parts.trim,.18,.34,d+.56,w/2+.2,H+.55,0);
    if(!lo){for(let x=-w/2+.6;x<w/2;x+=(mid?2.2:1.1))          // 屋面分格缝(弱,low 省)
        box(parts.roofDark,.02,.014,d+.3,x,H+.425,0);
      for(let z=-d/2+.6;z<d/2;z+=(mid?2.2:1.1))
        box(parts.roofDark,w+.3,.014,.02,0,H+.425,z);}
    if(lo){for(const s of[-1,1]){box(parts.trim,w+.56,.07,.27,0,H+.755,s*(d/2+.2));
        box(parts.trim,.27,.07,d+.56,s*(w/2+.2),H+.755,0);}}   // low 整条压顶
    else{for(let x=-w/2+.3,i=0;x<w/2+.2;x+=(mid?1.54:.77),i++)for(const s of[-1,1])
        box(i%2?parts.trimDark:parts.trim,mid?1.46:.72,.07,.27,x,H+.755,s*(d/2+.2));
      for(let z=-d/2+.3,i=0;z<d/2+.2;z+=(mid?1.54:.77),i++)for(const s of[-1,1])
        box(i%2?parts.trimDark:parts.trim,.27,.07,mid?1.46:.72,s*(w/2+.2),H+.755,z);}
    box(parts.metal,.24,.16,.34,w/2-.38,H+.5,d/2+.28);         // 泄水口
    downpipe(w/2-.38,1,H+.32,.34,H+.48,.3);
    box(parts.metal,.24,.16,.34,-w/2+.38,H+.5,-d/2-.28);
    downpipe(-w/2+.38,-1,H+.32,.34,H+.48,.3);}
  else{const hip=roof==='hip';
    if(hip){ // 四坡:四棱锥+檐口盒+斜脊分段脊瓦+水平瓦行环+坡面纵沟
      const pyr=new THREE.CylinderGeometry(.02,Math.SQRT1_2,rh,4,1);
      parts.roof.push({geo:pyr,matrix:M4(THREE,0,H+rh/2+.14,0,0,Math.PI/4,0,
        w+ov*2,1,d+ov*2)});
      box(parts.roof,w+ov*2+.1,.14,d+ov*2+.1,0,H+.16,0);
      for(const t of(lo?[.3,.6]:mid?[.22,.45,.68]:[.18,.36,.54,.72])){
        const y=H+.14+rh*t,hx=(w/2+ov)*(1-t)+.03,hz=(d/2+ov)*(1-t)+.03;
        for(const s of[-1,1]){box(parts.roofDark,2*hx,.03,.05,0,y,s*hz);
          box(parts.roofDark,.05,.03,2*hz,s*hx,y,0);}}         // 瓦行环(档位减环)
      if(!lo){for(let x=-w/2+.3;x<w/2;x+=(mid?1.44:.72))for(const s of[-1,1])
          tube(parts.roofDark,.015,[x,H+.2,s*(d/2+ov-.02)],[x*.12,H+rh+.06,s*.07],6);
        for(let z=-d/2+.3;z<d/2;z+=(mid?1.44:.72))for(const s of[-1,1])
          tube(parts.roofDark,.015,[s*(w/2+ov-.02),H+.2,z],[s*.07,H+rh+.06,z*.12],6);}
      for(const sx of[-1,1])for(const sz of[-1,1]){            // 四条斜脊:分段脊瓦
        const a=[sx*(w/2+ov),H+.18,sz*(d/2+ov)],b=[0,H+rh+.14,0],n=lo?1:mid?4:6;
        for(let i=0;i<n;i++)tube(i%2?parts.roofDark:parts.roof,.085,
          a.map((v,k)=>lerp(v,b[k],i/n)),
          a.map((v,k)=>lerp(v,b[k],lo?(i+1)/n:(i+.92)/n)),8);}
      ball(parts.roofDark,.15,0,H+rh+.16,0,1,.85,1);           // 尖顶瓦
      gutter(w+ov*2+.15,0,d/2+ov+.02,0);gutter(w+ov*2+.15,0,-d/2-ov-.02,Math.PI);
      gutter(d+ov*2+.15,w/2+ov+.02,0,Math.PI/2);gutter(d+ov*2+.15,-w/2-ov-.02,0,-Math.PI/2);
      for(const sx of[-1,1])for(const sz of[-1,1])downpipe(sx*(w/2-.32),sz);}
    else{ // 两坡面:暗底板+逐瓦短片(色差/错缝/抖动,无整幅纵沟横线)+分段脊瓦+封檐板+山墙
      const slopeLen=Math.hypot(d/2+ov,rh),ang=Math.atan2(rh,d/2+ov);
      const Rr=rng(seed*977+31),tileMats=[parts.roof,parts.roof,parts.roofA,parts.roofB,parts.roofC];
      const pick=()=>tileMats[Math.floor(Rr()*tileMats.length)]; // 基色加权,相邻可同色
      for(const s of[-1,1]){box(parts.roofDark,w+ov*2,.13,slopeLen,0,H+rh/2+.12,s*(d/4+ov/2),s*ang,0,0); // 底板略暗,瓦缝只读作软阴影
        const ny=Math.cos(ang),nz=s*Math.sin(ang),sa=Math.sin(ang),ca=Math.cos(ang);
        const rowN=Math.max(6,Math.round(slopeLen/.46)),rowLen=slopeLen/rowN;
        const onSlope=(list,sx2,sy2,sz2,x,ly,lz)=>box(list,sx2,sy2,sz2,x,
          H+rh/2+.12+ny*ly-s*sa*lz,s*(d/4+ov/2)+nz*ly+ca*lz,s*ang,0,0);
        if(lo){for(let row=0;row<rowN;row++){                  // low 行带:整行一带+暗底板缝读搭接
            const lz=-slopeLen/2+rowLen*(row+.5);
            onSlope(parts.roof,w+ov*2,.09,rowLen*.8,0,.085+row*.016,lz);}
          for(let x=-w/2-ov+.4;x<w/2+ov-.2;x+=.8)              // 疏筒瓦肋(纵向凸棱身份)
            onSlope(parts.roof,.1,.12,slopeLen-.06,x,.16,0);}
        else for(let row=0;row<rowN;row++){                    // 逐行逐瓦:奇偶行错半瓦
          const lz=-slopeLen/2+rowLen*(row+.5),off=(row%2)*(mid?.4:.2);
          for(let x=-w/2-ov+(mid?.4:.2)+off;x<w/2+ov-(mid?.34:.17);x+=(mid?.8:.4)){
            const ly=.085+row*.016+(Rr()-.5)*.016;             // 逐行搭接外挑:下行压上行,行影可辨
            const xx=x+(Rr()-.5)*.03,mat=pick(),tw=(mid?.69:.345)+(Rr()-.5)*.03;
            onSlope(mat,tw,.09,rowLen+.06,xx,ly,lz);           // 瓦板加厚+行间搭接(下缘即行影线)
            onSlope(mat,.1,.06,rowLen-.02,xx,ly+.06,lz);}}     // 筒瓦肋(纵向凸棱受光)
        // 檐口封檐板+椽尾(檐下结构,非薄片悬空)
        box(parts.woodDark,w+ov*2,.24,.07,0,H+.1,s*(d/2+ov+.01));
        if(!lo)for(let x=-w/2+.3;x<w/2;x+=(mid?1.72:.86))
          box(parts.woodDark,.13,.15,.62,x,H+.02,s*(d/2+.22),s*ang,0,0);
        if(snow>0){const Rs=rng(seed*733+s*17+5);
          for(let x=-w/2-ov;x<w/2+ov-.4;){const seg=.7+Rs()*1.7; // 檐口分段积雪(厚薄/断续)
            if(Rs()<snow+.25)onSlope(parts.snow,seg,.07+Rs()*.06,.55,x+seg/2,
              .15+rowN*.016,slopeLen/2-.3);
            x+=seg+.12+Rs()*.5;}
          for(let i=0;i<Math.round((lo?5:mid?7:10)*snow);i++){ // 屋面雪斑(薄贴瓦面)
            const px2=(Rs()-.5)*(w+ov),lz=(Rs()-.62)*slopeLen*.8;
            onSlope(parts.snow,.7+Rs()*1.6,.035+Rs()*.03,.6+Rs()*1.0,px2,.155,lz);}
          for(let x=-w/2+.2;x<w/2;x+=(lo?.68:mid?.5:.34))if(Rs()<snow*.75){ // 冰凌
            const il=.16+Rs()*.3;
            parts.snow.push({geo:new THREE.ConeGeometry(.032,il,lo?5:6),
              matrix:M4(THREE,x+(Rs()-.5)*.1,H-.02-il/2,s*(d/2+ov+.06),Math.PI,0,0)});}}
        if(!lo)for(let x=-w/2-ov+.21;x<w/2+ov-.1;x+=(mid?.84:.42)) // 檐口瓦当(low 省)
          box(pick(),mid?.26:.13,.07,.05,x+(Rr()-.5)*.02,H+.13+(Rr()-.5)*.015,
            s*(d/2+ov+.01),s*ang,0,0);
        for(const e of[-1,1])box(parts.trim,.09,.2,slopeLen+.05, // 山墙封檐板
          e*(w/2+ov-.03),H+rh/2+.06,s*(d/4+ov/2),s*ang,0,0);}
      const ridgeLen=w+.4,n=lo?1:mid?Math.max(3,Math.round(ridgeLen/.72))
        :Math.max(4,Math.round(ridgeLen/.36)),seg=ridgeLen/n;
      for(let i=0;i<n;i++)tube(lo?parts.roof:pick(),.12,       // 脊瓦分段(low 整条)
        [-ridgeLen/2+seg*i+.02,H+rh+.17,0],[-ridgeLen/2+seg*(i+1)-.02,H+rh+.17,0],10);
      for(const e of[-1,1])ball(parts.roofDark,.16,e*(ridgeLen/2+.05),H+rh+.17,0,1,.9,1); // 脊头
      if(snow>0){const Rs=rng(seed*911+3);
        for(let x=-ridgeLen/2;x<ridgeLen/2-.5;){const seg=.8+Rs()*1.9;
          if(Rs()<snow+.3)box(parts.snow,seg,.11,.44,x+seg/2,H+rh+.3,0);
          x+=seg+.15+Rs()*.6;}}
      if(!lo)for(const e of[-1,1])for(const zz of[-d/4,d/4]) // 山墙檩条端头(low 省)
        box(parts.woodDark,.5,.16,.16,e*(w/2+ov-.12),H+rh*.52,zz);
      for(const s of[-1,1]){ // 山墙(两侧对称外凸.08)+分格缝
        const shape=new THREE.Shape([new THREE.Vector2(-d/2,0),new THREE.Vector2(d/2,0),
          new THREE.Vector2(0,rh)]);
        const gg=new THREE.ExtrudeGeometry(shape,{depth:.16,bevelEnabled:false});
        parts.gable.push({geo:gg,matrix:M4(THREE,s*w/2-.08,H+.16,0,0,Math.PI/2,0)});
        for(let i=1;i<=(lo?0:mid?1:2);i++)box(parts.seam,.018,.024,d*(1-i/3)-.2,
          s*(w/2+.085),H+.16+rh*i/3,0);}
      gutter(w+ov*2+.1,0,d/2+ov+.02,0);gutter(w+ov*2+.1,0,-d/2-ov-.02,Math.PI);
      for(const sx of[-1,1])for(const sz of[-1,1])downpipe(sx*(w/2-.38),sz);}
    // 烟囱:砖身+灰缝环/错缝竖缝+泛水+叠涩+盖板+烟囱管/管口
    const cy=hip?H+rh*.45:H+rh+.35,cx=w*.28;
    box(parts.brick,.52,1.25,.52,cx,cy,0);
    if(!lo)for(let i=0;i<(mid?3:6);i++){const y=cy-.52+i*(mid?.42:.21);
      box(parts.trim,.545,.028,.545,cx,y,0);                   // 水平灰缝
      if(!mid){const off=i%2?.13:-.13;                         // 竖缝错缝
        for(const s of[-1,1]){box(parts.trim,.028,.17,.02,cx+off,y+.1,s*.265);
          box(parts.trim,.02,.17,.028,cx+s*.265,y+.1,off);}}}
    box(parts.metal,.68,.07,.68,cx,hip?H+.14+rh*.5:H+rh+.05,0); // 泛水
    if(!lo)box(parts.brick,.64,.15,.64,cx,cy+.52,0);           // 叠涩
    box(parts.trim,.72,.13,.72,cx,cy+.68,0);                   // 盖板
    tube(parts.brick,.15,[cx,cy+.72,0],[cx,cy+1.06,0],12);    // 烟囱管
    if(!lo){tube(parts.trim,.175,[cx,cy+1.02,0],[cx,cy+1.1,0],12); // 管口圈
      tube(parts.seam,.1,[cx,cy+1.08,0],[cx,cy+1.11,0],12);}  // 烟道口
    if(snow>0)box(parts.snow,.8,.1,.8,cx,cy+.78,0);}           // 烟囱盖板雪帽
  const shade=(c,l)=>new THREE.Color(c).offsetHSL(0,-.03,l).getHex();
  const shadeH=(c,dh,ds,dl)=>new THREE.Color(c).offsetHSL(dh,ds,dl).getHex();
  // 瓦色降饱和:调用方给鲜红也压成陶土色(饱和×.6/明度×.94),雨棚红条纹同享
  const rc=new THREE.Color(roofColor),hsl={};rc.getHSL(hsl);
  rc.setHSL(hsl.h,hsl.s*.6,hsl.l*.94);const roofBase=rc.getHex();
  const wallMat=(rx,ry)=>woodWall?stdMat(THREE,wall,.88,
      {map:sidingTex(rx,ry),bumpMap:sidingTex(rx,ry),bumpScale:.5}):stdMat(THREE,wall,.92);
  const mats={wall:wallMat(w/2.6,H/2.6),wallSide:wallMat(d/2.6,H/2.6),
    gable:wallMat(1/2.6,1/2.6),
    stone:stdMat(THREE,0x9a938a,.95,{map:stoneTex(w/2.4,.55/2.4),bumpMap:stoneTex(w/2.4,.55/2.4),bumpScale:.6}),
    stoneSide:stdMat(THREE,0x9a938a,.95,{map:stoneTex(d/2.4,.55/2.4),bumpMap:stoneTex(d/2.4,.55/2.4),bumpScale:.6}),
    snow:stdMat(THREE,0xeef3f8,.8),
    trim:stdMat(THREE,shade(wall,.10),.9),
    trimDark:stdMat(THREE,shade(wall,-.05),.9),seam:stdMat(THREE,shade(wall,-.26),.95),
    roof:stdMat(THREE,shade(roofBase,.025),.9),
    roofA:stdMat(THREE,shadeH(roofBase,.012,-.03,.055),.9),     // 逐瓦色差三档:加大明度差,远看瓦行可辨
    roofB:stdMat(THREE,shadeH(roofBase,-.014,-.04,-.045),.92),
    roofC:stdMat(THREE,shadeH(roofBase,.006,.02,.09),.88),
    roofDark:stdMat(THREE,shade(roofBase,-.13),.94),           // 底板压暗衬瓦缝/行影(非整幅黑网格)
    wood:stdMat(THREE,0x6a4a30,.85),woodDark:stdMat(THREE,0x4e3520,.88),
    curtain:stdMat(THREE,0xe9dcc4,.95),curtainDark:stdMat(THREE,0xc9b48e,.95),
    metal:stdMat(THREE,0x50555c,.45,{metalness:.55}),brick:stdMat(THREE,0x9a5a44,.92),
    glass:stdMat(THREE,0x2c3e4a,.18,{metalness:.1}),
    litGlass:stdMat(THREE,0xffc978,.4,{emissive:0xffa63d,emissiveIntensity:1.15})};
  // 材质组合并:high 每材质一 mesh(旧行为);medium 瓦色四档→两档+灰泥同材质墙面合并;
  // low 同族折叠(墙/石基/线脚/瓦/木/帘各一),色相身份保留、只丢同族明度差与贴图 repeat 差。
  const groups=lo?[['wall','wallSide','gable'],['stone','stoneSide'],['trim','trimDark'],
      ['seam'],['roof','roofA','roofB','roofC'],['roofDark'],['glass'],['litGlass'],
      ['wood','woodDark'],['curtain','curtainDark'],['metal'],['brick'],['snow']]
    :mid?[['wall',...(woodWall?[]:['wallSide','gable'])],
      ...(woodWall?[['wallSide'],['gable']]:[]),
      ['stone','stoneSide'],['trim'],['trimDark'],['seam'],
      ['roof','roofA','roofC'],['roofB'],['roofDark'],['glass'],['litGlass'],
      ['wood'],['woodDark'],['curtain'],['curtainDark'],['metal'],['brick'],['snow']]
    :Object.keys(parts).map(k=>[k]);
  // 细节组关投影:影图提交账按 caster mesh 数付,分格缝/玻璃/帘幕影在低档影图不可读
  const noCast=lo?new Set(['seam','glass','litGlass','curtain','metal'])
    :mid?new Set(['seam','glass','litGlass','curtain','curtainDark']):null;
  for(const grp of groups){const items=grp.flatMap(k=>parts[k]);
    if(!items.length)continue;
    const m=mesh(THREE,merge(THREE,items),mats[grp[0]]);
    if(noCast&&noCast.has(grp[0]))m.castShadow=false;
    g.add(m);}
  return g;}

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 building 保留兼容。
export { building as makeBuilding };
