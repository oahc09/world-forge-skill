// detail/caustics @approx 焦散:水底/池壁光网 程序化(非光线追踪)
// 病灶:水面有反射但水底无焦散→水体假、池底平涂(koi/绿洲)。真焦散需光线追踪,
// 程序化近似:voronoi边距亮网×深度衰减×时间相位,叠加到水底材质emissive/颜色。
// 纯函数核 causticValue(u,v,t)∈[0,~1.5];shader版同公式GLSL字符串,两处同源须同步改。
const fract=x=>x-Math.floor(x);
const hash=(x,y)=>fract(Math.sin(x*127.1+y*311.7)*43758.5453);
// 周期voronoi F2-F1边距:小=焦散亮线
function vorEdge(u,v,scale,t){
  const x=u*scale,y=v*scale,xi=Math.floor(x),yi=Math.floor(y);let f1=9,f2=9;
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
    const cx=xi+i,cy=yi+j;
    const px=cx+0.5+0.42*Math.sin(t*0.7+hash(cx,cy)*6.283);
    const py=cy+0.5+0.42*Math.cos(t*0.6+hash(cy,cx)*6.283);
    const d=Math.hypot(x-px,y-py);if(d<f1){f2=f1;f1=d;}else if(d<f2)f2=d;}
  return f2-f1;}
export function causticValue(u,v,t=0,{scale=6,sharp=14}={}){
  const e1=vorEdge(u,v,scale,t),e2=vorEdge(u+0.37,v+0.61,scale*1.7,t*1.3);
  const web=Math.exp(-e1*sharp)+0.6*Math.exp(-e2*sharp*1.2);
  return Math.min(1.5,web);}
// 深度衰减:浅水强深水弱;sunAngle低角度焦散拉长(近似压u)
export const causticAt=(u,v,t,{depth=0.5,sunElev=0.7,...o}={})=>
  causticValue(u*(1.6-sunElev),v,t,o)*Math.exp(-depth*1.8)*(0.35+0.65*sunElev);
// RGBA贴图版(静态/低频更新):亮网白,供multiply/emissiveMap
export function causticRGBA(size=256,t=0,opts={}){
  const out=new Uint8ClampedArray(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const v=Math.min(1,causticAt(x/size,y/size,t,opts)),i=(y*size+x)*4;
    out[i]=v*255;out[i+1]=v*250;out[i+2]=v*235;out[i+3]=255;}
  return out;}
// shader注入:onBeforeCompile把焦散加到水底材质(世界坐标采样,免UV)
export const CAUSTIC_GLSL=`
uniform float uCausticT;uniform float uCausticAmp;varying vec3 vCausticW;
float causticHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float causticEdge(vec2 uv,float scale,float t){
  vec2 g=uv*scale;vec2 id=floor(g);float f1=9.0;float f2=9.0;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 c=id+vec2(float(i),float(j));
    vec2 p=c+0.5+0.42*vec2(sin(t*0.7+causticHash(c)*6.283),cos(t*0.6+causticHash(c.yx)*6.283));
    float d=length(g-p);if(d<f1){f2=f1;f1=d;}else if(d<f2)f2=d;}
  return f2-f1;}
float causticWeb(vec2 uv,float t){
  return exp(-causticEdge(uv,6.0,t)*14.0)+0.6*exp(-causticEdge(uv+0.37,10.2,t*1.3)*16.8);}`;
export function injectCaustics(material,{amp=0.35,scale=0.22}={}){
  material.onBeforeCompile=sh=>{
    sh.uniforms.uCausticT={value:0};sh.uniforms.uCausticAmp={value:amp};
    material.userData.causticShader=sh;
    sh.vertexShader='varying vec3 vCausticW;\n'+sh.vertexShader.replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n vCausticW=(modelMatrix*vec4(transformed,1.0)).xyz;');
    sh.fragmentShader=('uniform float uCausticT;uniform float uCausticAmp;varying vec3 vCausticW;\n'+
      CAUSTIC_GLSL.split('\n').slice(2).join('\n')+'\n'+sh.fragmentShader).replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       totalEmissiveRadiance+=vec3(1.0,0.98,0.92)*causticWeb(vCausticW.xz*${scale},uCausticT)*uCausticAmp;`);};
  material.needsUpdate=true;return material;}
export const setCausticTime=(material,t)=>{
  const sh=material.userData.causticShader;if(sh)sh.uniforms.uCausticT.value=t;};
