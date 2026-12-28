// pbr-texture @bound 程序化PBR贴图:周期高度场→法线(Sobel)/粗糙度/腔体AO,canvas生成,THREE注入
// 病灶(2026-12-15 fresh3):bumpMap拿彩色map冒充(亮度≠高度)、零normalMap、roughness全标量→材质发平。
// 本资产:高度场是唯一事实源,三图同源派生且可平铺(wrap采样);纯函数核不依赖DOM,可node单测。
// 约定:高度h∈[0,1]数组行主序,y向下(canvas坐标);法线OpenGL约定(+Y绿通道,flipY下G=+dh/dy)。
// 哈希纪律(同 forms/kit 已修版):必须无符号右移 >>>,有符号 >> 做
// n^(n>>16) 符号扩展清最高位,输出恒 <0.5、均值 0.25(pnoise/fbm 值域
// [0,.5],下游 built/nature 曾 ×2 补偿、organic pit 阈值永不触发);
// 乘法走 Math.imul 防 float64 溢出丢低位。2026-12-17 修复后 pnoise/fbm
// 值域 [0,1) 均值 0.5,同种子纹理形态会变,旧截图/标定不可直接对照。
const hash2=(x,y,s)=>{let n=(Math.imul(x|0,374761393)+Math.imul(y|0,668265263)+Math.imul(s|0,1442695041))|0;n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967296;};
// 周期value noise:period个格子一循环→天然可平铺
export function pnoise(u,v,period,seed=0){const x=u*period,y=v*period,xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi;
  const sx=xf*xf*(3-2*xf),sy=yf*yf*(3-2*yf),w=(a,b)=>hash2(((a%period)+period)%period,((b%period)+period)%period,seed);
  return w(xi,yi)*(1-sx)*(1-sy)+w(xi+1,yi)*sx*(1-sy)+w(xi,yi+1)*(1-sx)*sy+w(xi+1,yi+1)*sx*sy;}
export function fbm(u,v,base=4,oct=4,seed=0){let a=.5,s=0,n=0;for(let i=0;i<oct;i++){s+=a*pnoise(u,v,base<<i,seed+i*7);n+=a;a*=.5;}return s/n;}
const ridged=(u,v,base,oct,seed)=>{let a=.5,s=0,n=0;for(let i=0;i<oct;i++){const r=1-Math.abs(2*pnoise(u,v,base<<i,seed+i*7)-1);s+=a*r*r;n+=a;a*=.5;}return s/n;};
// 高度预设:全部(u,v,seed)→[0,1]且周期1可平铺
export const HEIGHT={
  grain:(u,v,s=0)=>fbm(u,v,32,3,s),                                   // 沙粒/细砂
  rock:(u,v,s=0)=>Math.pow(ridged(u,v,4,5,s),1.4)*.8+fbm(u,v,48,2,s+3)*.2, // 岩面棱脊+细粒
  plaster:(u,v,s=0)=>{const p=fbm(u,v,6,4,s),pit=Math.max(0,fbm(u,v,24,2,s+9)-.68)*2.2;return Math.min(1,Math.max(0,p*.85+.1-pit));}, // 灰泥+麻点凹坑
  strands:(u,v,s=0)=>{const clump=fbm(u,v,6,2,s),strand=pnoise(u,v,96,s+1)*.55+pnoise(u*1,v,192,s+2)*.45;
    return Math.min(1,strand*.62+clump*.38);},                        // 毛流:横向高频纵向拉长(各向异性靠repeat拉伸)
  bark:(u,v,s=0)=>Math.pow(ridged(u,v,10,4,s),1.6)*.75+Math.max(0,Math.sin(v*Math.PI*2*14+fbm(u,v,4,2,s)*3))*.25, // 树皮纵脊+环纹
  ripples:(u,v,s=0)=>{const warp=fbm(u,v,3,3,s)*2.6,w=Math.sin((u*2+v*9+warp)*Math.PI*2);
    const amp=.35+.65*fbm(u,v,2,2,s+7);                                // 振幅斑块调制,防灯芯绒条纹
    return (Math.pow(w*.5+.5,1.6)*amp+.5*(1-amp))*.8+fbm(u,v,64,2,s+5)*.2;}, // 沙波纹(不对称脊)+粒
  shingle:(u,v,s=0)=>{const row=Math.floor(v*8),off=(row%2)*.5,fx=((u*6+off)%1+1)%1,fy=(v*8)%1;
    const edge=Math.min(fx,1-fx)*6;return Math.min(1,fy*.75+Math.min(1,edge)*.25+fbm(u,v,40,2,s)*.12);}, // 鱼鳞瓦/砖缝下沉
  cloth:(u,v,s=0)=>(Math.sin(u*Math.PI*2*64)*Math.sin(v*Math.PI*2*64))*.18+.5+fbm(u,v,8,3,s)*.3, // 编织经纬
};
export function heightField(size,fn,seed=0){const h=new Float32Array(size*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)h[y*size+x]=fn(x/size,y/size,seed);return h;}
// Sobel梯度(wrap)→法线RGBA;strength≈1.5-4(细节) 6-12(强凹凸)
export function normalRGBA(h,size,strength=2.5){const out=new Uint8ClampedArray(size*size*4),at=(x,y)=>h[((y+size)%size)*size+((x+size)%size)];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){const dx=(at(x+1,y-1)+2*at(x+1,y)+at(x+1,y+1)-at(x-1,y-1)-2*at(x-1,y)-at(x-1,y+1))/8;
    const dy=(at(x-1,y+1)+2*at(x,y+1)+at(x+1,y+1)-at(x-1,y-1)-2*at(x,y-1)-at(x+1,y-1))/8;
    let nx=-dx*strength,ny=dy*strength,nz=1;const il=1/Math.hypot(nx,ny,nz),i=(y*size+x)*4;
    out[i]=(nx*il*.5+.5)*255;out[i+1]=(ny*il*.5+.5)*255;out[i+2]=(nz*il*.5+.5)*255;out[i+3]=255;}return out;}
function boxBlur(h,size,r){const tmp=new Float32Array(size*size),out=new Float32Array(size*size),w=2*r+1;
  for(let y=0;y<size;y++){let acc=0;for(let x=-r;x<=r;x++)acc+=h[y*size+((x%size+size)%size)];
    for(let x=0;x<size;x++){tmp[y*size+x]=acc/w;acc+=h[y*size+((x+r+1)%size)]-h[y*size+(((x-r)%size+size)%size)];}}
  for(let x=0;x<size;x++){let acc=0;for(let y=-r;y<=r;y++)acc+=tmp[((y%size+size)%size)*size+x];
    for(let y=0;y<size;y++){out[y*size+x]=acc/w;acc+=tmp[((y+r+1)%size)*size+x]-tmp[(((y-r)%size+size)%size)*size+x];}}return out;}
// 腔体量:多半径模糊高于本点=凹陷(缝/坑/褶皱谷底)
export function cavity(h,size){const c=new Float32Array(size*size);
  for(const[r,w]of[[2,.5],[6,.3],[16,.2]]){const b=boxBlur(h,size,r);
    for(let i=0;i<c.length;i++)c[i]+=w*Math.max(0,b[i]-h[i]);}return c;}
// AO近似:凹陷处压暗(非真遮蔽,无方向性);strength 2-5
export function aoRGBA(h,size,strength=3){const c=cavity(h,size),out=new Uint8ClampedArray(size*size*4);
  for(let i=0;i<c.length;i++){const v=Math.max(0,1-c[i]*strength)*255,o=i*4;out[o]=out[o+1]=out[o+2]=v;out[o+3]=255;}return out;}
// 粗糙度:base标量×图;mode cavity-rough=凹处积尘更糙(石/墙),cavity-smooth=凹处积水更滑(湿岩/沙洼)
export function roughRGBA(h,size,{base=.9,amp=.25,mode='cavity-rough',response,seed=0}={}){const c=cavity(h,size),out=new Uint8ClampedArray(size*size*4);
  const sgn=mode==='cavity-smooth'?-1:1;
  // 低频湿斑偏向凹处,细粒磨损偏向凸处。按图宽限制最高频,两个随机流独立。
  const macro=Math.min(3,Math.max(1,size>>2)),micro=Math.min(32,Math.max(1,size>>2));
  for(let i=0;i<c.length;i++){
    let r=base+sgn*c[i]*amp*4+(h[i]-.5)*amp*.5;
    if(response){
      const u=(i%size)/size,v=Math.floor(i/size)/size;
      if(response.wetDelta)r+=response.wetDelta*
        (.6*(pnoise(u,v,macro,seed^0x574554)-.5)+Math.min(.5,c[i]*2));
      if(response.wearDelta)r+=response.wearDelta*
        (.5*(pnoise(u,v,micro,seed^0x57454152)-.5)+.6*(h[i]-.5));
    }
    const v=Math.min(1,Math.max(.05,r))*255,o=i*4;
    out[o]=out[o+1]=out[o+2]=v;out[o+3]=255;}return out;}
function tex(THREE,rgba,size,repeat){const c=document.createElement('canvas');c.width=c.height=size;
  c.getContext('2d').putImageData(new ImageData(rgba,size,size),0,0);
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;
  if(repeat)t.repeat.set(repeat[0],repeat[1]);t.anisotropy=4;return t;} // 数据图不设SRGB
// 一站式:preset名或高度函数→{normalMap,roughnessMap,aoMap};材质roughness须设1(图已含base)
export function pbrSet(THREE,{preset='rock',size=256,seed=0,strength=2.5,roughBase=.9,roughAmp=.25,roughMode,aoStrength=3,repeat,response}={}){
  const fn=typeof preset==='function'?preset:HEIGHT[preset],h=heightField(size,fn,seed);
  let mn=9,mx=-9;for(const v of h){mn=Math.min(mn,v);mx=Math.max(mx,v);} // fbm对比压缩→归一化到[0,1]
  if(mx>mn)for(let i=0;i<h.length;i++)h[i]=(h[i]-mn)/(mx-mn);
  return{normalMap:tex(THREE,normalRGBA(h,size,strength),size,repeat),
    roughnessMap:tex(THREE,roughRGBA(h,size,{base:roughBase,amp:roughAmp,mode:roughMode,response,seed}),size,repeat),
    aoMap:tex(THREE,aoRGBA(h,size,aoStrength),size,repeat)};}
export function applyPBR(mat,set,normalScale=1){mat.normalMap=set.normalMap;mat.roughnessMap=set.roughnessMap;
  mat.aoMap=set.aoMap;mat.normalScale?.set(normalScale,normalScale);mat.roughness=1;mat.bumpMap=null;mat.needsUpdate=true;return mat;}
