// detail/insect-escort @exact — 异种小队护送+昆虫运动纯核
// (spec/tiny-wild-mechanisms; mindblown TINY WILD 介绍页只读学玩法思想原创重写,
//  无开源许可, 不搬资产/代码/文案; 介绍页未证实处不假设)
const fin=(v,n)=>{if(!Number.isFinite(v))throw new RangeError(n+' 非有限');return v};

// 1) 蚂蚁三足步态: 六足分两组三角支撑交替, 相位由位移驱动防滑步
// 足序 L1 L2 L3 R1 R2 R3; A组=L1,R2,L3 B组=R1,L2,R3
export function tripodGait(phase){
  fin(phase,'phase');const p=((phase%1)+1)%1;
  const swingA=p<0.5,local=(p%0.5)*2;
  const lift=Math.sin(local*Math.PI);
  const legs=['L1','L2','L3','R1','R2','R3'];
  const groupA=new Set(['L1','R2','L3']);
  return legs.map(id=>{const inA=groupA.has(id);
    const swinging=inA===swingA;
    return{id,stance:!swinging,lift:swinging?lift:0,
      // 支撑足相对身体后移速度恒定=无滑步; 摆动足前移
      sweep:swinging?-0.5+local:0.5-local};});
}
export function gaitPhaseFromDistance(distance,strideLength){
  fin(distance,'distance');if(!(strideLength>0))throw new RangeError('strideLength>0');
  return distance/strideLength;
}

// 2) 瓢虫鞘翅状态机: 闭合→鞘翅抬起→膜翅展开→飞行; 落地逆序; 展开期禁移动
const ELYTRA=['closed','elytra-up','wings-out','flying'];
export function elytraTransition(from,to){
  const a=ELYTRA.indexOf(from),b=ELYTRA.indexOf(to);
  if(a<0||b<0)throw new RangeError('未知鞘翅状态');
  if(Math.abs(a-b)!==1)return{ok:false,reason:'须逐级开合,不可跳级:'+from+'→'+to};
  return{ok:true,canMove:to==='closed'||to==='flying',
    reason:to==='elytra-up'||to==='wings-out'?'展开/收拢期禁止移动':''};
}

// 3) 蝴蝶扑翼-滑翔占空: 扑翼段升力, 滑翔段掉高; 垂直速度与翅相位耦合
export function butterflyFlight(phase,duty=0.6){
  fin(phase,'phase');if(!(duty>0&&duty<1))throw new RangeError('duty∈(0,1)');
  const p=((phase%1)+1)%1;
  if(p<duty){const u=p/duty;return{mode:'flap',wingAngle:Math.sin(u*Math.PI*2)*0.9,
    verticalVelocity:Math.sin(u*Math.PI)*1.2-0.2};}
  const u=(p-duty)/(1-duty);return{mode:'glide',wingAngle:0.25*(1-u),
    verticalVelocity:-0.35-0.3*u};
}

// 4) 异种护送: 每成员声明移动域与高度带; 槽位目标钳高度带, 掉队追赶加速
const DOMAINS={ground:{min:0,max:0},'ground-fly':{min:0,max:3},air:{min:0.4,max:3}};
export function escortTargets(leader,members){
  if(!leader||!Array.isArray(members))throw new RangeError('leader/members');
  return members.map((m,i)=>{
    const d=DOMAINS[m.domain];if(!d)throw new RangeError(m.id+': 未知移动域 '+m.domain);
    const band=m.heightBand||[d.min,d.max];
    if(band[0]<d.min||band[1]>d.max||band[0]>band[1])
      throw new RangeError(m.id+': 高度带越移动域');
    const slot=m.slot||[-(i+1)*0.6,(i%2?0.4:-0.4)];
    const target=[leader[0]+slot[0],leader[1]+slot[1],
      Math.min(band[1],Math.max(band[0],leader[2]??band[0]))];
    const dist=m.pos?Math.hypot(m.pos[0]-target[0],m.pos[1]-target[1],(m.pos[2]??0)-target[2]):0;
    return{id:m.id,target,dist,catchUp:dist>2?Math.min(2,1+(dist-2)*0.25):1,
      stuck:!!(m.stillSeconds>2&&dist>0.5),
      remedy:m.stillSeconds>2&&dist>0.5?'teleport-behind-leader-or-repath':null};
  });
}
// 到家账本: 全员到才完成, 逐只到达时刻入账, 不许一只到冒充全队
export function escortLedger(members,home,radius){
  if(!(radius>0))throw new RangeError('radius>0');
  const arrived=members.filter(m=>m.pos&&
    Math.hypot(m.pos[0]-home[0],m.pos[1]-home[1])<=radius)
    .map(m=>({id:m.id,at:m.arrivedAt??null}));
  return{arrived,complete:arrived.length===members.length&&members.length>0,
    missing:members.filter(m=>!arrived.some(a=>a.id===m.id)).map(m=>m.id)};
}

// 5) 分层通行: 地面/叶面/叶下/空中, 换层必须经过渡点, 不许穿层
export function layeredPathAudit(path,transitions){
  if(!Array.isArray(path)||!path.length)throw new RangeError('path 非空');
  const allowed=new Set((transitions||[]).map(t=>t.from+'>'+t.to+'@'+t.at));
  const issues=[];
  for(let i=1;i<path.length;i++){
    if(path[i].layer!==path[i-1].layer){
      const key=path[i-1].layer+'>'+path[i].layer+'@'+path[i].at;
      if(!allowed.has(key))issues.push('穿层未经过渡点:'+key);
    }}
  return{ok:issues.length===0,issues};
}
