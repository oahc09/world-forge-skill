// detail/pattern-texture @bound 花纹贴图:锦鲤斑纹/鱼鳞/樱瓣/羽纹/龟甲 程序化RGBA
// 病灶(versus2 koi):鱼体苍白无花纹——pbr-texture只给高度三图,缺baseColor花纹层。
// 纯函数RGBA(size²×4),周期可平铺;canvas/THREE适配 patternTexture()。调色板线性近似sRGB直写。
import{pnoise,fbm}from'../systems/pbr-texture.js';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),lerp=(a,b,t)=>a+(b-a)*t;
const mix=(c1,c2,t)=>[lerp(c1[0],c2[0],t),lerp(c1[1],c2[1],t),lerp(c1[2],c2[2],t)];
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
// 花纹函数 (u,v,seed,palette)→[r,g,b] 0..255
export const PATTERN={
  // 锦鲤:白底+红斑(fbm阈值,边缘锐利带晕)+黑斑小;palette=[底,红,黑]
  koi:(u,v,s=0,p=[[245,242,235],[205,45,32],[35,32,38]])=>{
    const r=(fbm(u,v,3,4,s)-.10)/.32,k=(fbm(u,v,5,3,s+11)-.10)/.32; // fbm实测[.10,.42]归一
    let c=mix(p[0],p[1],smooth(.52,.56,r));               // 红斑:窄过渡=斑纹边缘可读
    c=mix(c,p[2],smooth(.80,.84,k)*.92);                  // 黑斑更稀
    const shade=.92+.08*fbm(u,v,24,2,s+5);return c.map(x=>x*shade);},
  // 鱼鳞:错行半圆鳞,鳞缘暗线+中心高光;palette=[鳞,缘]
  scales:(u,v,s=0,p=[[215,180,120],[120,90,55]])=>{
    const row=Math.floor(v*10),fx=((u*10+(row%2)*.5)%1+1)%1,fy=(v*10)%1;
    const d=Math.hypot(fx-.5,(fy-.15)*1.15),edge=smooth(.42,.5,d),hi=smooth(.35,.05,d);
    let c=mix(p[0],p[1],edge);return c.map(x=>x*(.82+.3*hi));},
  // 樱瓣簇:粉底+瓣形亮斑+深粉芯;palette=[底,瓣,芯]
  sakura:(u,v,s=0,p=[[232,170,185],[250,220,228],[205,110,140]])=>{
    const n=(fbm(u,v,8,3,s)-.10)/.32,core=(fbm(u,v,16,2,s+4)-.10)/.32;
    let c=mix(p[0],p[1],smooth(.45,.65,n));c=mix(c,p[2],smooth(.66,.74,core)*.7);
    return c.map(x=>x*(.9+.1*pnoise(u,v,48,s+2)));},
  // 羽纹:羽枝斜纹(barb)+羽轴亮线;palette=[羽,纹]
  feather:(u,v,s=0,p=[[240,238,232],[175,172,165]])=>{
    const barb=Math.abs(((u*2+v*28+fbm(u,v,4,2,s)*.6)%1+1)%1-.5)*2;
    const shaft=smooth(.06,.01,Math.abs(u-.5));
    let c=mix(p[0],p[1],smooth(.75,.95,barb)*.55);return c.map(x=>x*(.94+.1*shaft));},
  // 龟甲/石板多边形缝:voronoi近似(周期格点距离差)
  crackle:(u,v,s=0,p=[[190,175,150],[105,95,80]])=>{
    const N=6;let d1=9,d2=9;
    for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
      const cx=Math.floor(u*N)+i,cy=Math.floor(v*N)+j;
      const px=(cx+pnoise(cx/N,cy/N,1,s))/N,py=(cy+pnoise(cx/N,cy/N,1,s+7))/N;
      const d=Math.hypot(u-px,v-py);if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}
    const seam=smooth(.012,.004,d2-d1);let c=mix(p[0],p[1],seam);
    return c.map(x=>x*(.9+.1*fbm(u,v,20,2,s+3)));},
};
export function patternRGBA(kind,size=256,seed=0,palette){
  const fn=typeof kind==='function'?kind:PATTERN[kind];if(!fn)throw new Error('unknown pattern '+kind);
  const out=new Uint8ClampedArray(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const c=fn(x/size,y/size,seed,palette),i=(y*size+x)*4;
    out[i]=c[0];out[i+1]=c[1];out[i+2]=c[2];out[i+3]=255;}
  return out;}
// THREE适配:baseColor须SRGB;与pbrSet同repeat对齐
export function patternTexture(THREE,kind,{size=256,seed=0,palette,repeat}={}){
  const c=document.createElement('canvas');c.width=c.height=size;
  c.getContext('2d').putImageData(new ImageData(patternRGBA(kind,size,seed,palette),size,size),0,0);
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;
  if(repeat)t.repeat.set(repeat[0],repeat[1]);return t;}
