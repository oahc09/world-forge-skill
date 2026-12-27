// detail/tsubunova-increment @exact — TsubuNova 新增玩法触发增量纯核
// (spec/tsubunova-increment-mechanisms; HarukiExplorer/tsubunova MIT 只读
//  学机制原创重写, 不抄源码/部件表; 粒子本体§18已吸收不重做, 坐标Y-up米制)
const fin=(v,n)=>{if(!Number.isFinite(v))throw new RangeError(n+' 非有限');return v};

// 1) 技能信号路由: charge蓄力/release锁定/hit·guard·ground终端只认一次/cancel中断
// 乱序/未知信号返回false且不改状态(防池化实例挂着泄漏: 终端必达或cancel)
export function createSkillSignal(){
  let state='idle',chargeStart=null,strength=0,terminal=null;
  return{
    get state(){return state},get strength(){return strength},get terminal(){return terminal},
    send(signal,at=0){
      fin(at,'at');
      if(signal==='charge'&&state==='idle'){
        state='charging';chargeStart=at;return true;}
      if(signal==='release'&&state==='charging'){
        const held=Math.max(0,at-chargeStart);
        strength=Math.min(1,held/1.2); // 蓄力时长→强度, 封顶
        state='flying';return true;}
      if(['hit','guard','ground'].includes(signal)&&state==='flying'&&!terminal){
        terminal=signal;state='settled';return true;}
      if(signal==='cancel'&&(state==='charging'||state==='flying')){
        terminal='cancel';state='settled';return true;}
      return false; // 乱序/重复终端/未知: 不改状态
    },
    reset(){state='idle';chargeStart=null;strength=0;terminal=null;}
  };
}
// 2) 武器拖尾历史环: 每帧grip/tip两点, persistence裁剪, 静止不出, 传送清历史
export function weaponTrail(samples,now,persistence=0.18,teleportDist=2){
  if(!Array.isArray(samples))throw new RangeError('samples 数组');
  const kept=[];
  for(const s of samples){
    if(now-s.t>persistence)continue;
    const prev=kept[kept.length-1];
    if(prev&&Math.hypot(s.tip[0]-prev.tip[0],s.tip[1]-prev.tip[1],
        (s.tip[2]||0)-(prev.tip[2]||0))>teleportDist)kept.length=0; // 传送清历史
    kept.push(s);}
  let motion=0;
  for(let i=1;i<kept.length;i++)
    motion+=Math.hypot(kept[i].tip[0]-kept[i-1].tip[0],
      kept[i].tip[1]-kept[i-1].tip[1]);
  return{segments:kept.length>1&&motion>1e-4?kept:[],motion,
    still:motion<=1e-4};
}
// 3) Cast拦截求解: 抛物线对移动球首次接触(扫描+二分), 命中/未命中分支
export function castIntercept(origin,velocity,gravity,targetCenter,
    targetRadius,targetVelocity=[0,0,0],tMax=5){
  if(!(targetRadius>0))throw new RangeError('targetRadius>0');
  const gap=t=>{
    const p=[origin[0]+velocity[0]*t,
      origin[1]+velocity[1]*t-0.5*gravity*t*t,origin[2]+velocity[2]*t];
    const c=[targetCenter[0]+targetVelocity[0]*t,
      targetCenter[1]+targetVelocity[1]*t,targetCenter[2]+targetVelocity[2]*t];
    return Math.hypot(p[0]-c[0],p[1]-c[1],p[2]-c[2])-targetRadius;};
  if(gap(0)<=0)return{hit:true,t:0};
  const steps=500;let prevT=0,prevG=gap(0);
  for(let i=1;i<=steps;i++){const t=tMax*i/steps,g=gap(t);
    if(g<=0){let lo=prevT,hi=t;
      for(let k=0;k<40;k++){const mid=(lo+hi)/2;
        if(gap(mid)<=0)hi=mid;else lo=mid;}
      return{hit:true,t:hi};}
    prevT=t;prevG=g;}
  return{hit:false,t:null};
}
// 4) 3D聚集: 粒子螺旋收向可移动发射点, 蓄力可保持超过单粒子寿命
export function gatheringPos(seed,age,emitter,charge=1){
  fin(seed,'seed');fin(age,'age');
  const r=Math.max(0.05,1.2*Math.exp(-age*1.5))*charge;
  const a=seed*6.283+age*7;
  return[emitter[0]+Math.cos(a)*r,
    emitter[1]+Math.sin(age*3+seed)*0.2*r+age*0.1,
    emitter[2]+Math.sin(a)*r];
}

// ---- 2026-12-27 复查增量 (v5.1 impacts/replay/pool + 旧PARTIAL闭合尝试) ----
const v3=(a,n)=>{if(!Array.isArray(a)||a.length!==3||a.some(x=>!Number.isFinite(x)))
  throw new RangeError(n+' 须有限三维向量');return a};
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const norm=a=>Math.hypot(a[0],a[1],a[2]);
const unit=(a,n)=>{const l=norm(v3(a,n));if(l<1e-9)throw new RangeError(n+' 零向量');
  return[a[0]/l,a[1]/l,a[2]/l]};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];

// 5) 定向冲击响应: 材质×传播×残留, 法线定向喷溅/反射/连锁/分裂 (烘焙层语义,
//    运行时碰撞与伤害仍归游戏; 换材质须导出变体)
export const IMPACT_MATERIALS={metal:{spray:'sparks',cone:0.55,speed:1.25,bounce:0.72},
  soil:{spray:'fragments+dust',cone:0.95,speed:0.62,bounce:0.18},
  water:{spray:'droplets+ripples',cone:0.8,speed:0.85,bounce:0.35},
  ice:{spray:'shards',cone:0.7,speed:1.0,bounce:0.5}};
export function impactResponse({material='metal',path='none',aftermath='none',
    normal=[0,1,0],incoming=[1,0,0],reach=1.2,heading=0}={}){
  const m=IMPACT_MATERIALS[material];
  if(!m)throw new RangeError('未知材质 '+material);
  if(!['none','chain','reflect','split'].includes(path))
    throw new RangeError('未知传播 '+path);
  if(!['none','smoke','fire','melt'].includes(aftermath))
    throw new RangeError('未知残留 '+aftermath);
  fin(reach,'reach');fin(heading,'heading');
  if(reach<=0)throw new RangeError('reach>0');
  const n=unit(normal,'normal'),d=unit(incoming,'incoming');
  const dn=dot(d,n);
  const reflected=unit([d[0]-2*dn*n[0],d[1]-2*dn*n[1],d[2]-2*dn*n[2]],'reflected');
  // 喷溅锥基: 法线为轴, 任一稳定切向
  const helper=Math.abs(n[1])<0.9?[0,1,0]:[1,0,0];
  const tangent=unit(cross(helper,n),'tangent'),bitangent=cross(n,tangent);
  const rotY=(v,a)=>{const c=Math.cos(a),s=Math.sin(a);
    return[v[0]*c+v[2]*s,v[1],-v[0]*s+v[2]*c]};
  let followUp=[];
  if(path==='chain')for(let i=0;i<3;i++){ // 三跳折线, 每跳衰减
    const a=heading+(i-1)*0.5,r=reach*(1-i*0.22);
    followUp.push(rotY([Math.cos(a)*r,0.35*(i+1),Math.sin(a)*r],0));}
  if(path==='split')for(let i=-1;i<=1;i++){ // 三向扇面分裂 (绕法线×入射轴展开)
    const rawAxis=cross(n,d);
    const axis=norm(rawAxis)>1e-9?unit(rawAxis,'splitAxis'):tangent;
    const a=i*0.42+heading;
    const c=Math.cos(a),s=Math.sin(a),k=axis;
    followUp.push(unit(reflected.map((v,j)=>v*c+
      cross(k,reflected)[j]*s+k[j]*dot(k,reflected)*(1-c)),'splitDir'));}
  if(path==='reflect')followUp=[reflected];
  const aftermathLife={none:0,smoke:2.4,fire:1.8,melt:3.2}[aftermath];
  return{material,path,aftermath,normal:n,spray:m.spray,cone:m.cone,
    spraySpeed:m.speed,bounce:m.bounce,tangent,bitangent,reflected,
    followUp,aftermathLife,
    layerSlots:2+(path==='none'?0:1)+(aftermath==='none'?0:1),
    minDuration:0.35};
}
// 喷溅粒子方向: 锥内确定性采样 (seed 纯函数, scrub 一致)
export function sprayDir(resp,seed01,seed02){
  const a=seed01*Math.PI*2,r=Math.tan(resp.cone)*Math.sqrt(seed02);
  return unit([resp.normal[0]+(resp.tangent[0]*Math.cos(a)+
      resp.bitangent[0]*Math.sin(a))*r,
    resp.normal[1]+(resp.tangent[1]*Math.cos(a)+
      resp.bitangent[1]*Math.sin(a))*r,
    resp.normal[2]+(resp.tangent[2]*Math.cos(a)+
      resp.bitangent[2]*Math.sin(a))*r],'sprayDir');
}

// 6) 只存输入的回放账本: 蓄力/接触/瞄准/相机采样, 不存工程本体;
//    分支时钟只走实际播放段, 同输入可对比不同 revision
export function createReplay({hold=0,contact=null,aim=[0,0,0],
    cameraSamples=[],hitStop=0,shake=0,flash=0}={}){
  fin(hold,'hold');fin(hitStop,'hitStop');
  if(hold<0||hold>30)throw new RangeError('hold 0..30');
  if(contact!==null&&!['hit','guard','ground','cancel'].includes(contact))
    throw new RangeError('未知接触 '+contact);
  if(hitStop<0||hitStop>0.12)throw new RangeError('hitStop 0..0.12');
  v3(aim,'aim');
  for(const s of cameraSamples){fin(s.t,'camera.t');v3(s.pos,'camera.pos');}
  return{version:1,hold,contact,aim:[...aim],
    cameraSamples:cameraSamples.map(s=>({t:s.t,pos:[...s.pos]})),
    hitStop,shake:Math.min(1,Math.max(0,shake)),
    flash:Math.min(1,Math.max(0,flash))};
}
// routes: {charge:{loop},flight,hit,guard,ground,cancel} 各段时长(秒)
export function replayTiming(replay,routes){
  const flight=routes.flight??0;
  const contactDur=replay.contact?routes[replay.contact]??0:0;
  const stages=[{name:'charge',dur:replay.hold},
    {name:'flight',dur:replay.contact==='cancel'?0:flight},
    {name:replay.contact??'none',dur:contactDur}];
  const total=stages.reduce((s,x)=>s+x.dur,0);
  if(total>30)throw new RangeError('回放总长>30s');
  let acc=0;for(const s of stages){s.start=acc;acc+=s.dur;s.end=acc;}
  return{stages,total};
}
export function replayStateAt(replay,routes,t){
  fin(t,'t');const{stages,total}=replayTiming(replay,routes);
  const tt=Math.min(Math.max(t,0),total);
  const stage=stages.find(s=>tt<s.end)||stages[stages.length-1];
  // hit-stop: 接触段开头保持姿势, cue 结束前追赶 (声音/输入时钟不停)
  let local=tt-stage.start;
  if(stage.name===replay.contact&&replay.hitStop>0&&stage.dur>replay.hitStop){
    const hs=replay.hitStop;
    local=local<hs?0:(local-hs)/(stage.dur-hs)*stage.dur;}
  return{stage:stage.name,local,total,done:tt>=total,
    power:Math.min(1,replay.hold/(routes.chargeAuthored??1.2))};
}

// 7) 技能池 ticket: 有界并发, 迟到终端不能结束已复用 slot 的下一发
export function createSkillPool(capacity=8){
  if(!Number.isInteger(capacity)||capacity<1)throw new RangeError('capacity 正整数');
  const slots=Array.from({length:capacity},()=>({gen:0,active:false}));
  return{capacity,
    acquire(){const i=slots.findIndex(s=>!s.active);
      if(i<0)return 0; // 池满: 0 无效 ticket
      slots[i].active=true;slots[i].gen++;
      return i+1+slots[i].gen*capacity;},
    resolve(ticket){if(!ticket)return false;
      const i=(ticket-1)%capacity,gen=Math.floor((ticket-1)/capacity);
      if(!slots[i].active||slots[i].gen!==gen)return false; // 迟到/伪造
      slots[i].active=false;return true;},
    activeCount(){return slots.filter(s=>s.active).length},
    audit(){return{capacity,active:this.activeCount(),
      leaked:slots.filter(s=>s.active).length}}};
}
// 蓄力映射: 轻点→满蓄 倍率插值 (起始值 tuned, 逐场景标定)
export function chargePowerMap(held,authored=1.2){
  fin(held,'held');if(!(authored>0))throw new RangeError('authored>0');
  const p=Math.min(1,Math.max(0,held/authored));
  return{power:p,intensity:0.52+0.48*p,radius:0.72+0.28*p,
    volume:0.48+0.52*p};
}

// 8) flipbook 共同裁边+图集布局契约: 全帧同裁保 pivot, 矩形排除 gutter,
//    子区间导出 loop=false (导出器本体仍 PARTIAL, 此为可验收契约纯核)
export function flipbookTrimPlan(frameBoxes,tile,{gutter=2,subrange=false,
    loop=true}={}){
  if(!Array.isArray(frameBoxes)||!frameBoxes.length)
    throw new RangeError('frameBoxes 非空');
  if(!(tile>0))throw new RangeError('tile>0');
  let inset=Infinity;
  for(const b of frameBoxes){ // b: [minX,minY,maxX,maxY] 非零 alpha 包围盒
    if(!b)continue;
    inset=Math.min(inset,b[0],b[1],tile-1-b[2],tile-1-b[3]);}
  if(!Number.isFinite(inset)||inset<=gutter)inset=0; // 空/满边不裁
  else inset=Math.floor((inset-gutter)/2)*2; // 四边同移除偶数像素保 pivot
  return{originalTile:tile,inset,tile:tile-2*inset,gutter,
    loop:subrange?false:loop,frames:frameBoxes.length};
}
export function atlasLayout(frames,tile,{gutter=2,cols=null}={}){
  if(!Number.isInteger(frames)||frames<1)throw new RangeError('frames 正整数');
  const c=cols??Math.ceil(Math.sqrt(frames)),rows=Math.ceil(frames/c);
  const cell=tile+2*gutter,W=c*cell,H=rows*cell,rects=[];
  for(let i=0;i<frames;i++){const x=(i%c)*cell+gutter,
      y=Math.floor(i/c)*cell+gutter;
    rects.push({x,y,w:tile,h:tile,u0:x/W,v0:y/H,u1:(x+tile)/W,v1:(y+tile)/H});}
  return{cols:c,rows,width:W,height:H,rects};
}

// 9) 网格三角碰撞纯核: BVH 宽相位+扫掠求最早命中+至多3次接触迭代;
//    只碰粒子中心 (sprite 边缘可穿面), 乘积预算门防失控
export function buildTriBVH(tris){
  if(!Array.isArray(tris))throw new RangeError('tris 数组');
  const items=tris.map((t,i)=>{t.forEach((p,j)=>v3(p,'tri'+i+'.'+j));
    const c=[0,1,2].map(k=>(t[0][k]+t[1][k]+t[2][k])/3);
    const mn=[0,1,2].map(k=>Math.min(t[0][k],t[1][k],t[2][k]));
    const mx=[0,1,2].map(k=>Math.max(t[0][k],t[1][k],t[2][k]));
    return{i,t,c,mn,mx};});
  const build=list=>{
    if(!list.length)return null;
    const mn=[0,1,2].map(k=>Math.min(...list.map(x=>x.mn[k])));
    const mx=[0,1,2].map(k=>Math.max(...list.map(x=>x.mx[k])));
    if(list.length<=4)return{mn,mx,items:list};
    const ext=[0,1,2].map(k=>mx[k]-mn[k]);
    const axis=ext.indexOf(Math.max(...ext));
    const sorted=[...list].sort((a,b)=>a.c[axis]-b.c[axis]);
    const mid=sorted.length>>1;
    return{mn,mx,left:build(sorted.slice(0,mid)),
      right:build(sorted.slice(mid))};};
  return{root:build(items),count:tris.length};
}
function segBox(p0,p1,mn,mx){let t0=0,t1=1;
  for(let k=0;k<3;k++){const d=p1[k]-p0[k];
    if(Math.abs(d)<1e-12){if(p0[k]<mn[k]||p0[k]>mx[k])return false;continue;}
    let a=(mn[k]-p0[k])/d,b=(mx[k]-p0[k])/d;
    if(a>b)[a,b]=[b,a];t0=Math.max(t0,a);t1=Math.min(t1,b);
    if(t0>t1)return false;}
  return true;}
export function sweptTriangleHit(p0,p1,tri){
  v3(p0,'p0');v3(p1,'p1');
  const[a,b,c]=tri,e1=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],
    e2=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
  const n=cross(e1,e2),nl=norm(n);if(nl<1e-12)return null;
  const normal=[n[0]/nl,n[1]/nl,n[2]/nl];
  const d=[p1[0]-p0[0],p1[1]-p0[1],p1[2]-p0[2]];
  const denom=dot(d,normal);if(Math.abs(denom)<1e-12)return null;
  const t=dot([a[0]-p0[0],a[1]-p0[1],a[2]-p0[2]],normal)/denom;
  if(t<0||t>1)return null;
  const p=[p0[0]+d[0]*t,p0[1]+d[1]*t,p0[2]+d[2]*t];
  // 重心坐标 (双面)
  const v0=e1,v1=e2,v2=[p[0]-a[0],p[1]-a[1],p[2]-a[2]];
  const d00=dot(v0,v0),d01=dot(v0,v1),d11=dot(v1,v1),
    d20=dot(v2,v0),d21=dot(v2,v1),den=d00*d11-d01*d01;
  if(Math.abs(den)<1e-12)return null;
  const vv=(d11*d20-d01*d21)/den,ww=(d00*d21-d01*d20)/den;
  if(vv<-1e-9||ww<-1e-9||vv+ww>1+1e-9)return null;
  // 法线朝向入射侧
  const facing=denom<0?normal:normal.map(x=>-x);
  return{t,point:p,normal:facing,bary:[1-vv-ww,vv,ww]};
}
export function traceMeshCollisions(p0,vel,dt,bvh,{bounce=0.4,friction=0.25,
    restSpeed=1.2,maxContacts=3}={}){
  v3(p0,'p0');v3(vel,'vel');fin(dt,'dt');
  let p=[...p0],v=[...vel],remaining=dt;const contacts=[];
  for(let iter=0;iter<maxContacts&&remaining>1e-9;iter++){
    const end=[p[0]+v[0]*remaining,p[1]+v[1]*remaining,p[2]+v[2]*remaining];
    let best=null;
    const visit=node=>{if(!node||!segBox(p,end,node.mn,node.mx))return;
      if(node.items)for(const it of node.items){
        const h=sweptTriangleHit(p,end,it.t);
        if(h&&(!best||h.t<best.t))best={...h,tri:it.i};}
      else{visit(node.left);visit(node.right);}};
    visit(bvh.root);
    if(!best){p=end;remaining=0;break;}
    const hitTime=remaining*best.t;
    p=best.point;remaining-=hitTime;
    contacts.push({point:[...p],normal:best.normal,tri:best.tri,
      at:dt-remaining});
    const vn=dot(v,best.normal);
    const vt=[v[0]-vn*best.normal[0],v[1]-vn*best.normal[1],
      v[2]-vn*best.normal[2]];
    const rebound=Math.abs(vn)>restSpeed?-vn*bounce:0;
    v=[vt[0]*(1-friction)+rebound*best.normal[0],
       vt[1]*(1-friction)+rebound*best.normal[1],
       vt[2]*(1-friction)+rebound*best.normal[2]];
    // 沿法线微抬防同面重复命中
    p=[p[0]+best.normal[0]*1e-6,p[1]+best.normal[1]*1e-6,
       p[2]+best.normal[2]*1e-6];
  }
  if(remaining>1e-9)p=[p[0]+v[0]*remaining,p[1]+v[1]*remaining,
    p[2]+v[2]*remaining];
  return{pos:p,vel:v,contacts};
}
export function meshCollisionBudget(layers,budget=524288){
  let total=0;const rows=layers.map(l=>{
    const cost=(l.count??0)*(l.tris??0);total+=cost;
    return{name:l.name??'',count:l.count??0,tris:l.tris??0,cost};});
  return{total,budget,ok:total<=budget,rows,
    hint:total>budget?'用简单碰撞 proxy 换粒子数':''};
}

// 10) 五档质量派生 (从原项目独立派生不叠加降档) + 六视角 retention 审计
export const QUALITY_TIERS=[
  {name:'cinematic',ratio:1,cap:8192},{name:'ultra',ratio:0.88,cap:6500},
  {name:'high',ratio:0.70,cap:4500},{name:'medium',ratio:0.45,cap:2600},
  {name:'low',ratio:0.22,cap:1100}];
export function qualityTierPlan(layers){
  return QUALITY_TIERS.map(tier=>{
    let visible=0;const rows=layers.map(l=>{
      const count=l.locked?l.count
        :Math.max(l.count>0?1:0,Math.round(l.count*tier.ratio));
      visible+=count;
      return{name:l.name??'',count,
        glow:l.locked?1:Math.sqrt(l.count/Math.max(1,count))};});
    return{tier:tier.name,visible,cap:tier.cap,over:visible>tier.cap,rows};});
}
export function retentionAudit(viewEnergies,{warnBelow=0.12}={}){
  if(!Array.isArray(viewEnergies)||viewEnergies.length<2)
    throw new RangeError('至少两视角');
  const max=Math.max(...viewEnergies),min=Math.min(...viewEnergies);
  const retention=max>0?min/max:0;
  return{retention,weakest:viewEnergies.indexOf(min),
    strongest:viewEnergies.indexOf(max),
    warn:retention<warnBelow,
    caveat:'相机朝向卡片可骗过 retention, 须再看运动轮廓; 暗时刻也可高 retention'};
}
