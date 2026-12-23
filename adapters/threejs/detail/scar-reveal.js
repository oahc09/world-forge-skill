// detail/scar-reveal @bound PARTIAL
// 持久损伤场 + 实体逐片显形纯核: 每像素/每片存到达时刻, 按 t 显形/愈合,
// scrub 纯函数。2026-12-22 吸收 kevintngo/vfx-forge (MIT, Kevin Ngo)
// 五效共用机制 (霜蔓延/撕裂场/熔坑/护盾伤口/陨石坑) 原创实现。
const fin=(v,n)=>{if(typeof v!=='number'||!Number.isFinite(v))throw new RangeError(`scar-reveal: ${n} finite`);return v;};
// 损伤印章: 中心/半径/到达时刻/愈合时长。sample(t,dist) 返回 0..1 损伤量:
// 到达前 0, 到达瞬间按距离衰减, 愈合期线性回 0 (heal=Infinity 永久)。
export function scarSample(stamp, t, dist){
  fin(t,'t'); fin(dist,'dist'); if(dist<0)throw new RangeError('scar-reveal: dist>=0');
  const {radius,arrive,heal=Infinity,strength=1}=stamp;
  fin(radius,'radius'); fin(arrive,'arrive'); fin(strength,'strength');
  if(radius<=0)throw new RangeError('scar-reveal: radius>0');
  if(dist>=radius||t<arrive) return 0;
  const spatial=1-dist/radius;
  let temporal=1;
  if(Number.isFinite(heal)){ if(heal<=0)throw new RangeError('scar-reveal: heal>0');
    temporal=Math.max(0,1-(t-arrive)/heal); }
  return strength*spatial*spatial*temporal;
}
// 多印章叠加取 max (不双计), 判定半径与视觉同源。
export function scarFieldSample(stamps,t,distFn){
  if(!Array.isArray(stamps))throw new RangeError('scar-reveal: stamps array');
  let m=0; for(const s of stamps) m=Math.max(m,scarSample(s,t,distFn(s)));
  return m;
}
// 逐片显形: pieces [{id,center:[x,y,z],normal}] 按扫描前锋排序:
// orderKey = dot(center,dir); state(t): 未到/燃烧边/已成形。
export function pieceRevealOrder(pieces, dir=[1,0,0]){
  if(!pieces?.length)throw new RangeError('scar-reveal: pieces empty');
  const l=Math.hypot(...dir); if(l<1e-12)throw new RangeError('scar-reveal: dir zero');
  const d=dir.map(v=>v/l);
  const keyed=pieces.map(p=>({id:p.id,key:p.center[0]*d[0]+p.center[1]*d[1]+p.center[2]*d[2]}));
  const min=Math.min(...keyed.map(k=>k.key)), max=Math.max(...keyed.map(k=>k.key));
  const span=max-min||1;
  return keyed.map(k=>({id:k.id,arrival:(k.key-min)/span}))
    .sort((a,b)=>a.arrival-b.arrival);
}
export function pieceState(arrival, t01, edgeWidth=0.05){
  fin(arrival,'arrival'); fin(t01,'t01'); fin(edgeWidth,'edgeWidth');
  if(edgeWidth<=0)throw new RangeError('scar-reveal: edgeWidth>0');
  if(t01<arrival) return {state:'hidden',edge:0};
  if(t01<arrival+edgeWidth) return {state:'burning',edge:1-(t01-arrival)/edgeWidth};
  return {state:'formed',edge:0};
}
// 晶格级联: 邻接表上破裂按延迟传播, 返回每面破裂时刻 (BFS, 不可达 Infinity)。
export function cascadeTimes(adjacency, seeds, delayPerHop=0.05){
  fin(delayPerHop,'delay'); if(delayPerHop<0)throw new RangeError('scar-reveal: delay>=0');
  const n=adjacency.length, times=new Array(n).fill(Infinity), q=[];
  for(const s of seeds){ if(s<0||s>=n)throw new RangeError('scar-reveal: seed out');
    times[s]=0; q.push(s); }
  while(q.length){ const u=q.shift();
    for(const v of adjacency[u]) if(times[v]>times[u]+delayPerHop){
      times[v]=times[u]+delayPerHop; q.push(v); } }
  return times;
}
