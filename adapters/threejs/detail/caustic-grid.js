// detail/caustic-grid @approx PARTIAL 来源2026-12-19 jeantimex/camellia(MIT)焦散光线网格机制原创实现(spec/camellia-mechanisms.md)
// 焦散能量网格:光线deposit定点量化+4x4高斯核查表(均匀场守恒)+缓存失效键纪律。CPU参考,零依赖。
export function createCausticGrid({size=384,origin=[0,0],cell=1/64,raysPerCell=64}={}){
  if(!(size>=8&&cell>0&&raysPerCell>0))throw new Error('caustic grid params');
  return {size,origin,cell,raysPerCell,data:new Float64Array(size*size),deposits:0};
}
// 定点量化防并发丢失(GPU atomic对应);返回是否入格
export function depositEnergy(grid,x,z,energy,quant=1024){
  const ix=Math.floor((x-grid.origin[0])/grid.cell), iz=Math.floor((z-grid.origin[1])/grid.cell);
  if(ix<0||iz<0||ix>=grid.size||iz>=grid.size||!(energy>0))return false;
  grid.data[iz*grid.size+ix]+=Math.round(energy*quant)/quant; grid.deposits++; return true;
}
export function gaussianKernel4x4(fx,fz){ // fx,fz in[0,1)格内分数;sigma~0.72cell
  const w=[];let sum=0;
  for(let j=-1;j<=2;j++)for(let i=-1;i<=2;i++){const dx=i-fx,dz=j-fz,v=Math.exp(-0.96*(dx*dx+dz*dz));w.push({i,j,v});sum+=v;}
  return w.map(e=>({...e,v:e.v/sum}));
}
// 查表:核归一/raysPerCell -> 每射线平均能量;边界硬切0(声明:边缘焦散丢失)
export function causticLookup(grid,x,z){
  const gx=(x-grid.origin[0])/grid.cell, gz=(z-grid.origin[1])/grid.cell;
  const ix=Math.floor(gx),iz=Math.floor(gz);
  if(ix<1||iz<1||ix>=grid.size-2||iz>=grid.size-2)return 0;
  let s=0; for(const {i,j,v} of gaussianKernel4x4(gx-ix,gz-iz))s+=v*grid.data[(iz+j)*grid.size+(ix+i)];
  return s/grid.raysPerCell;
}
// 失效键:只认几何版本/太阳方向/透射开关;相机/daylight/色素明确排除(保缓存纪律)
export function causticCacheKey(s){return [s.geometryVersion,s.sunDir?.map(c=>c.toFixed(4)).join(','),s.transmissionMode].join('|');}
export function shouldRebuildCaustics(prev,next){return !prev||causticCacheKey(prev)!==causticCacheKey(next);}
// 直射/焦散分账:焦散网格只存折射光,直射由直接光积分,防双计
export function combineDirectCaustic(direct,caustic,refracted){return refracted?caustic:direct+caustic;}
