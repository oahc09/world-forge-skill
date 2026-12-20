// detail/ray-bvh @approx PARTIAL 来源2026-12-19 jeantimex/camellia(MIT)stackless BVH机制原创实现(spec/camellia-mechanisms.md)
// 无栈BVH:pre-order DFS布局,内部节点link=子树后首节点(skip/rope),叶link=首三角形,count>0为叶。
// 中点分割(非SAH,簇集分布退化见spec);CPU参考遍历作oracle,数值/leafSize为起始带。零依赖。
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]], cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export function triBounds(tris,padding=2e-6){
  return tris.map(t=>{const lo=[0,1,2].map(k=>Math.min(t[0][k],t[1][k],t[2][k])-padding);
    const hi=[0,1,2].map(k=>Math.max(t[0][k],t[1][k],t[2][k])+padding);return {lo,hi};});
}
export function buildStacklessBVH(tris,{leafSize=3,padding=2e-6,maxDepth=34,frontAxis=2}={}){
  if(!Array.isArray(tris)||tris.length===0)throw new Error('buildStacklessBVH: empty mesh unsupported');
  const bounds=triBounds(tris,padding), order=tris.map((_,i)=>i), nodes=[];
  const rangeBounds=(s,e)=>{const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let i=s;i<e;i++){const b=bounds[order[i]];for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],b.lo[k]);hi[k]=Math.max(hi[k],b.hi[k]);}}return {lo,hi};};
  function build(s,e,depth){
    const idx=nodes.length, {lo,hi}=rangeBounds(s,e);
    nodes.push({lo,hi,link:0,count:0});
    if(e-s<=leafSize||depth>=maxDepth){nodes[idx].link=s;nodes[idx].count=e-s;return idx;}
    const ext=[hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2]], axis=ext.indexOf(Math.max(...ext));
    const mid=(lo[axis]+hi[axis])/2; let i=s;
    for(let j=s;j<e;j++){const b=bounds[order[j]];if((b.lo[axis]+b.hi[axis])/2<mid){[order[i],order[j]]=[order[j],order[i]];i++;}}
    let split=i; if(split===s||split===e)split=(s+e)>>1;
    // frontAxis上高侧先行(相机侧早命中早剪枝),仅访问序
    if(axis===frontAxis){build(split,e,depth+1);build(s,split,depth+1);}
    else{build(s,split,depth+1);build(split,e,depth+1);}
    nodes[idx].link=nodes.length; // skip=子树之后首节点
    return idx;
  }
  build(0,tris.length,0);
  return {nodes,order,stats:{triangles:tris.length,nodes:nodes.length,leaves:nodes.filter(n=>n.count>0).length}};
}
export function validateBVH(bvh,tris){
  const {nodes,order}=bvh, seen=new Array(tris.length).fill(0), errs=[];
  if(order.length!==tris.length)errs.push('order length');
  order.forEach(t=>{if(t<0||t>=tris.length)errs.push('order range');else seen[t]++;});
  if(seen.some(c=>c!==1))errs.push('leaf partition not exact-once');
  nodes.forEach((n,i)=>{ if(n.count>0){if(n.link+n.count>order.length)errs.push(`leaf ${i} range`);}
    else if(!(n.link>i&&n.link<=nodes.length))errs.push(`node ${i} skip`); });
  return {ok:errs.length===0,errors:errs};
}
// Moller-Trumbore双面;返回{t,tri,u,v}|null
export function intersectTriangle(o,d,tri,tmin=6e-5,tmax=Infinity){
  const e1=sub(tri[1],tri[0]),e2=sub(tri[2],tri[0]),p=cross(d,e2),det=dot(e1,p);
  if(Math.abs(det)<1e-12)return null;
  const inv=1/det, tv=sub(o,tri[0]), u=dot(tv,p)*inv;
  if(u<0||u>1)return null;
  const q=cross(tv,e1), v=dot(d,q)*inv;
  if(v<0||u+v>1)return null;
  const t=dot(e2,q)*inv;
  return (t>tmin&&t<tmax)?{t,u,v}:null;
}
function slabHit(o,inv,lo,hi,tmin,tmax){
  let a=tmin,b=tmax;
  for(let k=0;k<3;k++){let t0=(lo[k]-o[k])*inv[k],t1=(hi[k]-o[k])*inv[k];
    if(t0>t1)[t0,t1]=[t1,t0]; a=Math.max(a,t0);b=Math.min(b,t1);if(a>b)return false;}
  return true;
}
// 无栈遍历:内部命中i+1/未命中i=link;叶先i++再测三角。shadow也求最近(shadow-through前提)。
export function traverseStackless(bvh,tris,o,d,{tmin=6e-5,tmax=Infinity}={}){
  const {nodes,order}=bvh, inv=d.map(c=>1/(Math.abs(c)<1e-9?(c<0?-1e-9:1e-9):c));
  let best=null,bt=tmax,i=0,visited=0; const end=nodes[0].count>0?1:nodes[0].link;
  while(i<end){const n=nodes[i];visited++;
    if(n.count>0){const start=n.link;i++;
      if(!slabHit(o,inv,n.lo,n.hi,tmin,bt))continue;
      for(let k=start;k<start+n.count;k++){const ti=order[k],h=intersectTriangle(o,d,tris[ti],tmin,bt);
        if(h){bt=h.t;best={...h,tri:ti};}}
    }else if(slabHit(o,inv,n.lo,n.hi,tmin,bt))i++; else i=n.link;
  }
  return best?{...best,visited}:{hit:null,visited};
}
export function bruteForceHit(tris,o,d,opts={}){
  let best=null,bt=opts.tmax??Infinity;
  tris.forEach((tri,ti)=>{const h=intersectTriangle(o,d,tri,opts.tmin??6e-5,bt);if(h){bt=h.t;best={...h,tri:ti};}});
  return best;
}
