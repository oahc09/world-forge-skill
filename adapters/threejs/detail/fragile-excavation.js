// detail/fragile-excavation @exact — 脆弱内嵌物挖掘纯核
// (spec/fragile-excavation-mechanisms; Studio Ziver day-052 官方玩法说明
//  只读学思想原创重写, 无开放许可, 不搬代码/素材/收藏清单)
const fin=(v,n)=>{if(!Number.isFinite(v))throw new RangeError(n+' 非有限');return v};

// 1) 锤击衰减: 能量先被剩余冰厚衰减, 余量打玻璃; 超脆弱阈值记分级损伤
export function strikeOutcome(energy,iceThickness,fragility=1,attenuation=2.2){
  fin(energy,'energy');fin(iceThickness,'iceThickness');
  if(energy<0||iceThickness<0)throw new RangeError('energy/iceThickness>=0');
  const transmitted=energy*Math.exp(-attenuation*iceThickness);
  const damage=transmitted<=fragility?0:
    Math.min(1,(transmitted-fragility)/fragility);
  return{transmitted,damage,
    grade:damage===0?'intact':damage<0.34?'hairline':damage<0.67?'cracked':'shattered',
    iceRemoved:Math.min(iceThickness,energy*0.35)};
}
// 2) 安全力度: 这一点的推荐最大力度(玩家凭手感算的数, 做成可测量)
export function safeEnergy(iceThickness,fragility=1,attenuation=2.2){
  fin(iceThickness,'iceThickness');if(iceThickness<0)throw new RangeError('>=0');
  return fragility*Math.exp(attenuation*iceThickness);
}
// 3) 碎块脱落: 只有与主体断开连接的碎块才掉, 未断开不掉
export function detachedChunks(chunks,links,removedIds,coreId='core'){
  const removed=new Set(removedIds||[]);
  const adj=new Map(chunks.map(c=>[c,[]]));
  for(const[a,b]of links||[]){if(adj.has(a))adj.get(a).push(b);
    if(adj.has(b))adj.get(b).push(a);}
  const attached=new Set();
  if(adj.has(coreId)&&!removed.has(coreId)){
    const q=[coreId];attached.add(coreId);
    while(q.length){const c=q.pop();for(const n of adj.get(c))
      if(!removed.has(n)&&!attached.has(n)){attached.add(n);q.push(n);}}}
  return{attached:[...attached].sort(),
    detached:chunks.filter(c=>c!==coreId&&!removed.has(c)&&!attached.has(c)).sort()};
}
// 4) 完成判定: 露出占比+剩余冰量达标即完成, 不要求敲掉100%
export function excavationComplete(exposedArea,totalArea,remainingIce,
    exposeTarget=0.92,iceTarget=0.08){
  if(!(totalArea>0))throw new RangeError('totalArea>0');
  const exposed=exposedArea/totalArea;
  return{exposed,complete:exposed>=exposeTarget&&remainingIce<=iceTarget};
}
// 5) 鉴定价: 基础价×完好度, 损伤分开报不藏进总分
export function appraisal(basePrice,damage,strikes=0){
  fin(basePrice,'basePrice');if(damage<0||damage>1)throw new RangeError('damage∈[0,1]');
  const integrity=1-damage;
  return{price:Math.round(basePrice*integrity),integrity,strikes,
    verdict:damage===0?'mint':damage<0.34?'lightly-cracked':'damaged'};
}
// 6) 手势消歧: 点按敲/长按蓄力/拖动旋转/外圈画圆滚动, 带取消区
// sample={durationMs,displacement,angularSweepDeg,startedOutside}
export function gestureClassify(s){
  fin(s.durationMs,'durationMs');fin(s.displacement,'displacement');
  const sweep=Math.abs(s.angularSweepDeg||0);
  if(s.startedOutside&&sweep>=240)return'roll';
  if(s.displacement>=24&&sweep<240)return'rotate';
  if(s.durationMs>=350&&s.displacement<12)return'heavy-strike';
  if(s.durationMs<350&&s.displacement<12)return'tap';
  return'cancel'; // 边界带取消, 不猜
}
