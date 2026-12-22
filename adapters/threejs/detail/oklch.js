// detail/oklch @exact OKLCH色板定义/色相直方图/CVD模拟/保留色/强调色漂移
// 病灶:HSL门量不均匀的量、color script缺失、色盲零覆盖、ACES漂移无量测。
// 原理:Oklab感知均匀(Ottosson 2020);Machado2009 CVD矩阵(线性RGB);
// 保留色禁用至释放事件(Pixar color script)。起始带 tuned,见 spec/color-and-light.md §14。
//
// 细化(2026-12-22 深挖):原理/边界/失败模式——
// · 无彩色相无定义:白/灰旧版 h=89.9(系数残差 atan2),下游按 h
//   分簇会把中性色误读成黄绿。C<5e-4 时 h 归 0 并以 C 判有彩。
// · CVD 距离旧式 hypot(ΔL,ΔC) 丢色相:同 L/C 异色相距离读 0,
//   蓝-橙对 protan 实测 LC 距 0.171 vs Oklab 欧氏 0.382——旧式
//   系统性低估可分辨性(误杀好配色)。改 Oklab (L,a,b) 欧氏距离,
//   阈值 0.08 tuned 不变;redundant 通道须枚举,任意字符串旧版放行。
// · 保留色色相带跨 0°(红带 [350,20])旧版 h>=350&&h<=20 恒假,
//   泄漏全漏检。改环绕判定;share 按帧总和归一(计数/分数皆可)。
// · 直方图 share 未归一时 neutralShare 可读 2.0;空/全中性 effHues
//   旧版读 1(像单色相主导)改 0。强调色漂移跳过低 C 样本
//   (近中性色相是噪声,旧版 C=0.01 样本读出 170° 假漂移)。
// · 补逆变换 oklchToSrgb+等 L/h 降 C 色域映射(spec §14 定义语言
//   要求,旧版只有正变换,色板 declare 无法落像素)。往返误差
//   ≤1/255 量级;色域外返回 inGamut=false 不静默 clamp 造假色。
// · CVD 矩阵行和=1 故白/灰/黑恒等(探针已验);模拟是 severity1.0
//   二色视近似,异常三色视(轻度)距离只会更大——门按最重档判,
//   真人验证仍 UNVERIFIED。
const finite=(v,name)=>{if(!Number.isFinite(v))throw new TypeError(`${name} must be finite, got ${v}`);return v;};
const lin=c=>{c/=255;return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;};
const enc=v=>{v=Math.min(1,Math.max(0,v));
  return Math.round(255*(v<=0.0031308?12.92*v:1.055*v**(1/2.4)-0.055));};
export function srgbToOklch(r,g,b){
  finite(r,'r');finite(g,'g');finite(b,'b');
  const cl=v=>Math.min(255,Math.max(0,v));
  const R=lin(cl(r)),G=lin(cl(g)),B=lin(cl(b));
  const l=0.4122214708*R+0.5363325363*G+0.0514459929*B;
  const m=0.2119034982*R+0.6806995451*G+0.1073969566*B;
  const s=0.0883024619*R+0.2817188376*G+0.6299787005*B;
  const l_=Math.cbrt(l),m_=Math.cbrt(m),s_=Math.cbrt(s);
  const L=0.2104542553*l_+0.7936177850*m_-0.0040720468*s_;
  const a=1.9779984951*l_-2.4285922050*m_+0.4505937099*s_;
  const bb=0.0259040371*l_+0.7827717662*m_-0.8086757660*s_;
  const C=Math.hypot(a,bb);let h=Math.atan2(bb,a)*180/Math.PI;if(h<0)h+=360;
  if(C<5e-4)h=0; // 无彩色相无定义,归 0 防下游误分簇
  return{L:+L.toFixed(4),C:+C.toFixed(4),h:+h.toFixed(1)};
}
// 逆变换:OKLCH→sRGB。色域外不 clamp 冒充:inGamut=false 且 rgb 为
// clamp 后近似,调用方须走 oklchGamutClamp 等 L/h 降 C。
export function oklchToSrgb(L,C,h){
  finite(L,'L');finite(C,'C');finite(h,'h');
  // C<0 等价色相+180°,小 |C| 时 inGamut 仍 true 静默换色;色度定义域 C>=0
  if(C<0)throw new RangeError(`C must be >=0, got ${C}`);
  const a=C*Math.cos(h*Math.PI/180),b=C*Math.sin(h*Math.PI/180);
  const l_=L+0.3963377774*a+0.2158037573*b;
  const m_=L-0.1055613458*a-0.0638541728*b;
  const s_=L-0.0894841775*a-1.2914855480*b;
  const l=l_**3,m=m_**3,s=s_**3;
  const R=+4.0767416621*l-3.3077115913*m+0.2309699292*s;
  const G=-1.2684380046*l+2.6097574011*m-0.3413193965*s;
  const B=-0.0041960863*l-0.7034186147*m+1.7076147010*s;
  const inGamut=[R,G,B].every(v=>v>=-2e-3&&v<=1+2e-3);
  return{rgb:[enc(R),enc(G),enc(B)],inGamut,linear:[R,G,B]};
}
// 色域映射:等 L/h 二分降 C 至入域(spec §14),保明度与色相牺牲彩度。
export function oklchGamutClamp(L,C,h){
  // L∉[0,1] 降 C 无解:旧版回 clamped:true+inGamut:false,调用方易误信已入域
  finite(L,'L');if(L<0||L>1)throw new RangeError(`L must be in [0,1] for gamut clamp, got ${L}`);
  const first=oklchToSrgb(L,C,h);
  if(first.inGamut)return{L,C,h,...first,clamped:false};
  let lo=0,hi=C;
  for(let i=0;i<24;i++){const mid=(lo+hi)/2;
    if(oklchToSrgb(L,mid,h).inGamut)lo=mid;else hi=mid;}
  return{L,C:+lo.toFixed(4),h,...oklchToSrgb(L,lo,h),clamped:true};
}
// pixels: [{r,g,b,share}] → 色相直方图(权重=面积×C,有彩C>0.03 tuned)
// share 按总和归一(分数/像素计数皆可);空/全中性 effHues=0。
export function hueHistogram(pixels=[]){
  const bins=new Array(24).fill(0);let chromatic=0,neutral=0,sx=0,sy=0,total=0;
  for(const p of pixels){const sh=p.share??1;
    finite(sh,'share');if(sh<0)throw new RangeError(`share must be >=0, got ${sh}`);
    total+=sh;const o=srgbToOklch(p.r,p.g,p.b);
    if(o.C<=0.03){neutral+=sh;continue;}
    const w=sh*o.C;chromatic+=sh;bins[Math.floor(o.h/15)%24]+=w;
    sx+=w*Math.cos(o.h*Math.PI/180);sy+=w*Math.sin(o.h*Math.PI/180);}
  const tot=bins.reduce((a,b)=>a+b,0);
  const ps=tot?bins.map(x=>x/tot).filter(x=>x>0):[];
  const effHues=ps.length?Math.exp(-ps.reduce((a,p)=>a+p*Math.log(p),0)):0;
  return{topCluster:tot?+(Math.max(...bins)/tot).toFixed(3):0,
    effHues:+effHues.toFixed(2),
    R:tot?+(Math.hypot(sx,sy)/tot).toFixed(3):0,
    neutralShare:total?+(neutral/total).toFixed(3):0,
    chromaticShare:total?+(chromatic/total).toFixed(3):0};
}
const CVD={ // Machado et al.2009 severity1.0,线性RGB(derived定义值)
  protan:[0.152286,1.052583,-0.204868,0.114503,0.786281,0.099216,-0.003882,-0.048116,1.051998],
  deutan:[0.367322,0.860646,-0.227968,0.280085,0.672501,0.047413,-0.011820,0.042940,0.968881],
  tritan:[1.255528,-0.076749,-0.178779,-0.078411,0.930809,0.147602,0.004733,0.691367,0.303900]};
export function cvdSimulate(r,g,b,type='deutan'){
  const m=CVD[type];
  if(!m)throw new RangeError(`unknown CVD type ${type} (protan|deutan|tritan)`);
  finite(r,'r');finite(g,'g');finite(b,'b');
  const cl=v=>Math.min(255,Math.max(0,v)); // 与 srgbToOklch 同口径钳制,旧版 9999 线性爆炸后 enc 钳成貌似合理色
  const[R,G,B]=[lin(cl(r)),lin(cl(g)),lin(cl(b))];
  return[enc(m[0]*R+m[1]*G+m[2]*B),enc(m[3]*R+m[4]*G+m[5]*B),enc(m[6]*R+m[7]*G+m[8]*B)];
}
export const REDUNDANT_CHANNELS=['shape','icon','label','position','lightness'];
export function cvdPairVerdict(a,b,{redundant=null}={}){ // a,b=[r,g,b]
  if(!REDUNDANT_CHANNELS.includes(redundant))
    return{verdict:'FAIL',reason:'color-only-encoding'};
  const rgbOk=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
  if(!rgbOk(a)||!rgbOk(b))return{verdict:'FAIL',reason:'invalid-rgb'}; // verdict 核不抛错
  const out={};
  const lab=o=>[o.L,o.C*Math.cos(o.h*Math.PI/180),o.C*Math.sin(o.h*Math.PI/180)];
  for(const t of['protan','deutan','tritan']){
    const A=lab(srgbToOklch(...cvdSimulate(...a,t)));
    const B=lab(srgbToOklch(...cvdSimulate(...b,t)));
    out[t]=+Math.hypot(A[0]-B[0],A[1]-B[1],A[2]-B[2]).toFixed(3);} // Oklab 欧氏,含色相
  const min=Math.min(...Object.values(out));
  return{dist:out,min,verdict:min>=0.08?'OK':'CVD_TOO_CLOSE'}; // 阈值 tuned
}
// 保留色:释放前色相带占有彩像素<=1%(tuned),释放拍须可见。
// hueBand 可跨 0°(如红带 [350,20]);share 按帧总和归一。
export function reservedVerdict(frames=[],{hueBand,releaseIdx}={}){
  if(!Array.isArray(hueBand)||hueBand.length!==2||!hueBand.every(Number.isFinite))
    return{verdict:'DEGENERATE',reason:'hueBand [lo,hi] required'};
  // releaseIdx 越界旧版把释放帧算进 leak(假 RESERVED_LEAK)或漏检;契约错判 DEGENERATE
  if(!Array.isArray(frames)||!Number.isInteger(releaseIdx)
    ||releaseIdx<0||releaseIdx>=frames.length)
    return{verdict:'DEGENERATE',reason:'releaseIdx must index frames'};
  if(frames.some(f=>!Array.isArray(f)||f.some(p=>!(Number.isFinite(p?.share??0)&&(p.share??0)>=0))))
    return{verdict:'DEGENERATE',reason:'share must be finite >=0'}; // 负 share 旧版稀释 leak
  const inBand=h=>hueBand[0]<=hueBand[1]
    ?h>=hueBand[0]&&h<=hueBand[1]
    :h>=hueBand[0]||h<=hueBand[1]; // 环绕带
  const share=f=>{const total=f.reduce((s,p)=>s+(p.share??0),0);
    if(!(total>0))return 0;
    return f.filter(p=>{const o=srgbToOklch(p.r,p.g,p.b);
      return o.C>0.03&&inBand(o.h);}).reduce((s,p)=>s+(p.share??0),0)/total;};
  const before=frames.slice(0,releaseIdx).map(share),at=frames[releaseIdx]?share(frames[releaseIdx]):0;
  const leak=Math.max(0,...before);
  return{leak:+leak.toFixed(3),release:+at.toFixed(3),
    verdict:leak>0.01?'RESERVED_LEAK':at<0.02?'RELEASE_INVISIBLE':'OK'};
}
export function accentDrift(samples=[]){ // [{ev,h,C}] 曝光爬坡色相漂移
  // 低 C 样本色相是噪声,跳过;C 缺省视为有彩(向后兼容旧 declare)
  let chroma=samples.filter(s=>s.C==null||s.C>0.03);
  if(chroma.length<2)return{verdict:'TOO_FEW'};
  // 基准须最低曝光样本:全样本带有限 ev 时按 ev 排序,旧版取数组首元
  // (乱序 declare 时漂移基准错位,量级可差一个色相带)
  if(chroma.every(s=>Number.isFinite(s.ev)))chroma=[...chroma].sort((a,b)=>a.ev-b.ev);
  for(const s of chroma)finite(s.h,'h');
  const h0=chroma[0].h;let maxDh=0;
  for(const s of chroma){let d=Math.abs(s.h-h0)%360;if(d>180)d=360-d;maxDh=Math.max(maxDh,d);}
  return{maxDh:+maxDh.toFixed(1),verdict:maxDh<=12?'OK':'HUE_DRIFT'}; // 12° tuned
}
