// detail/neon-river @approx PARTIAL — see spec/neon-river-mechanisms.md
// Endless bent-river accounts (original): straight layout wrapped on
// a ring and bent, analytic mist, surge front, sliding wave sheet,
// path-following fish, visibility placement, fade camera moves.
const bad=m=>{throw new RangeError(m)};
const fin=(x,n)=>{if(!Number.isFinite(x))bad(n);return x};

// The boat never moves; bank content keeps a place z0 along a repeat
// length L and is drawn wrapped. Layout is straight (x across, z
// along), then bent round a ring of radius RB=L/pi so the drawn half
// is half the ring. bend/unbend are exact inverses.
export function ringRadius(L){fin(L,'L');if(L<=0)bad('L');return L/Math.PI}
export function wrapZ(z0,scroll,L){
  fin(z0,'z0');fin(scroll,'scroll');fin(L,'L');if(L<=0)bad('L');
  return ((z0+scroll+L/2)%L+L)%L-L/2;
}
export function bend(p,L){
  const RB=ringRadius(L),r=RB+p.x,a=-p.z/RB;
  return {x:r*Math.cos(a)-RB,y:p.y,z:-r*Math.sin(a)};
}
export function unbend(w,L){
  const RB=ringRadius(L),dx=w.x+RB,r=Math.hypot(dx,w.z),a=Math.atan2(-w.z,dx);
  return {x:r-RB,y:w.y,z:-a*RB};
}
// Seam discipline: any noise/pattern sampled along z must complete
// an integer number of cycles per repeat L, or the wrap seam shows
// where content teleports (keep it in haze, and periodic anyway).
export function seamAudit({L,cyclesPerRepeat,seamDistance,hazeDistance}){
  fin(L,'L');
  const periodic=Math.abs(cyclesPerRepeat-Math.round(cyclesPerRepeat))<1e-9;
  return {periodic,seamHidden:seamDistance>=hazeDistance,
    ok:periodic&&seamDistance>=hazeDistance};
}
// Analytic mist: density decays exponentially with height, the line
// of sight is integrated in a few stretches (closed form per
// stretch), alpha=1-exp(-tau). Glow burns through better than bark:
// effective alpha scales by (1-0.55*glow). Below the waterline there
// is no mist, so the mirror image only carries what is above.
export function mistIntegral({camY,dirY,dist,base=0.05,heightScale=0.86,topY=5,segments=4,glow=0}){
  fin(camY,'camY');fin(dirY,'dirY');fin(dist,'dist');
  if(dist<=0||segments<1)bad('domain');
  let tau=0;const step=dist/segments;
  for(let i=0;i<segments;i++){
    const a=i*step,b=(i+1)*step,y0=camY+dirY*a,y1=camY+dirY*b;
    if(Math.min(y0,y1)>=topY)continue;
    const e0=Math.exp(-Math.max(y0,0)*heightScale),e1=Math.exp(-Math.max(y1,0)*heightScale);
    const dy=y1-y0;
    const avg=Math.abs(dy)<1e-6?e0:(e0-e1)/(heightScale*dy);
    tau+=base*avg*step;
  }
  const alpha=1-Math.exp(-tau);
  return {tau,alpha,effectiveAlpha:alpha*(1-0.55*Math.min(1,Math.max(0,glow)))};
}
// Surge front: an event at (z0,t0) lights the banks as a front
// running outward along z and up each tree; distance mixes along-
// river and height, gaussian falloff, exponential decay in age.
export function surge({z,y,z0,age,speed=9,heightWeight=0.9,width=60,decay=0.2,strength=1}){
  fin(z,'z');fin(age,'age');
  if(age<0||age>10)return 0;
  const d=Math.abs(z-z0)+y*heightWeight-age*speed;
  const ramp=Math.min(1,age/0.3);
  return strength*Math.exp(-d*d/width)*Math.exp(-age*decay)*ramp;
}
// Sliding wave sheet: the sheet stays with the boat, its water stays
// with the river — travel accumulates, whole cells shift astern,
// the fractional remainder offsets sampling. Drops are one budget
// shared by wave height and the glow sheet they also wake.
export function sheetShift(carry,travel,cell){
  fin(carry,'carry');fin(travel,'travel');fin(cell,'cell');
  if(cell<=0)bad('cell');
  const total=carry+travel,cells=Math.floor(total/cell);
  return {cells,frac:total-cells*cell};
}
export function dropAudit(drops,budget){
  if(!Array.isArray(drops))bad('drops');
  const live=drops.filter(d=>d.k!==0);
  return {live:live.length,overflow:Math.max(0,live.length-budget),
    glowDrops:live.filter(d=>d.r>0).length,
    silentDrops:live.filter(d=>d.r<0).length};
}
// Mirror streaks: a slope tips the mirrored ray by twice its angle;
// seen low over water, forward tilt draws lights into long upright
// streaks, sideways tilt barely moves them. Streak mix grows near.
export function mirrorShift({slopeForward,slopeSide,viewY,fovX,fovY}){
  fin(slopeForward,'sf');fin(slopeSide,'ss');
  return {du:slopeSide*2*Math.min(1,Math.max(0.06,viewY))/fovX,
    dv:Math.max(-0.22,Math.min(0.22,slopeForward*2/fovY))};
}
export function streakMix(dist){fin(dist,'dist');
  const close=Math.min(1,Math.max(0,(34-dist)/(34-3.5)));
  return 0.18+0.30*close;}
// Path-following body: the nose is steered, the body samples the
// path the nose took, by arclength behind it — a leaping fish bends
// over its arc and re-enters nose first with no spine keyframes.
export function pathFollow(path,behind){
  if(!path||path.length<2)bad('path');
  fin(behind,'behind');if(behind<0)bad('behind');
  let acc=0;
  for(let i=path.length-1;i>0;i--){
    const a=path[i],b=path[i-1],seg=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
    if(acc+seg>=behind){
      const t=seg===0?0:(behind-acc)/seg;
      return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};
    }
    acc+=seg;
  }
  return {...path[0]};
}
export function leapState({vy,g=9.81,t}){
  fin(vy,'vy');fin(t,'t');if(t<0)bad('t');
  const y=vy*t-0.5*g*t*t,vyNow=vy-g*t;
  return {y,vy:vyNow,airborne:y>0,apexT:vy/g,flightT:2*vy/g};
}
// Wing wave runs body->tip: phase lags with spanwise distance, so
// the tip trails the root; tail ribbon lies along the flown path
// (reuse pathFollow), not a simulated cloth.
export function wingPhase({span01,t,freq=1.2,lag=2.2,amp=0.5}){
  fin(span01,'span');fin(t,'t');
  if(span01<0||span01>1)bad('span');
  return amp*Math.sin(2*Math.PI*freq*t-lag*span01)*span01;
}
// Visibility placement: companions/leaps are placed where they read
// largest, outside UI rects and out of the hero light pool — search
// candidate lanes, score by projected size, reject occluded/UI.
export function placementPick(candidates,{uiRects=[],lightPool=null}={}){
  let best=null;
  for(const c of candidates){
    if(uiRects.some(r=>c.x>=r.x0&&c.x<=r.x1&&c.y>=r.y0&&c.y<=r.y1))continue;
    if(lightPool&&Math.hypot(c.x-lightPool.x,c.y-lightPool.y)<lightPool.r)continue;
    if(!best||c.size>best.size)best=c;
  }
  return best;
}
// Camera moves by short dark fade: position swaps at the midpoint
// when nothing shows, so the camera never passes through geometry.
export function fadeMove(t01){
  fin(t01,'t');if(t01<0||t01>1)bad('t');
  return {alpha:1-Math.abs(2*t01-1),swap:t01>=0.5,visible:t01!==0.5};
}
// Adaptive resolution with a floor: slow frames draw fewer pixels,
// never below the floor share; quality of the world is unchanged.
export function adaptiveScale({fps,target=54,scale=1,floor=0.62}){
  fin(fps,'fps');fin(scale,'scale');
  if(fps>=target)return Math.min(1,scale*1.02);
  return Math.max(floor,scale*0.97);
}
// Drip coupling: a thread's falling drop rings the water and rings
// a bell at the same landing event — one event, two projections,
// no separate timers to drift apart.
export function dripEvent({fallHeight,g=9.81,t0=0}){
  fin(fallHeight,'h');if(fallHeight<0)bad('h');
  const tLand=t0+Math.sqrt(2*fallHeight/g);
  return {tLand,ringAt:tLand,bellAt:tLand,coupled:true};
}
