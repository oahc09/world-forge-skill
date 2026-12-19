// forms/pine @approx 松树3变体:spruce云杉(层塔)/pine油松(高干子簇伞冠)/young幼松(稀疏)
// 反复制锥/叶垫盘子:干皮纵脊+根flare、二级小枝、叶垫降为更小更密的暗色芯层,
// 表面覆针叶簇(多刺喷实例化,基暗梢亮双色),油松冠拆子簇高低错落留负空间。
// critic R1:松果小而深褐、藏叶下半露;云杉垫三轴异形+大倾角+外梢下垂+层间填充垫破盘子层叠;
// 油松簇垫/针簇加密并补下裙,盖住簇内分叉枝。
// critic R2(实拍):油松侧簇顶与顶簇齐平致冠顶平盘→侧簇整体下沉拉开高差、顶簇收窄加高成隆起穹顶;
// 云杉下部 shade≈0 全落最暗垫色成暗团→垫色基底提亮+下层 shade 设地板、外梢垫加重透光梯度。
// R3 精细化:叶垫芯再收小压暗、针簇双环放射(内环上扬/外环垂梢)加密覆面破盘垫与棒棒糖复制感;
// 逐垫色相/明度抖动、雪盖改概率斑块(偏移/尺度/厚度逐垫差,非整层白盘);枝层随机缺枝留负空间;
// 子对象命名 wood/pads/tufts/cones/snow 供场景按名 LOD(勿按 child 下标)。
// v17 大叶团体积+枝干结构:叶垫 sy 加厚/簇体竖向加高/垫数加密成体积而非盘层;
// 枝基领口膨大+一级枝加粗+二级小枝加密+油松簇内分叉加密,枝干连到簇心可读。
// v18 枝弯曲分级+冠内透光孔+多级枝序:枝改五点 S 曲线(下垂-侧摆-梢上翘,弯幅随层级/长度分级);
// 冠内预设透光孔(核内垫/簇大部剔除、孔缘垫收缩提亮),负空间透出背景破暗团;
// 二级小枝再分三级细枝、油松簇内分叉再分子叉,枝序三级可读。
// v19 主干 S 弯+偏冠重心:干中心线=倾斜项+S 项(中段反弯,根锚定/梢归倾斜向),
// 枝基/孔/填充垫全走同一 tX/tZ 中心线函数;冠重心沿倾斜向偏移、迎倾侧枝加长。
// 逆光透叶见导出 applyBacklight(世界空间透射项,场景层链式注入,勿被 onBeforeCompile 覆盖)。
// v21 云杉柱状形体分层:凹母线(裙摆外张/中上收窄)+轮生长短层交替+方位三叶瓣破圆柱剪影;
// 层间填充垫只填内芯不填层缝、层下暗影垫作层间影线、垫收小减厚免桥接层距——层塔须读出层。
// v22 层间间隙+垂枝下缘+针叶方向:云杉垫压扁展宽(sy×.66/水平×1.18)使垫竖向半厚<层距一半,
// 影线垫贴层下沿压扁、填充只留内芯,外环留真间隙;枝 droop 加大/梢上翘收,外梢垫垂到枝下,
// 层下缘垂针簇帘(dir 朝外下)成扇贝下缘;针簇方向场随 k 由上扬转下垂,梢簇朝外下垂喷;
// 每层外缘顶亮针簇+层下暗影带成价值带,间隙靠明暗带在中景可读;主梢加密垫+垂簇遮冠顶主干。
// v23 间隙梯度+枝梢下挂:层距/垫厚/填充量/影带位置四量同梯度(下层疏而透、上层密而叠),
// 单改层距会被填充与影带填平;枝梢加木质细梢+垂帘簇下挂链,下层长上层短,剪影下缘出齿。
// 参数:{variant,height,seed,snow(0-1),lean,bendAmp(S弯幅倍率),detail(1全/0.5中/0.25成林)} 返回 Group
// draw call:干枝合并1 + 叶垫/针簇/松果实例化各1 (+雪盖1)。
import{rng,lerp,clamp,profile,loft,merge,M4,displace,stdMat,mesh}from'./kit.js';
const C=(THREE,hex)=>new THREE.Color(hex);
export function pine(THREE,{variant='spruce',height=6,seed=1,snow=0,lean=.04,bendAmp=1,detail=1}={}){
  if(!['spruce','pine','young'].includes(variant))variant='spruce';
  const R=rng(seed*7919+13),g=new THREE.Group(),H=height,d=clamp(detail,.15,1),df=Math.min(d,1);
  const isPine=variant==='pine',isYoung=variant==='young';
  const trunkTop=isPine?.66:isYoung?.90:.94;
  // v19 主干中心线:新随机量走 seed 哈希不消费 R 流,同 seed 其余生成序列与 v18 对齐可配对比较。
  R();R(); // 对齐旧 bend/bendZ 两次消费
  const hsh=n=>{const s=Math.sin(seed*127.1+n*311.7)*43758.5453;return s-Math.floor(s);};
  const leanA=hsh(1)*Math.PI*2,ldx=Math.cos(leanA),ldz=Math.sin(leanA);
  const topOff=H*lean*(.55+hsh(2)*.75)*bendAmp;              // 梢端倾斜偏移(hero lean.07→约.04-.09H)
  const sA=leanA+(hsh(3)-.5)*1.5,sdx=Math.cos(sA),sdz=Math.sin(sA);
  const sAmp=H*.052*bendAmp*(.55+.45*df)*(hsh(4)<.5?-1:1);  // S 弯幅:中段最大约.03H,成林档收
  const crownShift=H*.040*bendAmp;                           // 偏冠重心:冠心沿倾斜向偏移
  const tOff=y=>{const t=clamp(y/(H*trunkTop),0,1);
    const leanPart=topOff*Math.pow(t,1.35);
    const sPart=sAmp*Math.sin(Math.PI*2*Math.pow(t,1.12))*Math.pow(t,.65)*(1-.45*t);
    return[ldx*leanPart+sdx*sPart,ldz*leanPart+sdz*sPart];};
  const tX=y=>tOff(y)[0],tZ=y=>tOff(y)[1];
  const bend=tX(H*trunkTop),bendZ=tZ(H*trunkTop);
  // ---- 干:根部flare剖面 + 纵脊径向调制 + 脊亮沟暗顶点色(油松红褐鳞片/云杉灰褐) ----
  const barkCrest=C(THREE,isPine?0x7d5138:isYoung?0x7a5c40:0x6b5540),
        barkFurrow=C(THREE,isPine?0x402a1c:0x38291d),barkTmp=new THREE.Color();
  const trunkR=isPine?.040:isYoung?.023:.032;
  const trunkPts=[new THREE.Vector3(0,-H*.03,0)];
  for(const tt of[.14,.30,.46,.62,.80,1]){const yy=H*trunkTop*tt;
    trunkPts.push(new THREE.Vector3(tX(yy),yy,tZ(yy)));}
  const trunk=loft(THREE,trunkPts,
    profile([[0,H*trunkR*1.9],[.05,H*trunkR*1.45],[.16,H*trunkR],[.6,H*trunkR*.55],[1,H*.006]]),
    {seg:Math.round(lerp(10,20,df)),rad:Math.max(10,Math.round(9*df)*2),
     colorFn:t=>{barkTmp.copy(barkFurrow).lerp(barkCrest,.45+.3*t);return[barkTmp.r,barkTmp.g,barkTmp.b];}});
  {const p=trunk.attributes.position,col=trunk.attributes.color;
   const nRidge=d<.4?5:isPine?9:isYoung?6:7,amp=isPine?.17:isYoung?.07:.12;
   for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
     const dx=x-tX(y),dz=z-tZ(y),r=Math.hypot(dx,dz);if(r<1e-5)continue;
     const a=Math.atan2(dz,dx);
     const s=.5+.5*Math.sin(a*nRidge+y/H*1.6+Math.sin(y/H*9)*.35); // 纵脊+微扭
     const plate=1+.045*Math.sin(y/H*46+Math.sin(a*nRidge)*2.2);     // 横向鳞片断裂
     const f=(1-amp+2*amp*Math.pow(s,1.6))*plate;
     p.setX(i,tX(y)+dx*f);p.setZ(i,tZ(y)+dz*f);
     barkTmp.copy(barkFurrow).lerp(barkCrest,Math.pow(s,1.6)*(.75+.25*Math.sin(y/H*46+a*3)));
     col.setXYZ(i,barkTmp.r,barkTmp.g,barkTmp.b);}
   trunk.computeVertexNormals();}
  const wood=[{geo:trunk}],pads=[],tufts=[],cones=[];
  const branchC0=C(THREE,0x4a3626),branchC1=C(THREE,isPine?0x6b4a34:0x5d4630);
  const woodCol=(c0,c1)=>t=>{barkTmp.copy(c0).lerp(c1,t);return[barkTmp.r,barkTmp.g,barkTmp.b];};
  const bSeg=d>.4?4:3,bRad=4;
  // ---- 根 flare:放射根入地 ----
  const nRoot=d>.4?6:4;
  for(let i=0;i<nRoot;i++){const a=i/nRoot*Math.PI*2+R()*.7,dx=Math.cos(a),dz=Math.sin(a);
    const rl=H*(.085+R()*.05);
    wood.push({geo:loft(THREE,[new THREE.Vector3(dx*H*.012,H*.075,dz*H*.012),
      new THREE.Vector3(dx*rl*.55,H*.018,dz*rl*.55),
      new THREE.Vector3(dx*rl,-H*.035,dz*rl)],
      profile([[0,H*trunkR*.62],[.6,H*trunkR*.34],[1,H*.004]]),
      {seg:d>.6?4:3,rad:d>.6?5:4,cap:false,colorFn:woodCol(barkFurrow,barkFurrow)})});}
  // 枯枝桩(次级形,中高档)
  if(d>.4&&!isYoung)for(let i=0;i<3;i++){const y=H*(.22+R()*.3),a=R()*6.28;
    const dx=Math.cos(a),dz=Math.sin(a),len=H*(.07+R()*.06);
    wood.push({geo:loft(THREE,[new THREE.Vector3(tX(y),y,tZ(y)),
      new THREE.Vector3(tX(y)+dx*len*.6,y-len*.18,tZ(y)+dz*len*.6),
      new THREE.Vector3(tX(y)+dx*len,y-len*.42,tZ(y)+dz*len)],
      profile([[0,H*.009],[1,H*.0015]]),{seg:3,rad:4,cap:false,
      colorFn:woodCol(C(THREE,0x8a7a66),C(THREE,0xa89880))})});}
  // v18 枝弯曲分级:五点 S 曲线——基部上扬、中段下垂、梢端上翘,加侧向摆动破平面放射。
  // 弯幅由 droop(层级)+len 分级:下层长枝垂幅大、上层短枝近直上扬;sway 逐枝随机符号。
  const bendPts=(base,a,len,droop,upturn)=>{
    const dx=Math.cos(a),dz=Math.sin(a),px=-dz,pz=dx;
    const sway=(R()-.5)*2*len*(d>.4?.085:.05);
    const pts=[];
    for(const t of[0,.26,.52,.78,1]){
      const sag=-droop*Math.pow(t,1.7);
      const lift=.14*Math.sin(Math.min(t*1.6,1)*Math.PI*.5)*(1-t);
      const up=upturn*Math.pow(Math.max(0,t-.72)/.28,2);
      const lat=Math.sin(t*Math.PI)*sway;
      pts.push(new THREE.Vector3(
        base.x+dx*len*t+px*lat,
        base.y+len*(sag+lift+up),
        base.z+dz*len*t+pz*lat));}
    return pts;};
  // v18 冠内透光孔:核内剔除垫/簇、孔缘收缩提亮。云杉/幼松预设于冠壳,
  // 油松逐簇追加(见簇循环)。孔数/孔径随 detail 分级,低档少孔防成林镂空过头。
  const holes=[];
  if(!isPine){
    const nHole=d>.6?3:d>.35?2:1;
    for(let i=0;i<nHole;i++){
      const a=R()*6.28,ft=.25+R()*.55;
      const y=H*lerp(isYoung?.42:.30,trunkTop-.10,ft);
      const rr=H*(isYoung?.13:.17)*(1-ft*.45);
      holes.push({c:new THREE.Vector3(tX(y)+Math.cos(a)*rr,y,tZ(y)+Math.sin(a)*rr),
        r:H*(isYoung?.105+R()*.045:.068+R()*.030)});}} // v21 云杉孔径收小,大孔整层擦除上冠
  const holeTest=p=>{
    let rim=0;
    for(const h of holes){
      const dist=p.distanceTo(h.c);
      if(dist<h.r*.70)return{drop:true,rim:0};
      if(dist<h.r*1.30)rim=Math.max(rim,1-(dist-h.r*.70)/(h.r*.60));}
    return{drop:false,rim};};
  const padScale=lerp(1.32,1,df);
  const addPad=(p,s,shade,syBoost=1,wide=1)=>{
    const ht=holeTest(p);
    if(ht.drop&&R()<.82)return;
    const ss=s*padScale*(1-ht.rim*.30);
    pads.push({p,s:ss,a:R()*6.28,
      tilt:(R()-.5)*1.3,roll:(R()-.5)*1.3,sx:(.65+R()*.58)*wide,
      sy:(.58+R()*.55)*syBoost,sz:(.56+R()*.60)*wide,
      shade:clamp(shade+ht.rim*.20+(R()-.5)*.35,0,1),
      hue:(R()-.5)*.035,lum:(R()-.5)*.07,snowJ:R()});};
  const addTuft=(p,dir,s,shade)=>{
    const ht=holeTest(p);
    if(ht.drop&&R()<.80)return;
    tufts.push({p,dir:dir.clone().normalize(),
      s:s*(.82+R()*.45)*(1-ht.rim*.14),
      shade:clamp(shade+ht.rim*.16+(R()-.5)*.34,0,1),roll:R()*6.28,
      squash:.78+R()*.5,hue:(R()-.5)*.03});};
  const addCone=(p,s)=>cones.push({p,s,tilt:(R()-.5)*.55,a:R()*6.28,hue:R()});
  // 一级枝+二级小枝+沿枝叶垫/针簇(云杉/幼松;油松主肢亦复用尾段)
  function branch(base,a,len,r0,droop,padN,padS,shadeBase,tierFt=.5){
    const dx=Math.cos(a),dz=Math.sin(a);
    const upturn=isYoung?.16:droop>.12?.10:.12; // v22 梢上翘收小,垂枝下缘不被裙边卷抬平
    const pts=bendPts(base,a,len,droop,upturn);
    const curve=new THREE.CatmullRomCurve3(pts);
    const tip=pts[4];
    wood.push({geo:loft(THREE,pts,profile([[0,r0*1.45],[.14,r0],[1,r0*.24]]),
      {seg:d>.4?6:bSeg,rad:bRad,cap:false,colorFn:woodCol(branchC0,branchC1)})});
    // 二级小枝:侧出+梢上翘,梢端针簇;v18 小枝同走弯曲曲线并再分三级细枝
    const twigN=d>.75?3:d>.4?2:(R()<.4?1:0);
    for(let i=0;i<twigN;i++){const k=.55+i*.3+R()*.1,sgn=i%2?1:-1;
      const tb=curve.getPointAt(Math.min(k,.97)),ta=a+sgn*(.55+R()*.45),tl=len*(.34-k*.13);
      const tdx=Math.cos(ta),tdz=Math.sin(ta);
      const tpts=bendPts(tb,ta,tl,droop*.55,isPine?.20:.12);
      const tcurve=new THREE.CatmullRomCurve3(tpts);
      const tm=tpts[2],tt=tpts[4];
      wood.push({geo:loft(THREE,tpts,profile([[0,r0*.52],[1,r0*.14]]),
        {seg:4,rad:3,cap:false,colorFn:woodCol(branchC0,branchC1)})});
      // 三级细枝:自二级小枝中后段分出,细而上翘,梢端小针簇——枝序第三级
      if(d>.55){
        const nSub=d>.8?2:1;
        for(let si=0;si<nSub;si++){
          const sk=.55+si*.32+R()*.08;
          const sb=tcurve.getPointAt(Math.min(sk,.96));
          const sa=ta+(si%2?1:-1)*(.5+R()*.5),sl=tl*(.42-sk*.16);
          const spts=bendPts(sb,sa,sl,droop*.3,.22);
          wood.push({geo:loft(THREE,spts,profile([[0,r0*.26],[1,r0*.07]]),
            {seg:3,rad:3,cap:false,colorFn:woodCol(branchC0,branchC1)})});
          addTuft(spts[4],new THREE.Vector3(Math.cos(sa),isYoung?.85:.55,Math.sin(sa)),
            padS*.85,shadeBase+.32);}}
      addTuft(tt,new THREE.Vector3(tdx,isYoung?.75:.42,tdz),padS*1.25,shadeBase+.25); // v22 针向随枝位下垂
      if(d>.6&&R()<.55)addTuft(tm.clone().add(new THREE.Vector3(tdx*tl*.2,padS*.18,tdz*tl*.2)),
        new THREE.Vector3(tdx*1.1,isYoung?.28:.02,tdz*1.1),padS*.95,shadeBase+.12);
      if(R()<(d>.75?.7:.35))addPad(tm.clone().add(new THREE.Vector3(0,padS*.22,0)),padS*.62,shadeBase+.1);}
    for(let pi=0;pi<padN;pi++){const k=padN===1?.85:(isPine||isYoung?.28:.24)+pi/(padN-1)*(isPine||isYoung?.72:.76); // v22 内垫回收遮干,外梢到尖
      const s=padS*(1.08-k*.34)*(.78+R()*.52);
      const p=curve.getPointAt(k);
      // 内垫托起、外梢垫垂到枝下,纵向抖动破等高盘面(R1)
      // v22 云杉垫带收紧:竖向抖动减半、外梢垫垂到枝下成下缘,垫压扁展宽不桥接层距
      p.y+=isYoung?s*(.36-k*k*.62)+(R()-.5)*s*.42
                 :s*(.30-k*k*.70)+(R()-.5)*s*.20;
      p.x+=(R()-.5)*s*.85;p.z+=(R()-.5)*s*.85;
      // v23 垫厚梯度:下层垫压得更扁(间隙透)、上层垫加厚叠合(冠顶密实)
      addPad(p,s,shadeBase+k*(isYoung?.45:.52),isYoung?1:lerp(.42,.74,tierFt),isYoung?1:lerp(.95,1.28,tierFt)); // v23r3 垫宽梯度:下层收窄透空/上层展宽叠合
      if(k>.42&&(d>.35||pi===padN-1)){ // 针簇覆外半段垫面,朝外上
        // v22 针叶方向场:内段新梢上扬→外段老针下垂,dir.y 随 k 由 .95 转 -.30
        addTuft(p.clone().add(new THREE.Vector3(dx*s*.35,s*.34,dz*s*.35)),
          new THREE.Vector3(dx+(R()-.5)*.7,
            isYoung?.85+R()*.5:lerp(.95,-.30,k)+(R()-.5)*.3,
            dz+(R()-.5)*.7),s*1.18,shadeBase+k*.5);
        if(!isYoung&&k>.60&&(d>.35||pi===padN-1)) // v22 垂枝下缘:垫下垂针帘,层下缘成扇贝
          // v23 垂帘梯度:下层帘更长更垂(下缘齿深)、上层收短保冠顶整
          addTuft(p.clone().add(new THREE.Vector3(dx*s*.42,-s*lerp(.52,.34,tierFt),dz*s*.42)),
            new THREE.Vector3(dx*1.15+(R()-.5)*.4,lerp(-.95,-.62,tierFt),dz*1.15+(R()-.5)*.4),
            s*lerp(.98,.74,tierFt),shadeBase+k*.34);
        if(d>.6&&R()<.38){const ta=a+(R()<.5?-1:1)*(.7+R()*.5); // 切向侧簇破盘缘圆弧
          addTuft(p.clone().add(new THREE.Vector3(Math.cos(ta)*s*.55,s*.1,Math.sin(ta)*s*.55)),
            new THREE.Vector3(Math.cos(ta)*1.15,isYoung?.35+R()*.3:-.05+R()*.25,Math.sin(ta)*1.15),s*.92,shadeBase+k*.42);}}
      if(pi===padN-1){ // 枝梢垂喷:朝外微垂的扇形针簇,枝层剪影不再是盘边
        addTuft(tip.clone().add(new THREE.Vector3(dx*padS*.22,-padS*.10,dz*padS*.22)),
          new THREE.Vector3(dx*1.25,isYoung?.22+R()*.25:-.20+R()*.2,dz*1.25),padS*1.3,shadeBase+.55);
        // v23 枝梢下挂链:木质细梢自枝尖外探下弯+两簇垂帘,下层长上层短;
        // 无木质细梢的垂簇读作悬浮,下挂总量须小于本层间隙免并入下层
        if(!isYoung&&d>.3){
          // 长短不齐:约四分之一枝只短挂,全枝等长下挂读作均匀流苏
          const hang=lerp(1,.30,tierFt)*(.68+R()*.55)*(R()<.25?.38:1);
          const hp1=tip.clone().add(new THREE.Vector3(dx*padS*.44,-padS*.62*hang,dz*padS*.44));
          const hp2=tip.clone().add(new THREE.Vector3(dx*padS*.82,-padS*1.34*hang,dz*padS*.82));
          if(d>.4)wood.push({geo:loft(THREE,[tip,hp1,hp2],
            profile([[0,r0*.20],[1,r0*.05]]),
            {seg:3,rad:3,cap:false,colorFn:woodCol(branchC0,branchC1)})});
          addTuft(hp1,new THREE.Vector3(dx*1.05,-.72,dz*1.05),padS*.92,shadeBase+.30); // v23r3 下挂簇收细,齿在但不填间隙
          addTuft(hp2,new THREE.Vector3(dx*.80,-1.05,dz*.80),padS*.72,shadeBase+.16);}}}
    return tip;}
  if(!isPine){
    // ---- 云杉层塔 / 幼松稀疏:层距/枝长抖动+迎风不对称,下层垂、上层扬 ----
    const tiers=isYoung?6:(d>.65?9:d>.4?8:7),nb=isYoung?5:(d>.65?7:5); // v22 层数11→9拉大层距,间隙几何成立
    const y0=isYoung?.34:.15,maxR=H*(isYoung?.21:.29),windA=R()*6.28; // v21 冠幅补偿分层密度税
    const padN=d>.65?5:3;
    const tierGap=H*(trunkTop-.05-y0)/(tiers-1);
    for(let ti=0;ti<tiers;ti++){const ft=ti/(tiers-1);
      // v21 轮生层距非均匀:长层与短层成对,层间留影缝;母线凹形(裙外张/中上收)
      const whorl=isYoung?1:(ti%2?0.95:1.04);
      // v23 间隙梯度:层距指数 .82→.76,下层距拉大、上层距收紧(首末层距比约2.1)
      const y=H*lerp(y0,trunkTop-.05,isYoung?ft:Math.pow(ft,.76))+(R()-.5)*H*.012+(isYoung?0:(ti%2?-1:1)*tierGap*.08);
      const tierR=maxR*(isYoung?.42+.58*(1-ft)
        :(.20+.80*Math.pow(1-ft,.95))*(ti===0?1.08:ti===1?1.03:1))*whorl*(.92+R()*.16); // v22 母线顶宽抬升
      const droop=isYoung?lerp(.10,-.10,ft):lerp(.25,-.07,ft) // v22 垂幅上限:梢落差<半层距,免垂入下层合并+(ti%2?.03:-.02); // v22 下层垂枝加大
      for(let bi=0;bi<nb;bi++){if(ti<tiers-2&&R()<lerp(.13,.03,ft))continue; // v23 缺枝梯度:下层多缺透空、上层保满
        const a=bi/nb*Math.PI*2+ti*2.4+R()*.7;
        const len=tierR*(.74+R()*.40)*(1+.12*Math.cos(a-windA))
          *(isYoung?1:1+.10*Math.cos(3*a+ti*1.7)+.05*Math.cos(5*a-ti)) // v21 方位叶瓣破圆柱剪影
          *(1+.17*bendAmp*Math.cos(a-leanA)); // v19 偏冠:迎倾侧枝加长/背倾侧收短,冠重心偏移
        branch(new THREE.Vector3(tX(y)+(R()-.5)*H*.008,y+(R()-.5)*tierGap*(isYoung?.22:.10), // v22 层带收紧留间隙
            tZ(y)+(R()-.5)*H*.008),a,len,H*(isYoung?.0075:.0105)*(1-ft*.45),
          droop*(0.7+R()*.65),isYoung?Math.max(3,padN-1):padN+(d>.5?(ft>.5?2:ft>.3?1:0):0), // v21 上层垫加密防露干(高档)
          tierR*(isYoung?.30:lerp(.27,.40,ft)),isYoung?ft*.35:.14+ft*.26,ft);} // v23r3 垫尺度梯度:上层垫相对层半径加大叠密
      // v21 层下影线:外缘下方暗垫一圈,层与层之间有暗带分隔(分层靠影不靠缝)
      if(!isYoung&&ti>0&&ti<tiers-1){const shN=d>.4?nb:nb-1;
        for(let si=0;si<shN;si++){const a=si/nb*Math.PI*2+ti*2.4+.5+R()*.5;
          // v23 影带梯度:下层影带贴层下沿且薄(间隙整段透)、上层影带下沉加厚填向下一层(叠密)
          const rr=tierR*(.68+R()*.28),ss=tierR*(.15+R()*.06)*lerp(.82,1.12,ft);
          addPad(new THREE.Vector3(tX(y)+Math.cos(a)*rr,y-tierGap*lerp(.20,.40,ft),tZ(y)+Math.sin(a)*rr),
            ss,.02+ft*.10,lerp(.30,.48,ft),1.25);
          // v22 层顶亮缘:外缘顶针簇朝外上,亮缘/影带/间隙三带成层
          if(d>.35)addTuft(new THREE.Vector3(tX(y)+Math.cos(a)*tierR*(.86+R()*.14),
              y+tierGap*.10,tZ(y)+Math.sin(a)*tierR*(.86+R()*.14)),
            new THREE.Vector3(Math.cos(a)*1.05,.55,Math.sin(a)*1.05),
            tierR*.20,.58+ft*.28);}}
      // 层间填充垫:v21 云杉只填内芯(rr<.6层半径)不填外层缝,免层塔糊成柱(R1 修正)
      // v23 填充梯度:下层填充少且只留内芯(外环间隙透)、上层填充多且外扩(冠顶叠密遮干)
      if(ti<tiers-1){const fillN=isYoung?2:Math.max(2,Math.round(nb*lerp(.30,1.35,ft))); // v23r3 上层填充再加,环间不露缝
        for(let fi=0;fi<fillN;fi++){const a=R()*6.28,rr=tierR*(isYoung?.42+R()*.5:.30+R()*(.14+ft*.26));
          const fy=y+tierGap*(.20+R()*.26),fs=tierR*(.15+R()*.08)*(isYoung?1:lerp(.85,1.25,ft));
          const fp=new THREE.Vector3(tX(fy)+Math.cos(a)*rr,fy-fs*.3,tZ(fy)+Math.sin(a)*rr);
          addPad(fp,fs,isYoung?ft*.32:.12+ft*.24,isYoung?1:.7,isYoung?1:1.1);
          if(R()<(isYoung?.55:.30))addTuft(fp.clone().add(new THREE.Vector3(Math.cos(a)*fs*.3,fs*.3,Math.sin(a)*fs*.3)),
            new THREE.Vector3(Math.cos(a)*.8,.55+R()*.4,Math.sin(a)*.8),fs*1.15,
            isYoung?ft*.4:.22+ft*.30);}}}
    // 主梢:螺旋小垫+竖针簇,不用单球收顶
    // v22 主梢遮干:螺旋垫加密加宽逐级收,垂簇罩住冠顶裸干段
    for(let i=0;i<7;i++){const y=H*(trunkTop-.072+i*.0135),a=i*2.4+R();
      addPad(new THREE.Vector3(tX(y)+Math.cos(a)*H*.014,y,tZ(y)+Math.sin(a)*H*.014),
        maxR*(.175-i*.018),.68+i*.04,isYoung?1:.8,isYoung?1:1.15); // v22r4 评审判冠顶遮盖弱,垫略放大
      if(i>0)addTuft(new THREE.Vector3(tX(y)+Math.cos(a)*H*.030,y-H*.006,
          tZ(y)+Math.sin(a)*H*.030),
        new THREE.Vector3(Math.cos(a)*1.1,-.45,Math.sin(a)*1.1),H*.042,.62);}
    addTuft(new THREE.Vector3(bend,H*trunkTop+H*.002,bendZ),
      new THREE.Vector3(bend*.4,1,bendZ*.4),H*.068,.92);
    addTuft(new THREE.Vector3(bend+H*.008,H*trunkTop-H*.012,bendZ-H*.006),
      new THREE.Vector3(.35,.8,-.3),H*.048,.85);
    // 松果:小、内收、贴叶下半藏,不挂到轮廓外当挂饰(R1)
    const nCone=Math.round((isYoung?3:9)*df*(d>.45?1:0));
    for(let i=0;i<nCone;i++){const ft=R()*.55,y=H*lerp(y0+.06,trunkTop-.25,ft);
      const tierR=maxR*(isYoung?.42+.58*(1-ft):.20+.80*Math.pow(1-ft,.95)); // v22 与层母线同源
      const a=R()*6.28,rr=tierR*(.52+R()*.34);
      addCone(new THREE.Vector3(tX(y)+Math.cos(a)*rr,y-H*.010,tZ(y)+Math.sin(a)*rr),
        H*(isYoung?.018:.022)*(0.8+R()*.4));}
  }else{
    // ---- 油松:主肢放射至子簇,簇间留空、高低错落,一低垂外簇破伞形 ----
    const nCl=d>.75?7:d>.4?6:5,clusters=[];
    // R2:顶簇抬高收窄、侧簇整体下沉——原侧簇最高.855H 与顶簇.87H 齐平致冠顶平盘,
    // 现侧簇上限.76H,与顶簇.878H 拉开≥.118H 高差,冠顶只剩顶簇隆起。
    clusters.push({c:new THREE.Vector3(bend+ldx*crownShift+(R()-.5)*H*.05,H*.878,
        bendZ+ldz*crownShift+(R()-.5)*H*.05),
      cr:H*.150,top:true});
    for(let i=0;i<nCl-1;i++){const a=i/(nCl-1)*Math.PI*2+R()*.8;
      const outlier=i===nCl-2;
      const rad=H*(outlier?.345:.18+R()*.14)*(1+.15*bendAmp*Math.cos(a-leanA));
      const y=H*(outlier?.57:.63+R()*.11+(i%2?.02:-.02));
      clusters.push({c:new THREE.Vector3(bend*.8+ldx*crownShift*.8+Math.cos(a)*rad,y,
          bendZ*.8+ldz*crownShift*.8+Math.sin(a)*rad),
        cr:H*(.135+R()*.05),a});}
    const padPer=Math.round(lerp(15,30,df)),tuftPer=Math.round(lerp(9,26,df)); // R1 加密盖枝
    for(const cl of clusters){const c=cl.c,cr=cl.cr,cy=cr*(cl.top?.68:.52);
      // v18 逐簇透光孔:偏簇外上侧,孔径约簇半径一半,顶簇不设孔保穹顶完整
      if(!cl.top&&d>.35){
        const ha=R()*6.28;
        holes.push({c:new THREE.Vector3(c.x+Math.cos(ha)*cr*.42,
          c.y+cy*.18,c.z+Math.sin(ha)*cr*.36),r:cr*(.58+R()*.20)});}
      const baseY=clamp(c.y-H*.24,H*.46,H*.63);
      const base=new THREE.Vector3(tX(baseY),baseY,tZ(baseY));
      const dirH=c.clone().sub(base);dirH.y=0;const hl=Math.max(dirH.length(),H*.05);dirH.normalize();
      const tip=c.clone();tip.y-=cy*.55;
      // v18 主肢五点 S 曲线:先沉后扬+侧摆,弯幅随肢长分级
      const limbA=Math.atan2(dirH.z,dirH.x);
      const limbLen=Math.hypot(hl,tip.y-base.y);
      const sway=(R()-.5)*2*limbLen*.07;
      const limbPts=[];
      for(const t of[0,.26,.52,.78,1]){
        const lat=Math.sin(t*Math.PI)*sway;
        limbPts.push(new THREE.Vector3(
          lerp(base.x,tip.x,t)-dirH.z*lat,
          lerp(base.y,tip.y,Math.pow(t,1.25))-Math.sin(t*Math.PI)*H*.020,
          lerp(base.z,tip.z,t)+dirH.x*lat));}
      wood.push({geo:loft(THREE,limbPts,profile([[0,H*.021],[.7,H*.013],[1,H*.006]]),
        {seg:d>.6?7:5,rad:bRad,cap:false,colorFn:woodCol(branchC0,branchC1)})});
      // 簇内分叉小枝:v18 弯曲分叉+子叉(枝序第三级)
      const forks=d>.75?5:d>.4?4:2;
      for(let i=0;i<forks;i++){const a=R()*6.28,rr=cr*(.45+R()*.5);
        const ft2=new THREE.Vector3(c.x+Math.cos(a)*rr,c.y+(R()-.5)*cy*1.1,c.z+Math.sin(a)*rr);
        const fm=tip.clone().lerp(ft2,.5);fm.y-=cr*.10;
        fm.x+=(R()-.5)*cr*.22;fm.z+=(R()-.5)*cr*.22;
        const fq=new THREE.CatmullRomCurve3([tip,fm,ft2]);
        wood.push({geo:loft(THREE,[tip,fm,ft2],profile([[0,H*.0075],[1,H*.0022]]),
          {seg:4,rad:3,cap:false,colorFn:woodCol(branchC0,branchC1)})});
        if(d>.55){
          const nSub=d>.8?2:1;
          for(let si=0;si<nSub;si++){
            const sb=fq.getPointAt(.55+si*.3);
            const sa=a+(si%2?1:-1)*(.55+R()*.5),sl=cr*(.34+R()*.2);
            const spts=bendPts(sb,sa,sl,.06,.20);
            wood.push({geo:loft(THREE,spts,profile([[0,H*.0038],[1,H*.0012]]),
              {seg:3,rad:3,cap:false,colorFn:woodCol(branchC0,branchC1)})});
            addTuft(spts[4],new THREE.Vector3(Math.cos(sa),.8,Math.sin(sa)),
              cr*.34,.55+R()*.3);}}}
      // 簇体:垫填椭球体积(下暗上亮,重心下移盖簇内分叉),针簇覆上/外+下裙
      for(let i=0;i<padPer;i++){const a=R()*6.28,rr=Math.pow(R(),.62);
        // 顶簇:中心垫额外隆起(1-rr² 穹顶项)+随机幅压缩防超高,垫 sy 加厚免扁盘(R2)
        const p=new THREE.Vector3(c.x+Math.cos(a)*rr*cr,
          c.y+(R()-.50)*2*cy*Math.sqrt(Math.max(0,1-rr*rr*.7))*(cl.top?.75:1)
            +(cl.top?(1-rr*rr)*cy*.35:0),
          c.z+Math.sin(a)*rr*cr*.86);
        addPad(p,cr*(.34+R()*.22),.22+(p.y-c.y)/(2*cy)*.6,cl.top?1.35:1);}
      for(let i=0;i<tuftPer;i++){const a=R()*6.28,rr=.35+Math.pow(R(),.6)*.75;
        if(R()<.3){ // 下裙针簇:朝外微垂,遮簇底露出的分叉枝(R1)
          addTuft(new THREE.Vector3(c.x+Math.cos(a)*rr*cr,
              c.y-cy*(.15+R()*.55),c.z+Math.sin(a)*rr*cr*.86),
            new THREE.Vector3(Math.cos(a)*.95,.18+R()*.3,Math.sin(a)*.95),
            cr*(.40+R()*.22),.38+R()*.3);continue;}
        const p=new THREE.Vector3(c.x+Math.cos(a)*rr*cr,
          c.y+cy*Math.sqrt(Math.max(0,1-rr*rr*.62))*(0.55+R()*.5)
            +(cl.top?Math.max(0,1-rr)*cy*.45:0), // 顶簇针簇中心再抬,穹顶收尖(R2)
          c.z+Math.sin(a)*rr*cr*.86);
        addTuft(p,new THREE.Vector3(Math.cos(a)*.75,1.05+R()*.55,Math.sin(a)*.75),
          cr*(.42+R()*.24),.55+R()*.4);}
      const nCone=Math.round(2*df*(d>.45?1:0)); // 小果藏簇体下半,不垂到簇外(R1)
      for(let i=0;i<nCone;i++){const a=R()*6.28,rr=cr*(.32+R()*.42);
        addCone(new THREE.Vector3(c.x+Math.cos(a)*rr,c.y-cy*.5,c.z+Math.sin(a)*rr*.86),
          H*.026*(0.8+R()*.4));}}
  }
  const woodMesh=mesh(THREE,merge(THREE,wood),
    stdMat(THREE,0xffffff,.95,{vertexColors:true}));woodMesh.name='wood';g.add(woodMesh);
  // ---- 叶垫芯层:噪声团块,小而密、暗色,三轴随机压扁 ----
  // v13 低模树冠根因:detail0 仅20面,hero 尺度单面~10px 读作低模盘。
  // 叶垫细分随 detail 分档(hero detail2/中景 detail1/成林 detail0),
  // 位移幅随细分降档、高频升档:面变小且更糙,读作针叶颗粒非光滑球。
  const padDetail=d>.82?2:d>.34?1:0;
  const padGeo=displace(THREE,new THREE.IcosahedronGeometry(1,padDetail),
    padDetail===2?.19:padDetail===1?.26:.34,padDetail===2?2.7:padDetail===1?2.1:1.7,seed);
  const cA=C(THREE,isPine?0x1b3a20:isYoung?0x24482a:0x1a4034), // v14 深色针叶回收: 垫芯深绿层叠, 细分保留不靠提亮读形
        cB=C(THREE,isPine?0x5a8442:isYoung?0x568544:0x4d8260),cc=new THREE.Color();
  const padInst=new THREE.InstancedMesh(padGeo,
    stdMat(THREE,0xffffff,.94,{flatShading:true}),pads.length);
  pads.forEach((pd,i)=>{padInst.setMatrixAt(i,M4(THREE,pd.p.x,pd.p.y,pd.p.z,
      pd.tilt,pd.a,pd.roll,pd.s*pd.sx*.90,pd.s*pd.sy*.95,pd.s*pd.sz*.90)); // 芯层收小,表面让给针簇
    padInst.setColorAt(i,cc.copy(cA).lerp(cB,Math.pow(pd.shade,1.35)*.88).offsetHSL(pd.hue,0,pd.lum*.7));}); // v14 shade 幂曲线: 大部垫面停深绿, 仅上/外梢进亮档
  padInst.castShadow=true;padInst.receiveShadow=true;padInst.name='pads';g.add(padInst);
  // ---- 针叶簇:多根三棱细刺放射喷,顶点色基暗梢亮 × 实例色双色 ----
  if(tufts.length){
    const nSpike=d>.75?7:d>.4?6:3,spikes=[]; // v13 针簇加密覆面(round4 hero 回7防橄榄团)
    const tipC=[1.16,1.14,.70],baseC=[.30,.38,.30]; // v14 针梢亮度收窄: 亮只在梢尖一线, 不整簇橄榄
    for(let i=0;i<nSpike;i++){const geo=new THREE.ConeGeometry(.042,1,d>.4?5:3,1,true); // v13 针刺截面加密破三棱
      geo.translate(0,.5,0);
      const p=geo.attributes.position,cols=[];
      for(let vi=0;vi<p.count;vi++){const t=clamp(p.getY(vi),0,1);
        cols.push(lerp(baseC[0],tipC[0],t),lerp(baseC[1],tipC[1],t),lerp(baseC[2],tipC[2],t));}
      geo.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
      // 双环:内环上扬(新梢)、外环大倾垂梢(老针下垂),簇形不再是等长刺球
      const inner=i<Math.ceil(nSpike*.4);
      const tilt=i===0?.08:inner?.30+R()*.3:.80+R()*.40,az=i*2.399+R()*.7; // v22 外环针更垂
      const dir=new THREE.Vector3(Math.sin(tilt)*Math.cos(az),Math.cos(tilt),Math.sin(tilt)*Math.sin(az));
      spikes.push({geo,matrix:new THREE.Matrix4().compose(new THREE.Vector3(),
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir),
        new THREE.Vector3(1,(inner?.85:.68)+R()*.34,1))});} // v22 外环垂针(加长过头成海胆,回收)
    const tuftGeo=merge(THREE,spikes);
    const tuftInst=new THREE.InstancedMesh(tuftGeo,
      stdMat(THREE,0xffffff,.9,{flatShading:true,vertexColors:true,side:THREE.DoubleSide}),
      tufts.length);
    const up=new THREE.Vector3(0,1,0),q=new THREE.Quaternion(),qr=new THREE.Quaternion();
    tufts.forEach((tf,i)=>{q.setFromUnitVectors(up,tf.dir);
      qr.setFromAxisAngle(up,tf.roll);q.multiply(qr);
      tuftInst.setMatrixAt(i,new THREE.Matrix4().compose(tf.p,q,
        new THREE.Vector3(tf.s*tf.squash,tf.s,tf.s/tf.squash))); // 逐簇三轴差
      tuftInst.setColorAt(i,cc.copy(cA).lerp(cB,clamp(tf.shade*.82,0,1)).offsetHSL(tf.hue,0,0));}); // v14 去 +.18 全簇抬亮
    tuftInst.receiveShadow=true;tuftInst.name='tufts';g.add(tuftInst);} // 不投射:垫层已给影形,省影图一遍
  // ---- 松果:深褐鳞片环纹,小而藏叶下(R1 去橙色三角挂饰感) ----
  if(cones.length){
    const coneGeo=new THREE.ConeGeometry(.30,1,7,3);
    {const p=coneGeo.attributes.position,cols=[];
     const dark=C(THREE,0x2b1c10),light=C(THREE,0x543a20);
     for(let i=0;i<p.count;i++){const y=p.getY(i),t=y+.5,a=Math.atan2(p.getZ(i),p.getX(i));
       const bulge=1+.13*Math.sin(t*21+Math.sin(a*3.5)*1.4); // 鳞片环
       p.setX(i,p.getX(i)*bulge);p.setZ(i,p.getZ(i)*bulge);
       cc.copy(dark).lerp(light,.5+.5*Math.sin(t*21+1.2));cc.multiplyScalar(.6+.3*t);
       cols.push(cc.r,cc.g,cc.b);}
     coneGeo.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
     coneGeo.computeVertexNormals();}
    const coneInst=new THREE.InstancedMesh(coneGeo,
      stdMat(THREE,0xffffff,.92,{flatShading:true,vertexColors:true}),cones.length);
    cones.forEach((cn,i)=>{coneInst.setMatrixAt(i,M4(THREE,cn.p.x,cn.p.y-cn.s*.25,cn.p.z,
        Math.PI+cn.tilt,cn.a,cn.tilt*.6,cn.s,cn.s,cn.s));
      coneInst.setColorAt(i,cc.setScalar(.68+cn.hue*.24));});
    coneInst.receiveShadow=true;coneInst.name='cones';g.add(coneInst);}
  if(snow>0){ // 雪盖斑块化:仅部分上/外层垫积雪,逐垫偏移/尺度/厚度差,非整层白盘
    const snowPads=pads.filter(pd=>pd.shade>.52&&pd.snowJ<snow*1.05);
    const snowInst=new THREE.InstancedMesh(padGeo,
      stdMat(THREE,0xeef3f8,.78,{flatShading:true}),snowPads.length);
    snowPads.forEach((pd,i)=>{const s=pd.s*(.55+.6*snow)*(.7+pd.snowJ*.55);
      snowInst.setMatrixAt(i,M4(THREE,
        pd.p.x+(pd.snowJ-.5)*pd.s*.7,pd.p.y+pd.s*pd.sy*.62,pd.p.z+(pd.hue*8)*pd.s*.4,
        pd.tilt*.45,pd.a,pd.roll*.4,s,s*(.12+pd.snowJ*.1),s*(.6+pd.snowJ*.35)));});
    snowInst.castShadow=false;snowInst.receiveShadow=true;snowInst.name='snow';g.add(snowInst);}
  return g;}
// v19 逆光透叶:世界空间透射项。视线对准太阳(align=dot(V,-L))时叶体透光,
// 薄度代理=边缘 rim(冠缘/孔缘/梢尖最薄最透),透射色由叶色提纯黄绿而非白光。
// 链式注入:保留已有 onBeforeCompile;场景层后续注入须同样链式,覆盖=透叶消失。
// sunDir 为世界空间指向太阳方向(与场景单一事实源同源),strength 起始 .30-.45。
export function applyBacklight(THREE,mat,{sunDir=[-.37,.17,-.89],strength=.38,
    color=[.34,.46,.12],key='pineBacklight'}={}){
  const prev=mat.onBeforeCompile;
  mat.onBeforeCompile=sh=>{
    if(prev)prev(sh);
    sh.uniforms.uBlSun={value:new THREE.Vector3(...sunDir).normalize()};
    sh.uniforms.uBlStrength={value:strength};
    sh.uniforms.uBlColor={value:new THREE.Vector3(...color)};
    sh.vertexShader=('varying vec3 vBlW;varying vec3 vBlN;\n'+sh.vertexShader)
      .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
        vec3 bln=objectNormal;
        #ifdef USE_INSTANCING
        bln=mat3(instanceMatrix)*bln;
        #endif
        vBlN=normalize(mat3(modelMatrix)*bln);`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vec4 blwp=vec4(transformed,1.0);
        #ifdef USE_INSTANCING
        blwp=instanceMatrix*blwp;
        #endif
        vBlW=(modelMatrix*blwp).xyz;`);
    sh.fragmentShader=('varying vec3 vBlW;varying vec3 vBlN;\n'+
      'uniform vec3 uBlSun;uniform float uBlStrength;uniform vec3 uBlColor;\n'+sh.fragmentShader)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        {vec3 blV=normalize(cameraPosition-vBlW);
         float blAlign=clamp(dot(blV,-uBlSun),0.,1.);
         float blRim=pow(1.-abs(dot(normalize(vBlN),blV)),2.);
         float blThin=.10+.90*blRim;
         vec3 blCol=mix(uBlColor,diffuseColor.rgb*3.2,.45);
         totalEmissiveRadiance+=uBlStrength*pow(blAlign,5.)*blThin*blCol;}`);};
  const prevKey=mat.customProgramCacheKey?mat.customProgramCacheKey.bind(mat):null;
  mat.customProgramCacheKey=()=>(prevKey?prevKey():'')+key;
  return mat;}
// v25 轮廓亮边:实例级轮廓权重(aRimW,场景层按外缘×太阳侧×高度烘焙)×
// 片元级菲涅尔高次幂。单用簇色 rim 被叶簇纹理打碎不成线(v24 实证);
// 单用菲涅尔则每簇自身轮廓都亮、冠内盐椒。权重限定冠体外缘太阳侧簇,
// 菲涅尔把亮度收进 2-4px 轮廓带,两级相乘才成线。sunDir 世界空间同源,
// 太阳侧门控 dot(N,sun) 防背阳缘同亮。几何须带 aRimW 实例属性(共享
// 几何克隆后逐树烘焙,勿写回原型)。链式注入同 applyBacklight。
export function applyContourRim(THREE,mat,{sunDir=[-.37,.17,-.89],strength=.6,
    power=3.2,color=[1.0,.44,.15],key='pineContourRim'}={}){
  const prev=mat.onBeforeCompile;
  mat.onBeforeCompile=sh=>{
    if(prev)prev(sh);
    sh.uniforms.uCrSun={value:new THREE.Vector3(...sunDir).normalize()};
    sh.uniforms.uCrStrength={value:strength};
    sh.uniforms.uCrPower={value:power};
    sh.uniforms.uCrColor={value:new THREE.Vector3(...color)};
    sh.vertexShader=('attribute float aRimW;varying float vCrW;varying vec3 vCrWp;varying vec3 vCrN;\n'+sh.vertexShader)
      .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
        vec3 crn=objectNormal;
        #ifdef USE_INSTANCING
        crn=mat3(instanceMatrix)*crn;
        #endif
        vCrN=normalize(mat3(modelMatrix)*crn);vCrW=aRimW;`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vec4 crwp=vec4(transformed,1.0);
        #ifdef USE_INSTANCING
        crwp=instanceMatrix*crwp;
        #endif
        vCrWp=(modelMatrix*crwp).xyz;`);
    sh.fragmentShader=('varying float vCrW;varying vec3 vCrWp;varying vec3 vCrN;\n'+
      'uniform vec3 uCrSun;uniform float uCrStrength;uniform float uCrPower;uniform vec3 uCrColor;\n'+sh.fragmentShader)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        {vec3 crV=normalize(cameraPosition-vCrWp);
         vec3 crN=normalize(vCrN);
         float crF=pow(1.-abs(dot(crN,crV)),uCrPower);
         // 逆光门控勿用 dot(N,sun):可见轮廓面法线朝相机(+z),与太阳
         // 方位点积恒负,门控全关(v25 r1 实证 MAD .0015)。逆光 rim
         // 本就双侧轮廓皆有、太阳侧更强:基线 .30+太阳侧/冠顶加权。
         float crSide=clamp(crN.x*sign(uCrSun.x)*1.2,0.,1.);
         float crSun=.16+.84*max(crSide,clamp(crN.y,0.,1.)*.75);
         totalEmissiveRadiance+=uCrStrength*vCrW*crF*crSun*uCrColor;}`);};
  const prevKey=mat.customProgramCacheKey?mat.customProgramCacheKey.bind(mat):null;
  mat.customProgramCacheKey=()=>(prevKey?prevKey():'')+key;
  return mat;}
// v26 亮边壳层连续性:针簇级菲涅尔(v25)本质是离散簇的散点,簇间
// 无几何则线必断。壳层=按冠体实际垫/簇实例位置算的柱面包络
// (高度带×方位扇区取最大径向伸展,空扇区半径塌缩保簇间负空间),
// 外扩 gap 后只以菲涅尔窄带发光:壳面朝相机处菲涅尔≈0 全透明,
// 仅剪影轮廓一圈连续亮线。包络半径带扇区抖动破光滑椭圆光晕感;
// 平滑只做 1 次邻域混合(过平滑=卡通描边,过 jagged=回散点)。
// 深度:depthWrite 关、depthTest 开、renderOrder 后于不透明——
// 近树遮远树壳层;自冠垫在壳内侧不挡壳面(壳外扩)。
// 返回 Mesh(加到 pine Group 内随树变换)或 null(无垫实例)。
// opts:{sunDir,strength,power,color,gap,sectors,bands,fade}
export function makeContourShell(THREE,group,{sunDir=[-.37,.17,-.89],
    strength=.45,power=4.2,color=[1.0,.30,.06],gap=.03,sectors=28,
    bands=16,fade=1}={}){
  const pts=[];
  const M=new THREE.Matrix4(),P=new THREE.Vector3(),
        Q=new THREE.Quaternion(),S=new THREE.Vector3();
  group.traverse(o=>{
    if(!o.isInstancedMesh||(o.name!=='pads'&&o.name!=='tufts'))return;
    const extK=o.name==='pads'?.62:.60; // 包络收进针尖内:贴外缘=浮空泡泡弧(v26 r2)
    for(let i=0;i<o.count;i++){o.getMatrixAt(i,M);M.decompose(P,Q,S);
      pts.push({x:P.x,y:P.y,z:P.z,
        ext:extK*Math.max(Math.abs(S.x),Math.abs(S.z)),
        extY:.8*Math.abs(S.y)});}});
  if(pts.length<8)return null;
  let yMin=1e9,yMax=-1e9;
  for(const p of pts){yMin=Math.min(yMin,p.y-p.extY);yMax=Math.max(yMax,p.y+p.extY);}
  // 冠心轴:垫质心 xz(油松偏冠/云杉近干),包络绕此轴
  let cx=0,cz=0;for(const p of pts){cx+=p.x;cz+=p.z;}cx/=pts.length;cz/=pts.length;
  const cell=[];for(let b=0;b<bands;b++){cell.push([]);
    for(let s2=0;s2<sectors;s2++)cell[b].push([]);}
  for(const p of pts){
    const dx=p.x-cx,dz=p.z-cz,r=Math.hypot(dx,dz)+p.ext;
    let a=Math.atan2(dz,dx);if(a<0)a+=Math.PI*2;
    const si=Math.floor(a/(Math.PI*2)*sectors)%sectors;
    const b0=Math.max(0,Math.min(bands-1,
      Math.floor((p.y-p.extY-yMin)/(yMax-yMin)*bands)));
    const b1=Math.max(0,Math.min(bands-1,
      Math.floor((p.y+p.extY-yMin)/(yMax-yMin)*bands)));
    for(let b=b0;b<=b1;b++)for(const ds of[-1,0,1]){
      const s2=(si+ds+sectors)%sectors;
      cell[b][s2].push(r*(ds===0?1:.94));}} // 邻扇区衰减补采样稀疏
  // 包络取 85 分位非最大值:单个外探垫取 max 成尖柱,壳面折痕
  // 菲涅尔沿折痕成闪电纹(v26 r1 实证);分位包络贴冠体主体剪影
  const R=cell.map(row=>row.map(list=>{
    if(!list.length)return 0;
    list.sort((a,b)=>a-b);
    return list[Math.min(list.length-1,Math.floor(list.length*.85))];}));
  // 空格填充:同带邻扇区/上下带取小值补(采样洞),真空缺(整带扇区
  // 无垫)半径塌向轴心保留负空间;再 1 次邻域平滑+确定性抖动
  const R2=R.map(row=>Float32Array.from(row));
  for(let b=0;b<bands;b++)for(let s=0;s<sectors;s++){
    if(R[b][s]>0)continue;
    const nb=[R[b][(s+1)%sectors],R[b][(s-1+sectors)%sectors],
      b>0?R[b-1][s]:0,b<bands-1?R[b+1][s]:0].filter(v=>v>0);
    R2[b][s]=nb.length?nb.reduce((a,v)=>a+v,0)/nb.length*.92:.12;}
  // 半径场两遍邻域平滑(带向权重高):壳面折痕=内腔菲涅尔亮纹,
  // 平滑不足亮边成闪电纹;平滑过头成光滑椭圆光晕——两遍为平衡点
  for(let pass=0;pass<2;pass++){
    const src=R2.map(row=>Float32Array.from(row));
    for(let b=0;b<bands;b++)for(let s=0;s<sectors;s++){
      const up=b>0?src[b-1][s]:src[b][s],dn=b<bands-1?src[b+1][s]:src[b][s];
      R2[b][s]=(src[b][s]*4+src[b][(s+1)%sectors]+src[b][(s-1+sectors)%sectors]
        +up*1.6+dn*1.6)/9.2;}}
  const pos=[],idx=[];
  const ringY=[yMin-.06];
  for(let b=0;b<bands;b++)ringY.push(yMin+(b+.5)/bands*(yMax-yMin));
  ringY.push(yMax+.03);
  const ringScale=[.80,...Array(bands).fill(1),.30]; // 上下收口环防壳边横切冠顶
  for(let b=0;b<bands+2;b++){
    const y=ringY[b],bb=Math.max(0,Math.min(bands-1,b-1));
    for(let s=0;s<sectors;s++){
      const sm=(R2[bb][s]*2+R2[bb][(s+1)%sectors]+R2[bb][(s-1+sectors)%sectors])/4;
      const jit=1+.012*Math.sin(s*127.1+bb*311.7);
      const r=Math.max(.08,sm*jit*ringScale[b])+gap;
      const a=s/sectors*Math.PI*2;
      pos.push(cx+Math.cos(a)*r,y,cz+Math.sin(a)*r);}}
  for(let b=0;b<bands+1;b++)for(let s=0;s<sectors;s++){
    const s1=(s+1)%sectors,a0=b*sectors+s,a1=b*sectors+s1,
          b0=(b+1)*sectors+s,b1=(b+1)*sectors+s1;
    idx.push(a0,b0,a1,a1,b0,b1);}
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setIndex(idx);geo.computeVertexNormals();
  const mat=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.FrontSide,
    blending:THREE.AdditiveBlending,fog:false,
    uniforms:{uSun:{value:new THREE.Vector3(...sunDir).normalize()},
      uStrength:{value:strength*fade},uPower:{value:power},
      uColor:{value:new THREE.Vector3(...color)}},
    vertexShader:`varying vec3 vW;varying vec3 vN;
      void main(){vec4 wp=modelMatrix*vec4(position,1.);
        vW=wp.xyz;vN=normalize(mat3(modelMatrix)*normal);
        gl_Position=projectionMatrix*viewMatrix*wp;}`,
    fragmentShader:`uniform vec3 uSun;uniform float uStrength;
      uniform float uPower;uniform vec3 uColor;
      varying vec3 vW;varying vec3 vN;
      void main(){vec3 V=normalize(cameraPosition-vW);
        vec3 N=normalize(vN);
        float fr=pow(1.-abs(dot(N,V)),uPower);
        // 逆光双侧皆有、太阳侧与冠顶更强(同 v25 门控教训:
        // 勿用 dot(N,sun),可见轮廓面点积恒负)
        float side=clamp(N.x*sign(uSun.x)*1.25,0.,1.);
        float sunW=.10+.90*max(side,clamp(N.y,0.,1.)*.45); // 冠顶权重过高=穹顶浮弧(v26 r3)
        float a=uStrength*fr*sunW;
        gl_FragColor=vec4(uColor,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const shell=new THREE.Mesh(geo,mat);
  shell.name='contourShell';shell.renderOrder=6;
  shell.castShadow=false;shell.receiveShadow=false;
  return shell;}
// v26 林带空气透视:场景雾距够不着林带时(v24 实证雾 75-200 vs
// 林带 10-55),逐树烘焙 lerp 是假透视(无高度/方位变化、双计)。
// 真机制=片元级消光+内散射:outgoingLight 按相机距离指数衰减
// 并混入地平线色,低处更浓(高度衰减),朝太阳方位前向散射
// 使雾色转暖增亮(HG 相位近似)。注入 opaque_fragment 之前
// (线性 HDR 空间,tonemap 在后),链式保留已有 onBeforeCompile。
// density:1/m;start:起算距离 m;hazeColor/sunHazeColor 为线性值。
export function applyAerialPerspective(THREE,mat,{sunDir=[-.37,.17,-.89],
    density=.0032,start=15,hazeColor=[.13,.19,.20],
    sunHazeColor=[.34,.18,.07],heightK=.055,key='aerialPersp'}={}){
  const prev=mat.onBeforeCompile;
  mat.onBeforeCompile=sh=>{
    if(prev)prev(sh);
    sh.uniforms.uApSun={value:new THREE.Vector3(...sunDir).normalize()};
    sh.uniforms.uApDensity={value:density};
    sh.uniforms.uApStart={value:start};
    sh.uniforms.uApHaze={value:new THREE.Vector3(...hazeColor)};
    sh.uniforms.uApSunHaze={value:new THREE.Vector3(...sunHazeColor)};
    sh.uniforms.uApHeightK={value:heightK};
    sh.vertexShader=('varying vec3 vApW;\n'+sh.vertexShader)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vec4 apwp=vec4(transformed,1.0);
        #ifdef USE_INSTANCING
        apwp=instanceMatrix*apwp;
        #endif
        vApW=(modelMatrix*apwp).xyz;`);
    sh.fragmentShader=('varying vec3 vApW;\n'+
      'uniform vec3 uApSun;uniform float uApDensity;uniform float uApStart;\n'+
      'uniform vec3 uApHaze;uniform vec3 uApSunHaze;uniform float uApHeightK;\n'
      +sh.fragmentShader)
      .replace('#include <opaque_fragment>',`
        {vec3 apToCam=cameraPosition-vApW;
         float apDist=length(apToCam);
         vec3 apV=apToCam/max(apDist,.001);
         float apH=exp(-max(vApW.y,0.)*uApHeightK);
         float apF=1.-exp(-uApDensity*max(apDist-uApStart,0.)*(.35+.65*apH));
         float apPhase=pow(clamp(dot(-apV,uApSun),0.,1.),6.); // 前向散射瓣须窄:pow3 全林同暖洗(v26 r1)
         vec3 apHaze=mix(uApHaze,uApSunHaze,apPhase*.60);
         outgoingLight=mix(outgoingLight,apHaze,clamp(apF,0.,.62));}
        #include <opaque_fragment>`);};
  const prevKey=mat.customProgramCacheKey?mat.customProgramCacheKey.bind(mat):null;
  mat.customProgramCacheKey=()=>(prevKey?prevKey():'')+key;
  return mat;}
// v28 冠缘剪影破碎:子簇加密在场景尺度低于可读阈值(v27 实证),
// 团块感的主犯是冠体外轮廓太光滑(包络近椭圆)。治法不是加
// 密度,是破轮廓:外缘垫按扇区哈希分三类——外探齿簇(小簇
// 沿径向伸出包络、垂向错落)、缺口扇区(整扇区外缘垫向轴
// 内收+缩小,剪影出凹口)、原样保留。三类交替使轮廓成锯齿
// 而非光滑弧;齿簇色按扇区棋盘暖亮/冷暗交替,破同值团块。
// 齿簇几何 detail0 拉长二十面体,实例数≈外缘垫×density,
// 成本远低于子簇加密。返回 InstancedMesh(带 aRimW,可叠
// applyBacklight/applyContourRim/applyAerialPerspective)或 null。
// 注意:会原地内收缺口扇区垫矩阵,须在包络壳层计算之前调用
// (壳层包络随破碎轮廓走,否则亮边描的是旧光滑椭圆)。
export function makeCrownFringe(THREE,group,{seed=1,density=.6,
    protrude=.42,notch=.30,checker=.55}={}){
  const pads=[];
  group.traverse(o=>{if(o.isInstancedMesh&&o.name==='pads')pads.push(o);});
  if(!pads.length)return null;
  const M=new THREE.Matrix4(),P=new THREE.Vector3(),
        Q=new THREE.Quaternion(),S=new THREE.Vector3(),
        C=new THREE.Color();
  const items=[];
  let cx=0,cz=0,n=0,yMin=1e9,yMax=-1e9;
  for(const o of pads)for(let i=0;i<o.count;i++){
    o.getMatrixAt(i,M);M.decompose(P,Q,S);
    items.push({o,i,p:P.clone(),q:Q.clone(),s:S.clone(),
      c:(()=>{const cc=new THREE.Color(0x2a4a30);
        if(o.instanceColor)o.getColorAt(i,cc);return cc;})()});
    cx+=P.x;cz+=P.z;n++;yMin=Math.min(yMin,P.y);yMax=Math.max(yMax,P.y);}
  if(n<12)return null;
  cx/=n;cz/=n;
  const BANDS=12,bandMax=new Float32Array(BANDS);
  for(const it of items){
    it.dx=it.p.x-cx;it.dz=it.p.z-cz;it.r=Math.hypot(it.dx,it.dz);
    it.ang=Math.atan2(it.dz,it.dx);
    it.band=Math.max(0,Math.min(BANDS-1,
      Math.floor((it.p.y-yMin)/Math.max(yMax-yMin,.01)*BANDS)));
    bandMax[it.band]=Math.max(bandMax[it.band],it.r);}
  const hash=(a,b)=>{const v=Math.sin(a*127.1+b*311.7+seed*74.7)*43758.5453;
    return v-Math.floor(v);};
  const fringe=[];
  for(const it of items){
    const outer=it.r/Math.max(bandMax[it.band],.01);
    if(outer<.70)continue;
    // 扇区门控:同扇区同命运成簇/成缺口,逐垫随机只成盐椒
    const sector=Math.floor((it.ang+Math.PI)/.52)+it.band*13;
    const sh=hash(sector,7.3);
    if(sh<notch){ // 缺口:外缘垫内收+缩小,剪影出凹口
      const k=.86-.10*hash(it.i,3.1);
      P.set(cx+it.dx*k,it.p.y,cz+it.dz*k);
      S.copy(it.s).multiplyScalar(.82);
      M.compose(P,it.q,S);it.o.setMatrixAt(it.i,M);
      it.o.instanceMatrix.needsUpdate=true;
      continue;}
    if(hash(it.i,9.7)>density)continue;
    const h1=hash(it.i,1.3),h2=hash(it.i,5.9),h3=hash(it.i,8.4);
    const ux=it.r>.05?it.dx/it.r:Math.cos(it.ang),
          uz=it.r>.05?it.dz/it.r:Math.sin(it.ang);
    const ext=Math.max(Math.abs(it.s.x),Math.abs(it.s.z));
    const reach=ext*(.55+protrude*(0.5+h1*1.3));
    const hgt=(it.p.y-yMin)/Math.max(yMax-yMin,.01);
    fringe.push({
      x:it.p.x+ux*reach+(h2-.5)*ext*.5,
      y:it.p.y+it.s.y*((hgt>.75?.55:-.30)+h3*.8), // 冠顶上探/中下垂挂
      z:it.p.z+uz*reach+(h3-.5)*ext*.5,
      ang:it.ang,tilt:(hgt>.75?-.5:.45)*(0.4+h2),roll:(h1-.5)*1.2,
      sx:ext*(.50+.50*h2),sy:Math.abs(it.s.y)*(.68+.75*h3), // r4 回收:大齿=扁平多边形块退步(评审实证),齿须小于垫
      sz:ext*(.95+1.25*h1), // 径向拉长成齿
      c:it.c,sector,outer,h:h2});}
  if(fringe.length<6)return null;
  const geo=new THREE.IcosahedronGeometry(1,0);
  const pp=geo.attributes.position,cc=[];
  for(let j=0;j<pp.count;j++){const vy=pp.getY(j);
    pp.setXYZ(j,pp.getX(j),vy*.78,pp.getZ(j));
    const t=.42+.58*(vy*.5+.5);cc.push(t,t,t);}
  geo.setAttribute('color',new THREE.Float32BufferAttribute(cc,3));
  geo.computeVertexNormals();
  const mat=new THREE.MeshStandardMaterial(
    {vertexColors:true,roughness:.92,flatShading:true});
  const mesh=new THREE.InstancedMesh(geo,mat,fringe.length);
  const E=new THREE.Euler(),warm=new THREE.Color(0x93a856),
        cool=new THREE.Color(0x16382e),rimW=new Float32Array(fringe.length);
  fringe.forEach((f,i)=>{
    E.set(f.tilt,-f.ang+Math.PI/2,f.roll,'YXZ');Q.setFromEuler(E);
    P.set(f.x,f.y,f.z);S.set(f.sx,f.sy,f.sz);
    M.compose(P,Q,S);mesh.setMatrixAt(i,M);
    C.copy(f.c);
    // 扇区棋盘:相邻扇区暖亮/冷暗交替,冠缘同值团块被打散
    const parity=((f.sector%2)+2)%2;
    if(parity)C.multiplyScalar(1+.38*checker).lerp(warm,.30*checker);
    else C.multiplyScalar(1-.34*checker).lerp(cool,.34*checker);
    C.multiplyScalar(.85+.45*f.h);
    mesh.setColorAt(i,C);
    rimW[i]=Math.pow(f.outer,2)*.9;});
  geo.setAttribute('aRimW',new THREE.InstancedBufferAttribute(rimW,1));
  mesh.name='crownFringe';mesh.receiveShadow=true;
  return mesh;}

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 pine 保留兼容。
export { pine as makePine };
