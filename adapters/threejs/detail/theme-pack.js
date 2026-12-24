// detail/theme-pack @exact PARTIAL — see spec/theme-pack-mechanisms.md
// Dual-mode theme pack delivery accounts (original): contrast matrix,
// wallpaper zones, SVG safety, declarative pet sprite sheet.
const bad=(m)=>{throw new RangeError(m)};
function lum(hex){
  if(typeof hex!=='string'||!/^#[0-9a-fA-F]{6}$/.test(hex))bad('hex '+hex);
  const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
    .map(v=>v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4);
  return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2];
}
export function contrastRatio(a,b){
  const[x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);
  return (x+0.05)/(y+0.05);
}
export const SYNTAX_TOKENS=['keyword','string','number','comment','function',
  'type','variable','property','operator','punctuation','tag','attribute',
  'constant','class','parameter','namespace','regexp','invalid'];
export function themeAudit(pack){
  const issues=[];
  for(const mode of['light','dark']){
    const m=pack?.[mode];if(!m){issues.push(mode+' missing');continue}
    for(const t of SYNTAX_TOKENS)if(!m.syntax?.[t])issues.push(`${mode} syntax ${t} missing`);
    const checks=[['body',m.body,m.background,4.5],['primary',m.primary,m.background,4.5],
      ['comment',m.syntax?.comment,m.background,3.0]];
    for(const[name,fg,bg,min]of checks){
      if(!fg||!bg){issues.push(`${mode} ${name} missing`);continue}
      const r=contrastRatio(fg,bg);
      if(r<min)issues.push(`${mode} ${name} contrast ${r.toFixed(2)}<${min}`)}}
  if(pack?.light?.background&&pack?.dark?.background&&
     lum(pack.light.background)<=lum(pack.dark.background))
    issues.push('light background not lighter than dark (simple invert?)');
  return{ok:!issues.length,issues};
}
export function wallpaperZoneAudit(elements,canvas={w:1000,h:1000}){
  const issues=[];
  for(const e of elements){
    if(e.zone==='home'&&e.y1>canvas.h*0.55)issues.push('home art intrudes below upper zone');
    if(e.zone==='chat'&&e.x0>canvas.w*0.2&&e.x1<canvas.w*0.8)
      issues.push('chat art intrudes into reading center');}
  return{ok:!issues.length,issues};
}
export function svgSafetyAudit(svg,bytes,maxBytes=512*1024){
  if(typeof svg!=='string')bad('svg text');
  const issues=[];
  if(/<script/i.test(svg))issues.push('script forbidden');
  if(/<foreignObject/i.test(svg))issues.push('foreignObject forbidden');
  if(/(?:href|src)\s*=\s*["']https?:/i.test(svg))issues.push('external URL forbidden');
  if(bytes>maxBytes)issues.push('over size budget');
  return{ok:!issues.length,issues,
    reducedMotion:/prefers-reduced-motion/.test(svg)};
}
export function petSheetAudit(p){
  const issues=[];
  if(p.w!==512||p.h!==256)issues.push('sheet must be 512x256');
  if(p.cols!==4||p.rows!==8)issues.push('grid must be 4x8');
  if(!(p.footY>=50&&p.footY<=60))issues.push('foot anchor off');
  for(const l of p.lines??[]){
    if([...l.text].length>28)issues.push('line over 28 chars');
    for(const ph of l.placeholders??[])
      if(!l.text.includes(ph))issues.push('placeholder dropped '+ph)}
  return{ok:!issues.length,issues,frames:(p.cols??0)*(p.rows??0)};
}
