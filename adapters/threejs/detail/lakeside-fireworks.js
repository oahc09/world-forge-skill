// detail/lakeside-fireworks @approx PARTIAL — see
// spec/lakeside-fireworks-mechanisms.md. Site body is a JS shell
// (title + wave-field loading text only, 2026-12-24); these are
// original genre audits from the title, not a reproduction and
// not claims about the site's features. Constants are tuned bands.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp01=x=>Math.min(1,Math.max(0,x));

// 1. Pixel spark step: positions snap to the pixel grid and move
// cell to cell; no intermediate colours, no smooth AA.
export function pixelSparkStep({x,y,vx,vy,dt=1,gravity=0.02,drag=0.98}={}){
  [x,y,vx,vy,dt,gravity,drag].forEach((v,i)=>fin(v,'spark'+i));
  if(dt<0||drag<0||drag>1)bad('spark range');
  const nvx=vx*drag,nvy=(vy+gravity*dt)*drag;
  return{x:Math.round(x+nvx*dt),y:Math.round(y+nvy*dt),
    vx:nvx,vy:nvy,quantized:true}}

// 2. Palette conservation: every spark/window colour in palette.
export function paletteAudit(colors,palette){
  if(!Array.isArray(colors)||!Array.isArray(palette)||!palette.length)
    bad('palette');
  const set=new Set(palette);
  const leaks=colors.filter(c=>!set.has(c));
  return{leaks,verdict:leaks.length?'off-palette':'palette-held'}}

// 3. Burst lifecycle by analytic time: launch, burst, fall,
// fade; scrub-consistent, stage from t alone.
export function burstLifecycle({t,launchAt=0,burstAt,sparkLife}={}){
  fin(t,'t');fin(launchAt,'launchAt');fin(burstAt,'burstAt');
  fin(sparkLife,'sparkLife');
  if(burstAt<launchAt||sparkLife<=0)bad('lifecycle range');
  if(t<launchAt)return{stage:'idle',brightness:0};
  if(t<burstAt)return{stage:'launch',brightness:0.8,
    progress:(t-launchAt)/Math.max(1e-9,burstAt-launchAt)};
  const age=t-burstAt;
  if(age>sparkLife)return{stage:'spent',brightness:0};
  const u=age/sparkLife;
  return{stage:u<0.25?'burst':'fall',brightness:clamp01(1-u*u),
    age01:u}}

// 4. Lake reflection: mirror about the waterline, displaced
// sideways by the wave field, stretched vertically, dimmed.
// Undisplaced mirror reads as a pasted texture.
export function lakeReflectionAudit({y,waterline,waveAmp,wavePhase,
    stretch=1.4,decay=0.55}={}){
  [y,waterline,waveAmp,wavePhase,stretch,decay]
    .forEach((v,i)=>fin(v,'refl'+i));
  if(waveAmp<0||stretch<1||decay<0||decay>=1)bad('reflection range');
  const mirrorY=waterline+(waterline-y)*stretch;
  const dx=waveAmp*Math.sin(wavePhase+(waterline-y)*0.15);
  return{mirrorY,dx,brightness:decay,
    verdict:waveAmp>0?'wave-displaced':'flat-mirror-suspect'}}

// 5. Burst light coupling: snow/roofs/lake lit by burst colour
// with distance falloff; warm window light keeps its layer.
export function townLightCoupling({distance,burstBrightness,
    windowBrightness=0.6}={}){
  fin(distance,'distance');fin(burstBrightness,'burstBrightness');
  fin(windowBrightness,'windowBrightness');
  if(distance<0||burstBrightness<0)bad('light range');
  const burst=burstBrightness/(1+distance*distance);
  return{burst,window:windowBrightness,
    windowStillReadable:windowBrightness>0.25*burst||burst<0.2}}

// 6. Town layer audit: sky/ridge/town/lake/foreground snow in
// order; window lights are semantic points, not random scatter.
export function townLayerAudit(layers){
  const want=['sky','ridge','town','lake','foreground'];
  if(!Array.isArray(layers))bad('layers');
  const missing=want.filter(w=>!layers.includes(w));
  const ordered=want.filter(w=>layers.includes(w))
    .every((w,i,arr)=>i===0||layers.indexOf(arr[i-1])<layers.indexOf(w));
  return{missing,ordered,
    verdict:missing.length?'missing-layer'
      :(ordered?'layers-ok':'layer-order-wrong')}}

// 7. Finale budget: total sparks and pixel occupancy capped;
// over budget cut sparks per shell before cutting shells.
export function finaleBudget({shells,sparksPerShell,pixelCells,
    maxSparks=20000,maxOccupancy=0.35}={}){
  fin(shells,'shells');fin(sparksPerShell,'sparksPerShell');
  fin(pixelCells,'pixelCells');
  if(shells<0||sparksPerShell<0||pixelCells<=0)bad('finale range');
  const total=shells*sparksPerShell,occ=total/pixelCells;
  const over=total>maxSparks||occ>maxOccupancy;
  return{total,occupancy:occ,over,
    suggestedSparksPerShell:over&&shells>0
      ?Math.floor(Math.min(maxSparks,maxOccupancy*pixelCells)/shells)
      :sparksPerShell,
    verdict:over?'cut-sparks-per-shell':'finale-ok'}}
