// detail/cel-fx @approx PARTIAL — see spec/koukani-fx-mechanisms.md
// Anime cel FX accounts (original): a frame is a pure function of
// (recipe, frame index); drawings, holds and cuts are bookkeeping.
const bad=(m)=>{throw new RangeError(m)};
function fin(x,n){if(!Number.isFinite(x))bad(n+' must be finite');return x}
const clamp01=x=>Math.min(1,Math.max(0,x));

// コマ打ち hold schedule: fixed step (1/2/3コマ), or tsume — drawings
// start on ones, relax to twos, then threes as the action settles.
// Returns the drawing index shown at frame f. Loop types hold on twos.
export function holdDrawing(f,{step=0,dur,loop=false}={}){
  fin(f,'frame');fin(dur,'dur');
  if(!Number.isInteger(f)||f<0||!Number.isInteger(dur)||dur<2)bad('domain');
  if(step){if(![1,2,3].includes(step))bad('step');return f-f%step}
  if(loop)return f-f%2;
  const a=Math.min(6,Math.round(dur*.16)),b=a+2*Math.round(dur*.22);
  return f<a?f:f<b?a+((f-a)>>1)*2:b+Math.floor((f-b)/3)*3;
}
// Distinct drawings in order, with how long each is held. This is the
// sprite-sheet / timesheet account: export drawings, not frames.
export function drawingPlan(dur,opts={}){
  fin(dur,'dur');if(!Number.isInteger(dur)||dur<1)bad('domain');
  const out=[];
  for(let f=0;f<dur;f++){const d=holdDrawing(f,{...opts,dur});
    if(out.length&&out[out.length-1].drawing===d)out[out.length-1].hold++;
    else out.push({drawing:d,start:f,hold:1});}
  return out;
}
// Onion skin neighbours are neighbouring *drawings*, skipping held
// duplicates — skinning f-1/f+1 frames shows the same picture twice.
export function onionNeighbours(f,dur,opts={}){
  const plan=drawingPlan(dur,opts),d=holdDrawing(f,{...opts,dur});
  const i=plan.findIndex(p=>p.drawing===d);
  return{prev:i>0?plan[i-1].drawing:null,next:i<plan.length-1?plan[i+1].drawing:null};
}

// Time warp modes over normalised t: standard / hold-then-release /
// burst-then-linger / reverse (suck-in) / there-and-back / stutter.
// Warp is applied after hold quantisation, never before.
export function timeWarp(t,mode=0){
  fin(t,'t');t=clamp01(t);
  switch(mode){
    case 0:return t;
    case 1:return t<.35?t/.35*.045:.045+.955*(t-.35)/.65;
    case 2:return Math.pow(t,.6);
    case 3:return 1-t;
    case 4:return .8*(1-Math.abs(2*t-1));
    case 5:return clamp01(Math.floor(t*7)/6.2);
    default:bad('mode');
  }
}
// Impact frame: anchored to the strongest event time (hit), found by
// inverting the warp — not placed by eye. 2 frames inverted, 2 frames
// half, then decaying shake. Loop/transition types get no impact.
export function impactAt(frame,{dur,hit=.02,mode=0,loop=false}={}){
  fin(frame,'frame');fin(dur,'dur');fin(hit,'hit');
  if(dur<2||hit<0||hit>1)bad('domain');
  if(loop)return{phase:0,shakeAmp:0,hitFrame:-1};
  let at=0;
  while(at<dur-1&&(mode===3?timeWarp(at/(dur-1),3)>hit+.12
    :timeWarp(at/(dur-1),mode)<hit))at++;
  const d=frame-at;
  if(d>=0&&d<4)return{phase:d<2?1:2,shakeAmp:0,hitFrame:at};
  if(d>=4&&d<14)return{phase:0,shakeAmp:.02*(1-(d-4)/10),hitFrame:at};
  return{phase:0,shakeAmp:0,hitFrame:at};
}

// Motion algebra: one motion = entrance x path x ending, orthogonal
// axes. Each type ranks its affine entrances/paths first, then the
// full pool follows — affinity is ordering, not restriction.
export function rankedPool(affine,all){
  if(!Array.isArray(affine)||!Array.isArray(all))bad('pool');
  const seen=new Set(affine);
  return[...affine,...all.filter(k=>!seen.has(k))];
}
// Candidate count quotes entrance x path only; endings differ too
// little to count as distinct motions. Honest denominator.
export function motionCount(sizes){
  if(!Array.isArray(sizes)||sizes.length!==3)bad('sizes');
  sizes.forEach(s=>{if(!Number.isInteger(s)||s<1)bad('sizes')});
  return sizes[0]*sizes[1];
}
// Pick n candidates maximising axis non-overlap (seeded, reproducible):
// shuffled entrance order, path order rotated by full cycles so pairs
// do not repeat until the pool forces it.
export function motionPick(sizes,n,seed=1){
  motionCount(sizes);fin(n,'n');fin(seed,'seed');
  if(!Number.isInteger(n)||n<1)bad('n');
  let s=(seed>>>0)||1;
  const rnd=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};
  const sh=m=>{const a=[...Array(m).keys()];
    for(let i=m-1;i>0;i--){const j=rnd()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
  const[a,b,c]=sizes.map(sh),o=rnd()*9|0;
  return Array.from({length:n},(_,i)=>[a[i%a.length],
    b[(i+(i/b.length|0))%b.length],c[(i+o)%c.length]]);
}
// Gacha vary discipline: axes that read as reuse of the same drawing
// (repeat count, spin, reverse warp) are never drawn fresh; motion
// difference must come from the type combination itself.
export function varyAudit(before,after){
  const reuse=[];
  if(after.multi!==before.multi&&after.multi>1)reuse.push('multi');
  if(after.spin)reuse.push('spin');
  if(after.tm===3)reuse.push('reverse');
  return{ok:reuse.length===0,reuse};
}

// Transition coverage: every pixel has an order s in [0,1] (when it is
// covered); in/out progresses cut the field with edge displacement
// bounded to [-1,1] in amp units, so progress >= 1+amp guarantees
// full cover with no gaps — the bound is the proof, not the picture.
export function coverageField(kind,x,y,asp=16/9,ang=0,ph=0){
  fin(x,'x');fin(y,'y');fin(asp,'asp');if(asp<=0)bad('asp');
  const fr=z=>z-Math.floor(z);
  if(kind<4){let[u,v]=[[1,0],[0,1],[0,-1],[.78,.62]][kind];
    const c=Math.cos(ang),s=Math.sin(ang);[u,v]=[u*c-v*s,u*s+v*c];
    return .5+.5*(x*u+y*v)/(Math.abs(u)*asp+Math.abs(v));}
  const r=Math.hypot(x,y)/Math.hypot(asp,1),a=Math.atan2(y,x);
  if(kind===4)return r;
  if(kind===5)return 1-r;
  if(kind===6)return 1-Math.abs(x)/asp;
  if(kind===7)return .45*r+.55*Math.abs(fr(a/(2*Math.PI)*3+r*1.1+ph)*2-1);
  if(kind===8)return .5+.5*Math.max(-1,Math.min(1,
    .6*Math.sin(x*3.1+1.3*Math.sin(y*2.3)+ph*6)
    +.6*Math.sin(y*3.7+1.1*Math.sin(x*1.9)+ph*10)));
  if(kind===9){const s=.5+.5*x/asp;
    return Math.floor((y*.5+.5)*4.999)%2?s:1-s;}
  bad('kind');
}
export function coverGuarantee(amp){
  fin(amp,'amp');if(amp<0)bad('amp');
  // displacement d in [-1,1]: covered iff progress - s - amp*d >= 0
  // for all s<=1,d<=1  <=>  progress >= 1+amp. Empty iff <= -amp.
  return{fullAt:1+amp,emptyAt:-amp};
}
// Hold span widened by the drawing gap so that even coarse holds
// contain a fully-covered drawing and an empty final drawing.
export function transitionSpan(holdFrac,gap){
  fin(holdFrac,'hold');fin(gap,'gap');
  if(holdFrac<0||holdFrac>1||gap<0)bad('domain');
  const w=Math.max(holdFrac,gap),t1=Math.max(.12,.42-w/2),t2=t1+w;
  return{t1,t2,end:Math.max(t2+.02,1-gap)};
}
export function coverFrames(dur,{step=2,holdFrac=.22}={}){
  fin(dur,'dur');if(!Number.isInteger(dur)||dur<2)bad('dur');
  const gap=(step||3)/(dur-1)+.001,{t1,t2}=transitionSpan(holdFrac,gap),r=[];
  for(let f=0;f<dur;f++){const t=holdDrawing(f,{step,dur})/(dur-1);
    if(t>=t1&&t<=t2)r.push(f);}
  return r.length?{first:r[0],last:r[r.length-1],cut:r[0]}:null;
}

// Cel stacking: a cel = recipe + start frame + placement + repeats.
// Loop cels grow in/out over 4 frames so stacking never pops.
export function celLocal(cel,f){
  fin(f,'frame');
  const len=cel.dur*(cel.loop?(cel.n||1):1),g=f-(cel.at||0);
  if(g<0||g>=len)return-1;
  return cel.impact&&!cel.loop?g
    :holdDrawing(g%cel.dur,{step:cel.step||0,dur:cel.dur,loop:!!cel.loop});
}
export function celGrow(cel,f,many=true){
  if(!many||!cel.loop||cel.type==='lines')return 1;
  const len=cel.dur*(cel.n||1);
  return Math.min(1,.35+((f-(cel.at||0))>>1)*.33,
    .35+(((cel.at||0)+len-1-f)>>1)*.33);
}
export function cutTotal(cels,cap=240){
  if(!Array.isArray(cels)||!cels.length)bad('cels');
  return Math.min(cap,Math.max(...cels.map(c=>(c.at||0)+c.dur*(c.loop?(c.n||1):1))));
}
// Role palettes: main / smoke-debris / flash draw from one hue family
// triple so a cut stays one colour story; smoke sorts behind main.
export function cutOrder(cels){
  if(!Array.isArray(cels))bad('cels');
  return cels.map((c,i)=>[c.role==='s'?0:1,i,c])
    .sort((a,b)=>a[0]-b[0]||a[1]-b[1]).map(a=>a[2]);
}
export function rolePalette(hue,role){
  if(!Array.isArray(hue)||hue.length!==3)bad('hue');
  const i={m:0,s:1,k:2}[role];if(i===undefined)bad('role');
  return hue[i];
}

// Palette roles: 8 slots (core/light/mid/dark/line + smoke light/mid/
// dark). Tone count collapses by aliasing slots, never by re-picking
// colours: <4 tones dark:=mid, <3 core:=light.
export function tonesCollapse(pal,n){
  if(!Array.isArray(pal)||pal.length!==8)bad('pal');
  if(![2,3,4].includes(n))bad('tones');
  const p=pal.slice();
  if(n<4){p[3]=p[2];p[7]=p[6]}
  if(n<3){p[0]=p[1];p[5]=p[6]}
  return p;
}
// Two-colour (duo) work renders in ink levels 1/0 first and colourises
// last, so shape decisions never depend on the final fg/bg pair.
export function duoLevels(ink=2){
  if(![1,2,3].includes(ink))bad('ink');
  return[0,1,2,3,9,1,2,3].map(i=>i<ink?1:0);
}

// External recipes are sanitised field by field (type/range clamped
// to defaults) before use — a shared recipe string is untrusted input.
export function recipeSanitize(o,defaults){
  if(!o||typeof o!=='object'||!defaults)bad('recipe');
  const num=(v,lo,hi,d)=>Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):d;
  return{...defaults,
    seed:Math.round(num(o.seed,1,99999,defaults.seed)),
    step:Math.round(num(o.step,0,3,0)),
    dur:Math.round(num(o.dur,8,96,defaults.dur)),
    tones:Math.round(num(o.tones,2,4,4)),
    multi:Math.round(num(o.multi,1,4,1)),
    impact:!!o.impact};
}
