// forms/camel @approx 双峰驼(精细化 v2+critic R1):脊线放样躯干+肩臀肌肉群+双峰鬃簇+S颈喉鬃
// +短宽钝吻头(眼睑/睫/鼻翼/嘴线/耳内)+粗壮双段腿(关节/肌腱/双趾分离+趾甲)
// +材质分区(腹/吻浅色、鬃毛仅深一档)+鞍毯纹样/流苏/肚带/镫。
// R1:鬃毛改短密低矮椭球簇半埋贴体(弃尖锥背刺),喉垂缩小贴颈,躯干胸深/腹垂/腰收
// 剖面曲线+肩臀转折,腿上段再加粗,吻缩短加宽(弃鳄鱼长吻)。
// R2:腹下浅色块像挂白布→腹色只比毛色浅一档(belly 桶)、椭球收窄上埋只露腹底
// 薄层;颈前垂坠团→喉垂再缩小埋入颈面,喉鬃锚点内收贴颈前缘(原锚点悬空)。
// R3:跪姿腹下浅色仍像白布挂(站姿已好)→仅 kneel 腹块再上埋收窄缩短、腹色再
// 接近毛色(lerp .22→.10),只露腹底薄 crescent;站姿参数不变。
// 反团块:肌肉为斜置拉长椭球半埋入躯干只露轮廓转折,非正球堆叠;锥度连续。
// 参数:{height(肩高),seed,pose stand/kneel,saddle(bool),coat,detail 0低/1中/2高(默认2)}
// 返回 Group,原点地面中心,头朝+Z;子 mesh 带 name(fur/pale/belly/mid/mane/dark/nail/
// blanket/red/cream/teal/leather/metal)供场景夜景材质重绑按名映射。
import{rng,lerp,clamp,profile,loft,merge,M4,blob,stdMat,mesh}from'./kit.js';
export function camel(THREE,{height=1.95,seed=1,pose='stand',saddle=true,coat=0xb98d5f,detail=2}={}){
  const D=clamp(typeof detail==='string'?({low:0,med:1,medium:1,high:2}[detail]??2):detail,0,2);
  const R=rng(seed*97+3),g=new THREE.Group(),H=height;
  const kneel=pose==='kneel',bodyY=H*(kneel?.52:.78),L=H*1.18;
  // 材质分区桶:毛色派生浅/中/鬃,换 coat 时分区关系保持
  const coatC=new THREE.Color(coat);
  const paleC=coatC.clone().lerp(new THREE.Color(0xf3e3c8),.55);
  const bellyC=coatC.clone().lerp(new THREE.Color(0xf3e3c8),kneel?.10:.22); // R2/R3 腹色接近毛色,跪姿再浅半档
  const midC=coatC.clone().multiplyScalar(.76);
  const maneC=coatC.clone().lerp(new THREE.Color(0x38260f),.36); // 鬃毛仅比毛色深一档,非近黑
  const B={fur:[],pale:[],belly:[],mid:[],mane:[],dark:[],nail:[],red:[],cream:[],teal:[],leather:[],metal:[]};
  const sw=6+2*D,sh=5+D; // 球面分段随 detail
  const add=(b,geo,x=0,y=0,z=0,rx=0,ry=0,rz=0,sx=1,sy=sx,sz=sx)=>
    B[b].push({geo,matrix:M4(THREE,x,y,z,rx,ry,rz,sx,sy,sz)});
  // 拉长椭球(肌肉/团块半埋):r 基准半径,s* 非均匀缩放
  const ell=(b,r,x,y,z,sx=1,sy=1,sz=1,rx=0,ry=0,rz=0)=>
    add(b,new THREE.SphereGeometry(r,sw,sh),x,y,z,rx,ry,rz,sx,sy,sz);
  // 毛簇单束:压扁锥,仅留给鞍毯流苏/睫毛(鬃毛用下方低矮簇,尖锥像背刺)
  const tuft=(b,x,y,z,len,rx=Math.PI,rz=0,ry=0,rs=.26)=>
    add(b,new THREE.ConeGeometry(len*rs,len,5),x,y,z,rx,ry,rz,1,1,.48);
  // 鬃毛簇:短密低矮椭球半埋贴体,沿锚点链以<簇长一半的间距重叠铺满,
  // 只露出低矮起伏的毛脊/垂帘轮廓,无尖端。mode:crest 沿体表横卧(峰顶/颈背/头顶),
  // hang 沿体表垂贴(喉鬃/峰侧/腿后/尾);tilt 为贴合体表斜面的 rx 倾角。
  const maneRow=(pts,len,mode='crest',tilt=0)=>{
    let path=0;for(let i=1;i<pts.length;i++)
      path+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1],pts[i][2]-pts[i-1][2]);
    const n=Math.max(4,Math.ceil(path/(len*.42)*(0.62+0.23*D))); // 间距仍<簇长一半,重叠成帘
    for(let i=0;i<n;i++){const f=n===1?0:i/(n-1)*(pts.length-1),
        k=Math.min(pts.length-2,Math.floor(f)),u=f-k,a=pts[k],c=pts[k+1];
      const r=len*.5*(0.85+R()*.3),side=(i%2?1:-1)*H*.006;
      const x=lerp(a[0],c[0],u)+(mode==='crest'?side:(R()-.5)*H*.01),
            y=lerp(a[1],c[1],u)+(R()-.5)*H*.006,z=lerp(a[2],c[2],u)+(R()-.5)*H*.008;
      // 低面数二十面体簇:切面打散轮廓如蓬毛,且不因簇数密而爆三角数
      if(mode==='crest') // 横卧:长轴沿 z、低高、窄宽,中心埋入体表
        add('mane',new THREE.IcosahedronGeometry(r,0),x,y,z,tilt+(R()-.5)*.25,(R()-.5)*.5,(R()-.5)*.3,.68,.5,1.35);
      else // 垂贴:长轴沿 y、薄贴体表,下端钝圆
        add('mane',new THREE.IcosahedronGeometry(r,0),x,y,z,tilt+(R()-.5)*.2,(R()-.5)*.5,(R()-.5)*.25,.78,1.3,.6);}};
  // ---- 躯干:臀(-Z)→肩(+Z)放样;脊线下沉+剖面分段(臀圆→腰收→腹垂→胸深→颈根收),
  // 平滑剖面(smoothstep 插值)使腹线呈垂曲线而非香肠直筒,肩/臀处有转折 ----
  const spine=[[-.53,.045],[-.42,.02],[-.22,-.005],[0,-.035],[.22,-.04],[.40,-.015],[.53,.04]]
    .map(([z,y])=>new THREE.Vector3(0,bodyY+y*H,z*L));
  const sp=pts=>t=>{for(let i=1;i<pts.length;i++)if(t<=pts[i][0]){
      const[a,ra]=pts[i-1],[b,rb]=pts[i],u=clamp((t-a)/Math.max(1e-6,b-a),0,1);
      return lerp(ra,rb,u*u*(3-2*u));}return pts[pts.length-1][1];};
  const torsoRx=sp([[0,.05],[.08,.145],[.2,.172],[.38,.166],[.55,.17],[.72,.164],[.86,.152],[.96,.105],[1,.055]]);
  const torsoRy=sp([[0,.065],[.07,.175],[.18,.212],[.32,.222],[.48,.238],[.64,.23],[.8,.218],[.92,.175],[1,.095]]);
  B.fur.push({geo:loft(THREE,spine,t=>[H*torsoRx(t),H*torsoRy(t)],
    {seg:26+4*D,rad:12+2*D,up:new THREE.Vector3(0,1,0)})});
  // 腹部浅色垂腹 R2:收窄(x 半径 .135H→.09H,侧面埋入躯干截面内)+下沉贴腹底,
  // 只在腹底露一层窄薄浅色,两端随椭球上收埋入(不拉平腹线,非侧面挂白布)
  // R3 kneel:中心上埋 .215→.165(底缘 bodyY-.273H→-.223H,只略低于躯干腹底)、
  // 横向收窄 .78→.68、纵向缩短 1.5→1.3,折叠腿间不再垂出浅色布片;stand 原值
  ell('belly',H*.115,0,bodyY-H*(kneel?.165:.215),-L*.01,kneel?.68:.78,.5,kneel?1.3:1.5);
  ell('belly',H*.06,0,bodyY-H*.12,L*.42,.68,.85,.9,.35); // 胸前浅色(同腹色,缩小埋入)
  ell('fur',H*.09,0,bodyY-H*.17,L*.42,.72,1.05,1.0,.3);  // 胸骨深 keel,前腿间下沉
  ell('fur',H*.11,0,bodyY+H*.10,L*.40,.95,.85,1.25,.55); // 颈根斜方肌楔
  ell('fur',H*.115,0,bodyY+H*.085,-L*.42,1.0,.9,1.1,-.4); // 臀顶圆丘
  // 肩/臀肌肉群:斜置拉长椭球半埋,两侧轮廓转折(治团块/腿细);R1 再放大下沉
  for(const s of[-1,1]){
    ell('fur',H*.115,s*H*.118,bodyY-H*.03,L*.345,.55,1.35,1.05,.38,0,s*.06); // 肩胛-上臂
    ell('mid',H*.082,s*H*.132,bodyY-H*.12,L*.385,.44,1.2,.82,.25);            // 肩前肌腹(深一档)
    ell('fur',H*.125,s*H*.12,bodyY-H*.055,-L*.365,.58,1.38,1.15,-.34,0,-s*.05); // 大腿臀肌
    ell('mid',H*.088,s*H*.134,bodyY-H*.14,-L*.30,.42,1.15,.88,-.5);           // 股后肌腹
    ell('fur',H*.07,s*H*.105,bodyY-H*.17,L*.30,.62,1.25,.95,.15);             // 前臂上段
    ell('mid',H*.055,s*H*.15,bodyY-H*.10,-L*.10,.3,1.05,1.5,-.1);             // 腰侧收分(腹垂后转折)
  }
  // ---- 双峰:压扁噪声团块+峰顶深色鬃簇+峰基裙边 ----
  for(const[z,s]of[[.16,1],[-.24,.88]]){
    B.fur.push({geo:blob(THREE,H*.16,seed+z*10,.15),
      matrix:M4(THREE,0,bodyY+H*.17,z*L,0,R()*.6,0,.74*s,1.06*s,1.14*s)});
    const topY=bodyY+H*.17+H*.16*1.06*s;
    // 峰顶鬃:低矮簇中心埋入峰顶下 H*.03,只露贴体毛脊(非背刺)
    maneRow([[0,topY-H*.03*s,z*L-H*.10*s],[0,topY-H*.018*s,z*L],[0,topY-H*.034*s,z*L+H*.10*s]],
      H*.072*s,'crest',-.12);
    if(D>=1)for(const sd of[-1,1]) // 峰侧垂毛:短簇贴峰面
      maneRow([[sd*H*.09*s,topY-H*.105*s,z*L-H*.07*s],[sd*H*.10*s,topY-H*.135*s,z*L+H*.06*s]],
        H*.06*s,'hang',.1);
  }
  // ---- 颈:S 曲线放样(根粗头细)+喉垂+喉鬃/颈背短鬃 ----
  const neckBase=new THREE.Vector3(0,bodyY+H*.06,L*.46);
  const headBase=new THREE.Vector3(0,bodyY+H*(kneel?.34:.46),L*.78);
  B.fur.push({geo:loft(THREE,[neckBase,
      new THREE.Vector3(0,bodyY+H*.02,L*.62),
      new THREE.Vector3(0,bodyY+H*(kneel?.20:.30),L*.72),headBase],
    profile([[0,H*.115],[.45,H*.082],[1,H*.058]]),{seg:18+3*D,rad:10+2*D})});
  // 喉垂皮 R2:再缩小收窄、大半埋入颈面(底缘与颈下缘齐平),只留贴颈褶边色块
  ell('mid',H*.044,0,bodyY-H*.01,L*.60,.4,1.2,.7,.5);
  // 喉鬃:短密垂贴簇沿颈前缘自胸至颌(双峰驼标志);R2 锚点内收至颈前缘表面
  // (原下段锚点离颈轴>颈半径,簇团悬空垂坠),簇长同步缩短;颈背低矮毛脊沿后缘
  maneRow([[0,bodyY-H*.045,L*.565],[0,bodyY+H*.045,L*.68],
    [0,bodyY+H*(kneel?.175:.235),L*.745],[0,headBase.y-H*.06,headBase.z+H*.01]],H*.06,'hang',.38);
  maneRow([[0,bodyY+H*.125,L*.485],[0,bodyY+H*(kneel?.145:.225),L*.625],
    [0,headBase.y-H*.025,headBase.z-H*.04]],H*.062,'crest',-.55);
  // ---- 头:R1 吻缩短约1/4、吻端加宽约1/3的钝吻(颅宽→吻微收)+额/颊/下颌+面部细节 ----
  const hz=headBase.z,hy=headBase.y;
  B.fur.push({geo:loft(THREE,[new THREE.Vector3(0,hy,hz-H*.05),
      new THREE.Vector3(0,hy+H*.018,hz+H*.10),new THREE.Vector3(0,hy-H*.006,hz+H*.205)],
    t=>[lerp(H*.07,H*.05,t),lerp(H*.08,H*.056,t)],{seg:14,rad:10+2*D,up:new THREE.Vector3(0,1,0)})});
  ell('fur',H*.058,0,hy+H*.045,hz+H*.045,.92,.8,1.15);                 // 额丘
  ell('mid',H*.04,0,hy+H*.05,hz+H*.125,.7,.5,1.25,-.12);              // 鼻梁脊(短宽)
  B.fur.push({geo:loft(THREE,[new THREE.Vector3(0,hy-H*.052,hz-H*.01),
      new THREE.Vector3(0,hy-H*.06,hz+H*.155)],
    profile([[0,H*.046],[1,H*.032]]),{seg:8,rad:8+2*D})});            // 下颌(短宽)
  ell('pale',H*.038,0,hy-H*.056,hz+H*.18,1.05,.65,1.1);               // 颏/下唇浅色
  ell('pale',H*.046,0,hy-H*.01,hz+H*.20,1.02,.92,.95);                // 吻端浅色罩(钝圆)
  for(const s of[-1,1]){
    ell('fur',H*.047,s*H*.045,hy-H*.028,hz+H*.04,.65,.95,1.2,.15);   // 颊/咬肌
    // 耳:外耳压扁锥+内耳浅色+耳缘低矮簇毛
    add('fur',new THREE.ConeGeometry(H*.027,H*.08,8),s*H*.052,hy+H*.088,hz-H*.035,-.25,0,-s*.5,1,1,.52);
    add('pale',new THREE.ConeGeometry(H*.016,H*.052,7),s*H*.058,hy+H*.082,hz-H*.026,-.2,0,-s*.55,1,1,.4);
    if(D>=1)ell('mane',H*.02,s*H*.055,hy+H*.1,hz-H*.04,.8,.55,1.1,-.2,0,-s*.4);
    // 眼:眉弓+眼球(高光)+眼睑盖+睫毛扇
    ell('mid',H*.026,s*H*.052,hy+H*.052,hz+H*.062,.5,.55,1.25,0,0,s*.25); // 眉弓
    ell('dark',H*.0165,s*H*.06,hy+H*.03,hz+H*.075,.72,1,1);              // 眼球
    if(D>=1)ell('cream',H*.0045,s*H*.069,hy+H*.038,hz+H*.086,1,1,1);     // 高光点
    ell('mid',H*.019,s*H*.058,hy+H*.043,hz+H*.075,.42,.52,1.15,0,0,s*.3); // 上眼睑
    if(D>=2)for(let i=0;i<4;i++){const u=i/3;                              // 睫毛
      tuft('dark',s*H*.068,hy+H*(.046-u*.008),hz+H*(.052+u*.045),H*.024,
        Math.PI*.72,-s*(.9-u*.35),0,.15);}
    // 鼻翼+鼻孔(逗点形)+上唇瓣:随钝吻前移内收、横向加宽
    ell('pale',H*.022,s*H*.032,hy+H*.014,hz+H*.208,.85,.75,1.1,0,s*.4);
    ell('dark',H*.01,s*H*.026,hy+H*.016,hz+H*.226,.8,.6,1.2,.5,s*.5);
    ell('pale',H*.023,s*H*.022,hy-H*.036,hz+H*.215,.95,.7,1.05);         // 分裂上唇瓣
    // 嘴线:自吻端沿侧面向后上挑的细管
    B.dark.push({geo:loft(THREE,[
      new THREE.Vector3(s*H*.045,hy-H*.032,hz+H*.22),
      new THREE.Vector3(s*H*.055,hy-H*.042,hz+H*.165),
      new THREE.Vector3(s*H*.058,hy-H*.032,hz+H*.105)],
      profile([[0,H*.0038],[1,H*.003]]),{seg:8,rad:5})});
  }
  maneRow([[0,hy+H*.082,hz-H*.02],[0,hy+H*.088,hz+H*.03]],H*.048,'crest',-.1); // 头顶低矮簇毛
  // ---- 腿:上段粗/下段细+关节/肌腱/双趾分离+趾甲;跪姿折叠 ----
  const legAt=(x,z,front)=>{
    const hip=new THREE.Vector3(x,bodyY-H*.08,z);
    let knee,ankle,foot;
    if(kneel){knee=new THREE.Vector3(x,H*.10,z+(front?H*.17:-H*.05));
      ankle=new THREE.Vector3(x,H*.065,z+(front?-H*.15:H*.19));
      foot=new THREE.Vector3(x,H*.035,ankle.z+H*.10);}
    else{const sway=(R()-.5)*H*.025;
      knee=new THREE.Vector3(x,bodyY-H*.40,z+(front?-H*.01:H*.055)+sway);
      ankle=new THREE.Vector3(x,H*.17,z+(front?H*.012:-H*.02)+sway);
      foot=new THREE.Vector3(x,H*.035,ankle.z+H*.055);}
    // R1 腿上段再加粗:根/中/膝半径 +10~17%,肌腹前后向加厚(侧面不显细,横向不外撑)
    const upR=front?.086:.096;
    B.fur.push({geo:loft(THREE,[hip,knee],profile([[0,H*upR],[.55,H*.068],[1,H*.054]]),{seg:9,rad:9+2*D})});
    B.fur.push({geo:loft(THREE,[knee,ankle],profile([[0,H*.054],[1,H*.035]]),{seg:9,rad:9+2*D})});
    // 肌腹:前腿前臂/后腿腓肠,沿上段斜置
    ell('fur',H*.07,lerp(hip.x,knee.x,.45),lerp(hip.y,knee.y,.45),
      lerp(hip.z,knee.z,.45)+(front?H*.014:-H*.024),.68,1.6,1.0,front?.12:-.3);
    ell('fur',H*.052,lerp(knee.x,ankle.x,.3),lerp(knee.y,ankle.y,.3),
      lerp(knee.z,ankle.z,.3)-H*.012,.66,1.5,.9,.1);                  // 下段上部肌腱团
    // 膝/踝关节团+膝茧垫(前腿正面深色,跪姿承重面)+后踝尖
    ell('fur',H*.055,knee.x,knee.y,knee.z,.92,.95,.98);
    if(front)ell('mane',H*.045,knee.x,knee.y-(kneel?H*.012:0),knee.z+H*.038,.85,.95,.5,kneel?.9:.15);
    else add('fur',new THREE.ConeGeometry(H*.028,H*.075,7),knee.x,knee.y+H*.01,knee.z-H*.052,-Math.PI*.62,0,0,1,1,.7);
    ell('fur',H*.04,ankle.x,ankle.y,ankle.z,.9,.9,.95);                // 球节
    if(D>=1)B.mid.push({geo:loft(THREE,[                              // 后侧肌腱脊
      new THREE.Vector3(knee.x,knee.y-H*.02,knee.z-H*.045),
      new THREE.Vector3(ankle.x,ankle.y+H*.03,ankle.z-H*.035)],
      profile([[0,H*.014],[1,H*.011]]),{seg:6,rad:6})});
    if(front&&D>=1)maneRow([[x,lerp(hip.y,knee.y,.55),lerp(hip.z,knee.z,.55)-H*.055],
      [x,knee.y+H*.03,knee.z-H*.052]],H*.062,'hang',.15);               // 前腿后侧短密垂毛
    // 系部斜落+双趾分离(外撇)+趾甲+足垫
    B.fur.push({geo:loft(THREE,[ankle,new THREE.Vector3(foot.x,H*.045,foot.z-H*.02)],
      profile([[0,H*.034],[1,H*.036]]),{seg:5,rad:8})});
    ell('pale',H*.044,foot.x,H*.014,foot.z+.01*H,1.12,.34,1.55);       // 足垫浅色
    for(const s of[-1,1]){
      ell('fur',H*.038,foot.x+s*H*.03,H*.03,foot.z+H*.018,.82,.58,1.55,0,s*.14);
      add('nail',new THREE.ConeGeometry(H*.0145,H*.04,6),
        foot.x+s*H*.037,H*.02,foot.z+H*.075,Math.PI*.58,s*.14,0,1,.5,1); // 趾甲前下指
    }};
  legAt(-H*.112,L*.34,true);legAt(H*.112,L*.34,true);
  legAt(-H*.122,-L*.36,false);legAt(H*.122,-L*.36,false);
  // ---- 尾:垂放样+深色簇毛束 ----
  B.fur.push({geo:loft(THREE,[new THREE.Vector3(0,bodyY+H*.09,-L*.52),
      new THREE.Vector3(H*.015,bodyY-H*.10,-L*.575),
      new THREE.Vector3(H*.025,bodyY-H*.26,-L*.58)],
    profile([[0,H*.026],[1,H*.014]]),{seg:10,rad:7})});
  maneRow([[H*.025,bodyY-H*.235,-L*.58],[H*.03,bodyY-H*.33,-L*.575]],H*.075,'hang',.08); // 尾簇短密钝圆
  // ---- 合并各材质分区 ----
  const mats={fur:stdMat(THREE,coat,.94),pale:stdMat(THREE,paleC,.95),belly:stdMat(THREE,bellyC,.95),
    mid:stdMat(THREE,midC,.94),mane:stdMat(THREE,maneC,.97),
    dark:stdMat(THREE,0x241610,.32),nail:stdMat(THREE,0x5c4a38,.6),
    red:stdMat(THREE,0x9a3d34,.92),cream:stdMat(THREE,0xe8d9b0,.9),
    teal:stdMat(THREE,0x2e6f6a,.9),leather:stdMat(THREE,0x5d3d22,.82),
    metal:stdMat(THREE,0x8a8d90,.45,{metalness:.65})};
  const addNamed=(b)=>{if(B[b].length){const m=mesh(THREE,merge(THREE,B[b]),mats[b]);
    m.name=b;g.add(m);}};
  for(const b of['fur','pale','belly','mid','mane','dark','nail'])addNamed(b);
  if(saddle){ // ---- 鞍毯垂边+纹样/流苏+鞍架座垫+肚带/镫 ----
    const blanketY=bodyY+H*.245,blanketZ=-L*.04;
    const blanket=new THREE.BoxGeometry(H*.40,H*.05,H*.44,10,1,10);
    {const p=blanket.attributes.position;
     for(let i=0;i<p.count;i++){const x=p.getX(i);
       p.setY(i,p.getY(i)-Math.pow(Math.abs(x)/(H*.2),2.4)*H*.165);} // 两侧垂落
     blanket.computeVertexNormals();}
    const bg=mesh(THREE,blanket,mats.red);bg.name='blanket';bg.position.set(0,blanketY,blanketZ);g.add(bg);
    // 斜面纹样:顺垂落坡面贴条纹+菱格(八面体压扁),坡面角由垂落函数导数
    const slopeY=a=>blanketY+H*.027-Math.pow(a/(H*.2),2.4)*H*.165;
    const slopeA=a=>Math.atan(1.98*Math.pow(a/(H*.2),1.4));
    for(const s of[-1,1]){
      for(const[a,b,w]of[[.105,'cream',.016],[.128,'teal',.011],[.175,'cream',.02]])
        add(b,new THREE.BoxGeometry(H*w,H*.007,H*.425),s*H*a,slopeY(H*a),blanketZ,0,0,-s*slopeA(H*a));
      if(D>=1){const n=D>=2?5:3;
        for(let i=0;i<n;i++){const z=blanketZ+(i/(n-1)-.5)*H*.34;
          add(i%2?'teal':'cream',new THREE.OctahedronGeometry(H*.026),
            s*H*.152,slopeY(H*.152),z,0,0,-s*slopeA(H*.152),.32,.85,1.25);}}
      // 底边流苏:红/奶油交替垂锥
      const nf=D>=2?13:D>=1?9:5;
      for(let i=0;i<nf;i++){const z=blanketZ+(i/(nf-1)-.5)*H*.42;
        tuft(i%2?'cream':'red',s*H*.198,blanketY-H*.185,z,H*.055);}
      // 镫带+镫
      add('leather',new THREE.BoxGeometry(H*.012,H*.24,H*.03),s*H*.185,blanketY-H*.16,blanketZ+H*.02,0,0,s*.1);
      add('metal',new THREE.TorusGeometry(H*.032,H*.007,6,12),s*H*.20,blanketY-H*.30,blanketZ+H*.02,0,Math.PI/2,0,1,1.25,1);
    }
    if(D>=1)for(const e of[-1,1]){ // 前后边流苏(短)
      const nf=D>=2?9:6;
      for(let i=0;i<nf;i++){const x=(i/(nf-1)-.5)*H*.34;
        tuft(i%2?'red':'cream',x,blanketY-Math.pow(Math.abs(x)/(H*.2),2.4)*H*.165-H*.035,
          blanketZ+e*H*.218,H*.045);}}
    // 鞍架:前后弓+座垫+座面
    for(const z of[-.135,.135])add('leather',
      new THREE.TorusGeometry(H*.072,H*.012,7,14,Math.PI),
      0,blanketY+H*.028,blanketZ+z*H,0,Math.PI/2,0);
    add('leather',new THREE.BoxGeometry(H*.145,H*.024,H*.29),0,blanketY+H*.04,blanketZ);
    ell('red',H*.075,0,blanketY+H*.055,blanketZ,1.05,.34,1.85); // 座垫
    add('metal',new THREE.SphereGeometry(H*.016,8,6),0,blanketY+H*.115,blanketZ+H*.135); // 前鞍头饰
    // 肚带:椭圆环绕腹(压住毯边)+带扣;R1 随腹垂加深下扩,带底露于腹下
    add('leather',new THREE.TorusGeometry(H*.24,H*.013,7,26),
      0,bodyY-H*.01,blanketZ+H*.03,0,0,0,.88,1.18,1);
    add('metal',new THREE.BoxGeometry(H*.012,H*.045,H*.05),H*.212,bodyY-H*.06,blanketZ+H*.03,0,0,.2);
    for(const b of['red','cream','teal','leather','metal'])addNamed(b);
  }else addNamed('cream'); // 无鞍时眼高光

  return g;}

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 camel 保留兼容。
export { camel as makeCamel };
