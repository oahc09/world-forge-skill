// detail/mengto-increment @exact — MengTo Skills 新增9件真缺口纯核
// (spec/mengto-increment-mechanisms; MengTo/Skills MIT 只读学机制原创重写,
//  第三方资产/服务不在MIT内不吸收, 数值tuned/PARTIAL)
const fin=(v,n)=>{if(!Number.isFinite(v))throw new RangeError(n+' 非有限');return v};

// 1) 程序化地牢审计: 路线图连通 + 环数>=1 (edges-rooms+1), 无环=单线走廊
export function dungeonGraphAudit(rooms,edges){
  if(!Array.isArray(rooms)||!rooms.length)throw new RangeError('rooms 非空');
  const ids=new Set(rooms.map(r=>r.id));const adj=new Map([...ids].map(id=>[id,[]]));
  const issues=[];
  for(const e of edges||[]){
    if(!ids.has(e[0])||!ids.has(e[1])){issues.push('边引用不存在房间:'+e);continue}
    adj.get(e[0]).push(e[1]);adj.get(e[1]).push(e[0]);}
  const seen=new Set([rooms[0].id]),q=[rooms[0].id];
  while(q.length){const c=q.pop();for(const n of adj.get(c))
    if(!seen.has(n)){seen.add(n);q.push(n)}}
  const cycleRank=(edges||[]).length-rooms.length+1;
  if(seen.size!==rooms.length)issues.push('不连通:'+seen.size+'/'+rooms.length);
  if(cycleRank<1)issues.push('无回路 cycleRank='+cycleRank+'(单线走廊)');
  return{ok:issues.length===0,issues,cycleRank,connected:seen.size};
}
// 身体净空审计: 可通行格先3x3腐蚀再flood, 抓"桥被捏细"只查主路漏掉的病
// grid: 字符串数组, '.'可走 '#'=墙; start/goal=[x,y]
export function clearanceAudit(grid,start,goal){
  const h=grid.length,w=grid[0].length;
  const open=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&grid[y][x]==='.';
  const clear=(x,y)=>{for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)
    if(!open(x+dx,y+dy))return false;return true};
  if(!open(...start)||!open(...goal))return{ok:false,reason:'起终点不可走'};
  // 起终点本身可贴墙, 中途须净空; BFS 状态含是否已离开起点邻域简化: 全程净空或端点
  const key=(x,y)=>x+','+y,seen=new Set([key(...start)]),q=[start];
  while(q.length){const[x,y]=q.shift();
    if(x===goal[0]&&y===goal[1])return{ok:true};
    for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){
      const nx=x+dx,ny=y+dy,k=key(nx,ny);
      if(seen.has(k)||!open(nx,ny))continue;
      const isGoal=nx===goal[0]&&ny===goal[1];
      if(!isGoal&&!clear(nx,ny))continue;
      seen.add(k);q.push([nx,ny]);}}
  return{ok:false,reason:'净空腐蚀后不通(通道被捏细)'};
}
// 独立种子流身份: 布局/雕刻/装饰分流, 改装饰不改布局; 身份含生成器版本
export function dungeonIdentity(seed,version){
  fin(seed,'seed');if(!version)throw new RangeError('version 必填(存档身份)');
  const mix=(s,n)=>{let x=(s^n)>>>0;x=Math.imul(x^x>>>16,0x45d9f3b);return(x^x>>>16)>>>0};
  return{version,layout:mix(seed,0x1111),carve:mix(seed,0x2222),decorate:mix(seed,0x3333)};
}

// 2) 反应表面: 支撑层图传导(同XZ不同层只经作者连接边), 对角须双正交路
export function conductSurface(cells,edges,seedId){
  const byId=new Map(cells.map(c=>[c.id,c]));
  if(!byId.has(seedId))throw new RangeError('seed 不存在');
  const seed=byId.get(seedId),hit=new Set([seedId]),q=[seedId];
  const adj=new Map(cells.map(c=>[c.id,[]]));
  for(const e of edges||[]){
    const a=byId.get(e[0]),b=byId.get(e[1]);if(!a||!b)continue;
    const diagonal=e.diagonal===true;
    if(diagonal&&!(e.orthoA&&e.orthoB))continue; // 对角无双正交路不许走
    const crossLayer=a.layer!==b.layer;
    if(crossLayer&&!e.authored)continue; // 跨层只经作者连接边
    adj.get(e[0]).push(e[1]);adj.get(e[1]).push(e[0]);}
  while(q.length){const c=q.shift();for(const n of adj.get(c)){
    const cell=byId.get(n);
    if(cell.surface!==seed.surface||hit.has(n))continue;
    hit.add(n);q.push(n);}}
  return[...hit].sort();
}
// 反应同tick一次结算: pending buffer, 不许链式同tick连锁冒充一步
export function reactiveTick(states,reactions){
  const next={...states};
  for(const r of reactions||[]){
    if(states[r.cell]===r.from)next[r.cell]=r.to; // 只读旧状态
  }
  return next;
}

// 3) 蒙皮装配审计: palette索引域/权重和/克隆隔离声明
export function skinAudit(primitives,jointCount){
  if(!(jointCount>0))throw new RangeError('jointCount>0');
  const issues=[];
  for(const p of primitives||[]){
    for(const j of p.palette||[])
      if(!Number.isInteger(j)||j<0||j>=jointCount)
        issues.push(p.id+': palette 索引越界 '+j+'(关节索引≠全局节点号)');
    for(const w of p.weights||[]){
      const s=w.reduce((a,b)=>a+b,0);
      if(Math.abs(s-1)>1e-3)issues.push(p.id+': 权重和 '+s.toFixed(3)+'≠1');
      if(w.some(v=>v<0))issues.push(p.id+': 负权重');}
    if(p.cloned&&!(p.ownSkeleton&&p.ownMixer))
      issues.push(p.id+': 克隆未隔离骨骼/mixer');}
  return{ok:issues.length===0,issues};
}
// 握把解算(2D): propWorld = socket - R(theta)*gripLocal
export function gripSolve(socket,gripLocal,theta){
  const c=Math.cos(theta),s=Math.sin(theta);
  return[socket[0]-(c*gripLocal[0]-s*gripLocal[1]),
         socket[1]-(s*gripLocal[0]+c*gripLocal[1])];
}
