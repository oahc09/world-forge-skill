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
