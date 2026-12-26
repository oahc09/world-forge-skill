// detail/material-calibration @approx PARTIAL — see
// spec/material-calibration-mechanisms.md
// Six signature materials (snow/carPaint/hair/skin/metal/glass)
// dose ranges + one-hero-per-scene rule + highlight budget.
// ALL ranges are `estimated`: seeded from catalog/material-catalog
// starting values and physical common sense, NOT calibrated against
// real photographs. Pure kernel, no THREE, no rendering claim.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};

// Param keys (all dimensionless unless noted):
// roughness/metalness/clearcoat/clearcoatRoughness/sheen/
// anisotropy/transmission/sss(wrap amount 0..1, approx not BSSRDF)/
// sparkle(glint/flake density 0..1, estimated)/specularIntensity
// are 0..1-ish; ior is refractive index; env is IBL intensity
// multiplier. A null range means "not applicable to this material"
// (e.g. ior for metal: use F0 colour, not ior) — supplying it is
// a dose error, not silently ignored.
// hero = signature tier (the one material pushed to extreme);
// support = same material demoted so it stops competing.
// support lists only keys that differ from hero.
export const MATERIAL_CALIBRATION=Object.freeze({
 snow:Object.freeze({label:'雪',estimated:true,
  signature:Object.freeze({param:'sparkle',extreme:[0.6,0.9],
   note:'闪点靠微法线/glint,不是把 baseColor 拉纯白'}),
  hero:Object.freeze({roughness:[0.78,0.94],metalness:[0,0],
   clearcoat:[0,0.05],clearcoatRoughness:[0.4,0.8],
   sheen:[0.25,0.55],anisotropy:[0,0.1],transmission:[0,0.08],
   ior:[1.29,1.33],sss:[0.35,0.65],env:[0.4,0.7],
   sparkle:[0.45,0.9],specularIntensity:[0.3,0.6]}),
  support:Object.freeze({sheen:[0.1,0.3],sss:[0.15,0.4],
   env:[0.3,0.5],sparkle:[0,0.3]})}),
 carPaint:Object.freeze({label:'车漆',estimated:true,
  signature:Object.freeze({param:'clearcoat',extreme:[0.95,1],
   note:'清漆极致须配 clearcoatRoughness<=0.08,否则是塑料壳'}),
  hero:Object.freeze({roughness:[0.18,0.32],metalness:[0.35,0.65],
   clearcoat:[0.9,1],clearcoatRoughness:[0.03,0.09],
   sheen:[0,0],anisotropy:[0,0.2],transmission:[0,0],
   ior:[1.46,1.52],sss:[0,0],env:[1.1,1.6],
   sparkle:[0.5,0.85],specularIntensity:[0.9,1]}),
  support:Object.freeze({roughness:[0.3,0.45],
   metalness:[0.1,0.4],clearcoat:[0.4,0.7],
   clearcoatRoughness:[0.1,0.25],env:[0.6,0.95],
   sparkle:[0.1,0.35]})}),
 hair:Object.freeze({label:'毛发',estimated:true,
  signature:Object.freeze({param:'anisotropy',extreme:[0.7,0.9],
   note:'各向异性高光须切线沿丝缕,方向错了是钢丝刷'}),
  hero:Object.freeze({roughness:[0.32,0.52],metalness:[0,0],
   clearcoat:[0,0.15],clearcoatRoughness:[0.3,0.6],
   sheen:[0.6,1],anisotropy:[0.55,0.9],transmission:[0,0.05],
   ior:[1.5,1.56],sss:[0.1,0.3],env:[0.55,0.9],
   sparkle:[0.2,0.5],specularIntensity:[0.5,0.85]}),
  support:Object.freeze({roughness:[0.45,0.65],sheen:[0.25,0.5],
   anisotropy:[0.2,0.5],env:[0.35,0.6],sparkle:[0,0.2]})}),
 skin:Object.freeze({label:'皮肤',estimated:true,
  signature:Object.freeze({param:'sss',extreme:[0.6,0.8],
   note:'SSS 是 wrap 近似非真 BSSRDF;transmission 开大出透光伪影'}),
  hero:Object.freeze({roughness:[0.42,0.65],metalness:[0,0],
   clearcoat:[0.05,0.25],clearcoatRoughness:[0.25,0.5],
   sheen:[0.15,0.35],anisotropy:[0,0.1],transmission:[0,0.2],
   ior:[1.38,1.42],sss:[0.45,0.8],env:[0.4,0.65],
   sparkle:[0,0.1],specularIntensity:[0.45,0.7]}),
  support:Object.freeze({roughness:[0.55,0.75],
   clearcoat:[0,0.1],sheen:[0.05,0.2],transmission:[0,0.05],
   sss:[0.2,0.45],env:[0.3,0.5]})}),
 metal:Object.freeze({label:'金属',estimated:true,
  signature:Object.freeze({param:'roughness',extreme:[0.08,0.2],
   note:'抛光极致靠低粗糙+环境反射;无环境图的金属是灰塑料'}),
  hero:Object.freeze({roughness:[0.08,0.38],metalness:[0.95,1],
   clearcoat:[0,0.1],clearcoatRoughness:[0.1,0.3],
   sheen:[0,0],anisotropy:[0,0.9],transmission:[0,0],
   ior:null,sss:[0,0],env:[1.1,1.7],
   sparkle:[0,0.3],specularIntensity:[0.9,1]}),
  support:Object.freeze({roughness:[0.35,0.6],
   anisotropy:[0,0.4],env:[0.6,1],sparkle:[0,0.1]})}),
 glass:Object.freeze({label:'玻璃',estimated:true,
  signature:Object.freeze({param:'transmission',extreme:[0.97,1],
   note:'真透射靠 transmission+thickness+ior,opacity 冒充无折射'}),
  hero:Object.freeze({roughness:[0.02,0.08],metalness:[0,0],
   clearcoat:[0.8,1],clearcoatRoughness:[0.02,0.08],
   sheen:[0,0],anisotropy:[0,0],transmission:[0.92,1],
   ior:[1.48,1.53],sss:[0,0],env:[1.3,1.9],
   sparkle:[0,0.2],specularIntensity:[0.9,1]}),
  support:Object.freeze({roughness:[0.08,0.25],
   clearcoat:[0.3,0.6],clearcoatRoughness:[0.08,0.3],
   transmission:[0.55,0.85],env:[0.7,1.1]})}),
});
export const MATERIAL_NAMES=Object.freeze(
 Object.keys(MATERIAL_CALIBRATION));

function entry(material){
 const e=MATERIAL_CALIBRATION[material];
 if(!e)bad('unknown-material:'+material);return e;}
// Merged ranges for a tier (support inherits hero, then overrides).
export function doseRanges(material,tier='hero'){
 if(tier!=='hero'&&tier!=='support')bad('tier');
 const e=entry(material);
 return tier==='hero'?{...e.hero}:{...e.hero,...e.support};}
// Midpoint dose: a starting point inside the range, not a claim
// that the midpoint looks right. Null (n/a) params are omitted.
export function suggestDose(material,tier='hero'){
 const out={};
 for(const[k,r]of Object.entries(doseRanges(material,tier)))
  if(r)out[k]=(r[0]+r[1])/2;
 return out;}
// Check supplied params against a tier. Missing params are listed
// (not failed: a scene may legitimately set a subset), supplied
// out-of-range / unknown / n/a params fail closed.
export function doseAudit(material,params,tier='hero'){
 const ranges=doseRanges(material,tier);
 if(!params||typeof params!=='object')bad('params');
 const out=[],unknown=[],notApplicable=[],missing=[];
 for(const[k,v]of Object.entries(params)){
  fin(v,k);
  if(!(k in ranges)){unknown.push(k);continue;}
  const r=ranges[k];
  if(!r){notApplicable.push(k);continue;}
  if(v<r[0]||v>r[1])out.push({param:k,value:v,range:[...r]});}
 for(const[k,r]of Object.entries(ranges))
  if(r&&!(k in params))missing.push(k);
 const pass=!out.length&&!unknown.length&&!notApplicable.length;
 return{pass,material,tier,estimated:true,
  verdict:pass?'dose-in-range':'dose-out-of-range',
  out,unknown,notApplicable,missing};}
// Signature-material rule: exactly one hero per scene/case, every
// other material demoted to support, and the hero's signature
// param actually pushed into its extreme sub-range (declaring
// hero without the extreme dose is a label, not a signature).
// entries: [{id,material,tier,params}]
export function signatureAudit(entries){
 if(!Array.isArray(entries)||!entries.length)bad('entries');
 const heroes=entries.filter(e=>e.tier==='hero');
 if(heroes.length!==1)return{pass:false,
  verdict:heroes.length?'multiple-heroes':'no-hero',
  heroes:heroes.map(e=>e.id)};
 const problems=[];
 for(const e of entries){
  const a=doseAudit(e.material,e.params,e.tier);
  if(!a.pass)problems.push({id:e.id,material:e.material,
   tier:e.tier,out:a.out,unknown:a.unknown,
   notApplicable:a.notApplicable});}
 if(problems.length)return{pass:false,
  verdict:'dose-out-of-range',problems};
 const h=heroes[0],sig=entry(h.material).signature;
 const v=h.params[sig.param];
 if(!Number.isFinite(v)||v<sig.extreme[0]||v>sig.extreme[1])
  return{pass:false,verdict:'hero-not-extreme',hero:h.id,
   material:h.material,param:sig.param,value:v??null,
   extreme:[...sig.extreme]};
 return{pass:true,verdict:'signature-ok',hero:h.id,
  material:h.material,param:sig.param,value:v,
  support:entries.filter(e=>e!==h).map(e=>e.id)};}
// Rec.709 luma from packed RGBA bytes (alpha ignored).
export function luminanceFromRGBA(rgba){
 if(!rgba||rgba.length%4)bad('rgba');
 const out=new Float64Array(rgba.length/4);
 for(let i=0;i<out.length;i++)
  out[i]=(0.2126*rgba[4*i]+0.7152*rgba[4*i+1]
   +0.0722*rgba[4*i+2])/255;
 return out;}
// Highlight budget: the brightest topFraction (default 1%) of
// pixels must belong to the subject — their centroid inside the
// subject box AND at least half of them inside it (a centroid can
// land in-box by accident when highlights scatter symmetrically).
// luminance: flat array length width*height, finite, >=0.
// subjectBox: {x0,y0,x1,y1} normalized 0..1, x0<x1, y0<y1.
// Ties at the threshold break by pixel index (deterministic).
export function highlightBudget({luminance,width,height,
 subjectBox,topFraction=0.01}){
 if(!Number.isInteger(width)||width<1
  ||!Number.isInteger(height)||height<1)bad('size');
 if(!luminance||luminance.length!==width*height)bad('luminance');
 if(!(topFraction>0&&topFraction<=1))bad('topFraction');
 const b=subjectBox;
 if(!b||![b.x0,b.y0,b.x1,b.y1].every(Number.isFinite)
  ||b.x0<0||b.y0<0||b.x1>1||b.y1>1||b.x0>=b.x1||b.y0>=b.y1)
  bad('subjectBox');
 const n=width*height,idx=new Array(n);
 for(let i=0;i<n;i++){const v=luminance[i];
  if(!Number.isFinite(v)||v<0)bad('luminance-value');idx[i]=i;}
 idx.sort((a,c)=>luminance[c]-luminance[a]||a-c);
 const count=Math.max(1,Math.ceil(n*topFraction));
 let sx=0,sy=0,inside=0;
 for(let k=0;k<count;k++){const i=idx[k];
  const x=((i%width)+0.5)/width,y=(Math.floor(i/width)+0.5)/height;
  sx+=x;sy+=y;
  if(x>=b.x0&&x<=b.x1&&y>=b.y0&&y<=b.y1)inside++;}
 const centroid={x:sx/count,y:sy/count};
 const centroidIn=centroid.x>=b.x0&&centroid.x<=b.x1
  &&centroid.y>=b.y0&&centroid.y<=b.y1;
 const shareInside=inside/count;
 const pass=centroidIn&&shareInside>=0.5;
 return{pass,centroid,centroidIn,shareInside,count,
  threshold:luminance[idx[count-1]],
  verdict:pass?'highlight-on-subject'
   :centroidIn?'highlight-scattered':'highlight-off-subject'};}
