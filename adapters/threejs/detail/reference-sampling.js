// detail/reference-sampling @bound 参考采样:从参考图采样色板/价值带/锚点→declare数值靶
// 病灶:看参考图凭印象配色,色值靶无来源。采样先行:色板份额/亮度带/主体bbox都从像素来。
// 输入RGBA像素数组(Uint8ClampedArray或普通数组),纯函数可node单测;不读文件不联网。
import {rgbToHsl} from './color-order.js';
import {srgbLuminance,valueBands} from './value-gradient.js';
// 色板采样:色相12桶×饱和分档直方,取份额前k桶的代表色(桶内均值)
export function samplePalette(rgba,{k=5,step=4}={}){
  const buckets=new Map();let total=0;
  for(let i=0;i+3<rgba.length;i+=4*step){
    const r=rgba[i],g=rgba[i+1],b=rgba[i+2],a=rgba[i+3];
    if(a<16)continue;total++;
    const{h,s,l}=rgbToHsl(r,g,b);
    const key=s<0.12?'neutral':String(Math.floor(h/30));
    const bk=buckets.get(key)||{n:0,r:0,g:0,b:0,h:0,s:0,l:0};
    bk.n++;bk.r+=r;bk.g+=g;bk.b+=b;bk.h+=h;bk.s+=s;bk.l+=l;buckets.set(key,bk);}
  if(!total)return{palette:[],verdict:'EMPTY'};
  const palette=[...buckets.entries()].map(([key,bk])=>({
    bucket:key,share:+(bk.n/total).toFixed(4),
    rgb:[Math.round(bk.r/bk.n),Math.round(bk.g/bk.n),Math.round(bk.b/bk.n)],
    h:+(bk.h/bk.n).toFixed(1),s:+(bk.s/bk.n).toFixed(3),l:+(bk.l/bk.n).toFixed(3)}))
    .sort((a,b)=>b.share-a.share).slice(0,k);
  return{palette,sampled:total};}
// 价值采样:亮度带份额+均值/中位,喂value-gradient三层靶
export function sampleValues(rgba,{step=4}={}){
  const vals=[];
  for(let i=0;i+3<rgba.length;i+=4*step){
    if(rgba[i+3]<16)continue;
    vals.push(srgbLuminance(rgba[i],rgba[i+1],rgba[i+2]));}
  if(!vals.length)return{verdict:'EMPTY'};
  const sorted=[...vals].sort((a,b)=>a-b);
  return{bands:valueBands(vals),
    mean:+(vals.reduce((a,b)=>a+b,0)/vals.length).toFixed(4),
    median:+sorted[Math.floor(sorted.length/2)].toFixed(4),n:vals.length};}
// 主体bbox:与边框中位背景色距>阈值的像素包围盒(归一化),喂composition-anchor
export function subjectBBox(rgba,w,h,{thresh=48,step=2}={}){
  const px=(x,y)=>{const i=(y*w+x)*4;return[rgba[i],rgba[i+1],rgba[i+2]];};
  const corners=[px(0,0),px(w-1,0),px(0,h-1),px(w-1,h-1)];
  const bg=[0,1,2].map(c=>corners.map(p=>p[c]).sort((a,b)=>a-b)[1]);
  let x0=1,y0=1,x1=0,y1=0,n=0;
  for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){
    const p=px(x,y),d=Math.hypot(p[0]-bg[0],p[1]-bg[1],p[2]-bg[2]);
    if(d>thresh){n++;x0=Math.min(x0,x/w);y0=Math.min(y0,y/h);
      x1=Math.max(x1,x/w);y1=Math.max(y1,y/h);}}
  if(!n)return{verdict:'NO_SUBJECT'};
  return{bbox:{x0:+x0.toFixed(3),y0:+y0.toFixed(3),x1:+x1.toFixed(3),y1:+y1.toFixed(3)},
    cx:+((x0+x1)/2).toFixed(3),cy:+((y0+y1)/2).toFixed(3),
    share:+((x1-x0)*(y1-y0)).toFixed(3)};}
// declare靶生成:采样结果→数值靶对象(色板份额/价值带/锚点),数字只能被check证据移动
export function declareTargets(rgba,w,h){
  const pal=samplePalette(rgba),val=sampleValues(rgba),box=subjectBBox(rgba,w,h);
  return{palette:pal.palette,valueBands:val.bands,meanLuminance:val.mean,
    anchor:box.cx!=null?{cx:box.cx,cy:box.cy,share:box.share}:null,
    source:'reference-sampling',verdict:pal.palette.length?'OK':'EMPTY'};}
