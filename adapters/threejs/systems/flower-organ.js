// systems/flower-organ @approx PARTIAL 来源2026-12-19 jeantimex/camellia(MIT)机制提炼原创实现(spec/camellia-mechanisms.md)
// 花器官纯函数核:参数化瓣面(半径门控深度/共享喉部/free释放/层归一化)+sheet采样+多层落座+接触压平。
// 无标定地标表:轮廓由宽度剖面+谐波生成或外部点列输入;常量为tuned起始带,换物种须重标定。零依赖。
const clamp=(x,a,b)=>x<a?a:x>b?b:x, lerp=(a,b,t)=>a+(b-a)*t;
export const smoothstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
// Catmull-Rom均匀样条,端点钳制;points=[[x,y],...],t in[0,1]
export function catmullRom(points,t){
  if(!Array.isArray(points)||points.length<2)throw new Error('catmullRom: need >=2 points');
  const n=points.length-1, s=clamp(t,0,0.999999)*n, i=Math.floor(s), f=s-i;
  const p0=points[Math.max(0,i-1)],p1=points[i],p2=points[Math.min(n,i+1)],p3=points[Math.min(n,i+2)];
  const cr=(a,b,c,d)=>0.5*((2*b)+(-a+c)*f+(2*a-5*b+4*c-d)*f*f+(-a+3*b-3*c+d)*f*f*f);
  return [cr(p0[0],p1[0],p2[0],p3[0]),cr(p0[1],p1[1],p2[1],p3[1])];
}
// 参数化瓣轮廓:u in[-1,1] -> rim点(局部:根在原点,瓣向+Y,宽=X)。宽度剖面sin^pow+scallop谐波+不对称。
export function rimOutline({length=1,width=0.42,pow=0.62,scallop=0.012,scallopFreq=5,asym=0.03,seed=0}={},u){
  const a=Math.abs(clamp(u,-1,1));
  const half=width*Math.pow(Math.max(0,1-a*a),pow*0.5)*(1+asym*u);
  const y=length*(1-0.34*a*a)+scallop*Math.sin(scallopFreq*Math.PI*u+seed)*(1-a*a);
  return [u*Math.max(half,width*0.55), y];
}
// 瓣面:u沿rim[-1,1],v根->缘[0,1];layer{reach,lift,inner}。返回[x,y,z],z为杯深(向观察者+)。
export function petalSurface(params={},layer={},u,v){
  const {cupDepth=0.30,cupRise=0.62,throatR=0.26,freeLo=0.51,freeHi=0.93,flute=0.02,crease=0.006,seed=0}=params;
  const reach=layer.reach??0.96, lift=layer.lift??0.2, inner=!!layer.inner;
  const rim=rimOutline(params,u), t=0.008+0.992*clamp(v,0,1);
  const x=rim[0]*t, y=rim[1]*t;
  const r=Math.hypot(x,y);                       // 物理半径门控,非v:短肩部不早翻
  const spread=r/Math.max(1e-6,reach);
  const arc=0.72*spread+0.28*t;                  // 层归一化:小层也走完剖面
  const throat=-cupDepth*0.45+cupDepth*1.1*(1-Math.exp(-5*r));
  const open=smoothstep(0,throatR,r);            // 共享喉部混合权重
  const free=smoothstep(freeLo,freeHi,spread);   // 基部共面->尖部自由释放
  const rad=clamp(r/0.99,0,1), rr=Math.pow(rad,1.27);
  const cup=-cupDepth+ (cupDepth+cupRise)*rr*rr*(3-2*rr)*0.62;
  const fl=flute*Math.sin(4.5*u+seed+t)+crease*Math.sin(19*u+2*seed)*t;
  const edge=t*(fl-0.058*Math.pow(Math.abs(u),4));
  let z;
  if(inner){
    const blade=-0.11+(0.08+lift)*arc*(1.57-0.57*arc)+edge-0.063*Math.pow(t,5);
    z=throat+open*(blade-throat);
  }else{
    const flare=lift*(0.35+0.65*arc);
    z=cup+0.05*Math.sin(Math.PI*rad)**2+open*flare*(0.21+0.79*free)+free*(edge-0.071*Math.pow(t,5));
    z=lerp(throat,z,Math.max(open,free*0.85));
  }
  return [x,y,z];
}
// 通用sheet采样:shape(u,v)->[x,y,z],u in[-1,1],v in[0,1];中心差分法线,退化回退[0,0,1]并计数。
export function sampleSheet(shape,nx,ny,{eps=1e-3,wrapU=false}={}){
  if(!(nx>=2&&ny>=2))throw new Error('sampleSheet: nx,ny>=2');
  const pos=[],nor=[],uv=[],idx=[];let degenerate=0;
  const P=(u,v)=>shape(clamp(u,-1,1),clamp(v,0,1));
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const u=-1+2*i/(nx-1),v=j/(ny-1),p=P(u,v);pos.push(...p);uv.push(u,v);
    const pu1=P(u+eps,v),pu0=P(u-eps,v),pv1=P(u,v+eps),pv0=P(u,v-eps);
    const du=[pu1[0]-pu0[0],pu1[1]-pu0[1],pu1[2]-pu0[2]],dv=[pv1[0]-pv0[0],pv1[1]-pv0[1],pv1[2]-pv0[2]];
    let n=[du[1]*dv[2]-du[2]*dv[1],du[2]*dv[0]-du[0]*dv[2],du[0]*dv[1]-du[1]*dv[0]];
    const L=Math.hypot(...n); if(L<1e-12){n=[0,0,1];degenerate++;}else n=n.map(c=>c/L);
    nor.push(...n);
  }
  for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){const a=j*nx+i,b=a+1,c=a+nx,d=c+1;idx.push(a,c,b,b,c,d);}
  return {positions:pos,normals:nor,uvs:uv,indices:idx,vertexCount:nx*ny,triangleCount:(nx-1)*(ny-1)*2,degenerate};
}
// 多层落座:XY重心求交,选深度最接近意图者(非最前);tris=[[[x,y,z]x3],...] 返回{depth,tri,bary}|null
export function seatOnTissue(x,y,intendedDepth,tris){
  let best=null;
  for(let k=0;k<tris.length;k++){const [a,b,c]=tris[k];
    const det=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]); if(Math.abs(det)<1e-12)continue;
    const l0=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/det;
    const l1=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/det, l2=1-l0-l1;
    if(l0<-1e-9||l1<-1e-9||l2<-1e-9)continue;
    const depth=l0*a[2]+l1*b[2]+l2*c[2], err=Math.abs(depth-intendedDepth);
    if(!best||err<best.err)best={depth,tri:k,bary:[l0,l1,l2],err};
  }
  return best;
}
// 接触压平:h>=0相对高度 -> h^2/(h+eps);h=0贴合且导数0,大h恢复原高。落瓣/落叶/落果共用。
export const contactFlatten=(h,eps=0.029)=>{if(!(eps>0))throw new Error('contactFlatten eps>0');const x=Math.max(0,h);return x*x/(x+eps);};
// 黄金角螺旋排布(萼片/芽鳞/花药簇):返回[{angle,radius,layer}]
export function goldenSpiral(count,{step=2.399963,r0=0.1,r1=0.3}={}){
  return Array.from({length:count},(_,i)=>({angle:i*step,radius:lerp(r0,r1,count<=1?0:i/(count-1)),layer:i}));
}
