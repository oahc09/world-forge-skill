// detail/foods @approx PARTIAL — see spec/foods-mechanisms.md
// Original audits distilled from maxliebscher/FoodsJS README+docs/api.md
// (MIT, read-only text, no code copied, 2026-12-24). Dish/table counts and
// frame times are author-stated, not constants. Appearance model only:
// never food-safety advice. Thresholds are tuned starting bands.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const clamp01=x=>clamp(x,0,1);

// 1. Plan/build split: plan is plain JSON (kind/seed/left/state), safe to
// store/send; build consumes it. left = share still on plate .1..1 for
// cuttable dishes; invalid input throws, never silently clamps.
export function planAudit(plan={}){
  const{kind,seed=0,left=1,cuttable=true}=plan;
  if(typeof kind!=='string'||!kind)bad('kind');
  fin(seed,'seed');fin(left,'left');
  if(left<0.1||left>1)bad('left range');
  return{kind,seed,left,cut:left<1,
    verdict:!cuttable&&left<1?'not-cuttable':'ok',
    serializable:true}}
// 2. Anachronism gate: dish/ingredient earliest year per region; a dish on
// a table before its ingredients arrive in that region fails (potato off
// medieval tables, tomato Naples later than Mexico). No region = home.
export function fitsYear({dishYear,tableYear,arrivals=[],region=null}={}){
  fin(dishYear,'dishYear');fin(tableYear,'tableYear');
  const late=arrivals.filter(a=>a.year>tableYear)
    .map(a=>a.ingredient);
  return{fits:dishYear<=tableYear&&!late.length,late,
    region:region??'home',
    verdict:dishYear>tableYear?'dish-not-invented'
      :late.length?'ingredient-not-arrived':'fits'}}
// 3. cook() absolute from raw: method+temp+minutes+thickness -> core temp,
// doneness, crust. Thick lags thin (diffusion ~thickness^2); wet methods
// (boil/steam) cap core at 100C and never brown; dry heat browns past a
// surface threshold; dough rises before it sets. Scrub-safe: pure in t.
const WET=new Set(['boil','steam']);
const METHODS=new Set(['boil','steam','bake','roast','fry','grill','smoke']);
export function cookState({method,tempC,minutes,thicknessCm=3,
    startC=20,dough=false}={}){
  if(!METHODS.has(method))bad('method');
  fin(tempC,'tempC');fin(minutes,'minutes');fin(thicknessCm,'thicknessCm');
  if(minutes<0||thicknessCm<=0)bad('cook range');
  const wet=WET.has(method);
  const env=wet?Math.min(tempC,100):tempC;
  const tau=8*thicknessCm*thicknessCm; // minutes, diffusion scale
  const core=env-(env-startC)*Math.exp(-minutes/tau);
  const doneness=clamp01((core-40)/45);
  const brown=wet?0:clamp(3*clamp01((tempC-140)/80)
    *clamp01(minutes/(tau*0.8)),0,3);
  const rise=dough?clamp01(minutes/20)*clamp01((core-25)/35)
    *(1-clamp01((core-70)/25)):0;
  return{core,doneness,brown,rise,wet,
    verdict:brown>=2.5?'charcoal':doneness>=1?'done'
      :doneness>0.3?'cooking':'raw'}}
// 4. age() absolute from serving: days+temp+humidity+covered -> wilt/rot/
// mould. Perishability is per-food rate (berries before apples, rusk and
// honey outlast all); heat/humidity accelerate, covering slows mould but
// not wilt. Absolute time scrubs backwards to fresh.
export function ageState({days,tempC=20,humidity=0.6,covered=false,
    perish=1}={}){
  fin(days,'days');fin(tempC,'tempC');fin(humidity,'humidity');
  fin(perish,'perish');
  if(days<0||humidity<0||humidity>1||perish<0)bad('age range');
  const rate=perish*Math.pow(2,(tempC-20)/10);
  const wilt=clamp01(1-Math.exp(-days*rate*0.25*(1.2-humidity)));
  const rot=clamp01(1-Math.exp(-days*rate*0.08*(0.5+humidity)));
  const mould=clamp01(1-Math.exp(-days*rate*0.12*humidity
    *(covered?0.45:1)));
  return{wilt,rot,mould,
    verdict:mould>0.6?'furry':rot>0.5?'rotten'
      :wilt>0.4?'wilting':'fresh'}}
// 5. State vector: direct control ranges enforced (0..1, brown 0..3);
// cook() returns least-finished part — reporting the average hides the
// raw centre. Per-part state, dish verdict = min doneness part.
export function stateAudit(state={}){
  const keys=['cook','mould','wilt','rot','wet','dust'];
  for(const k of keys)if(state[k]!==undefined){
    fin(state[k],k);if(state[k]<0||state[k]>1)bad(k+' range')}
  if(state.brown!==undefined){fin(state.brown,'brown');
    if(state.brown<0||state.brown>3)bad('brown range')}
  return{ok:true,keys:Object.keys(state)}}
export function leastFinished(parts){
  if(!Array.isArray(parts)||!parts.length)bad('parts');
  return parts.reduce((a,b)=>b.doneness<a.doneness?b:a)}
// 6. Pantry: shared material/noise/part-state pool, capacity in parts;
// one draw per dish (+1 with glass); state changes write a small texture,
// geometry never rebuilds — but rise/shrivel moves silhouette, so a static
// shadow map must be told needsUpdate. Host owns renderer/camera/clock.
export function pantryAudit({capacity=1024,used=0,dishes=[]}={}){
  fin(capacity,'capacity');fin(used,'used');
  if(used>capacity)bad('capacity exceeded');
  const draws=dishes.reduce((s,d)=>s+(d.glass?2:1),0);
  return{capacity,used,free:capacity-used,draws,
    geometryRebuild:false,shadowNeedsUpdate:true,
    hostOwns:['renderer','camera','clock'],startsLoop:false}}
// 7. Hang/stand placement: hanging stores carry loop height above origin;
// nail placement = nailY - hangs. Table items are tuples
// [kind,x,z,turn,left,y]; rooms/tabletops are showcase, not package.
export function hangPlacement({nailY,hangs}={}){
  fin(nailY,'nailY');fin(hangs,'hangs');
  if(hangs<0)bad('hangs');
  return{groupY:nailY-hangs,loopAtNail:true}}
export function tableItemAudit(item){
  if(!Array.isArray(item)||item.length!==6)bad('item tuple');
  const[kind,x,z,turn,left,y]=item;
  if(typeof kind!=='string'||!kind)bad('kind');
  [x,z,turn,left,y].forEach((v,i)=>fin(v,'item'+i));
  if(left<0.1||left>1)bad('left range');
  return{kind,x,z,turn,left,y,hanging:y>0}}
// 8. Idle discipline: redraw only on change, capped rate, stop when idle;
// steam is one draw for all sources with host-set time.
export function idleAudit({changed,secondsSinceChange,capFps=30}={}){
  fin(secondsSinceChange,'secondsSinceChange');
  return{redraw:!!changed&&secondsSinceChange>=1/capFps,
    idle:!changed,steamDraws:1,steamTimeHostSet:true}}
