// detail/tactile-patch @approx PARTIAL — see spec/one-square-metre-mechanisms.md
// Gesture-driven one-square-metre diorama accounts (original).
// Same patch, three seasons: the hand is the weather.
const bad=(m)=>{throw new RangeError(m)};
function fin(x,n){if(!Number.isFinite(x))bad(n+' must be finite');return x}
const clamp01=x=>Math.min(1,Math.max(0,x));

// Sweep gust: pointer speed bends grass, falloff by distance, ripple
// arrives later further away (delay = dist / waveSpeed), not all at once.
export function gustBend(pointerSpeed,dist,radius=0.35,waveSpeed=1.2){
  fin(pointerSpeed,'speed');fin(dist,'dist');fin(radius,'radius');fin(waveSpeed,'wave');
  if(pointerSpeed<0||dist<0||radius<=0||waveSpeed<=0)bad('domain');
  const fall=dist>=radius?0:(1-dist/radius)**2;
  return{bend:clamp01(pointerSpeed*fall),delaySec:dist/waveSpeed,falloff:fall};
}

// Cloth tug: grab displacement is absorbed by pinned top edge; strain
// peaks at pins, release springs back with overshoot damped by fabric.
export function clothTug(grabDisp,distToPin,clothLen,stiffness=0.6){
  fin(grabDisp,'disp');fin(distToPin,'pin');fin(clothLen,'len');fin(stiffness,'k');
  if(distToPin<0||clothLen<=0||distToPin>clothLen||stiffness<=0)bad('domain');
  const lever=distToPin/clothLen;               // 0 at pins, 1 at free hem
  const local=grabDisp*lever;                   // pins do not move
  const strain=Math.abs(grabDisp)*(1-lever)/clothLen;
  return{localDisp:local,strain,releaseOvershoot:Math.abs(local)*stiffness*0.35,
    tearing:strain>0.45};
}

// Thaw trail: slow tracing melts, fast passes barely; frost refreezes
// exponentially; blossom needs dwell accumulated before refreeze wins.
export function thawStep(frost,pointerSpeed,dt,meltRate=0.9,refreezeTau=6){
  fin(frost,'frost');fin(pointerSpeed,'speed');fin(dt,'dt');
  fin(meltRate,'melt');fin(refreezeTau,'tau');
  if(frost<0||frost>1||pointerSpeed<0||dt<0||meltRate<0||refreezeTau<=0)bad('domain');
  const dwell=1/(1+pointerSpeed*3);             // slow hand dwells longer
  const melted=frost*Math.exp(-meltRate*dwell*dt);
  const refrozen=1-(1-melted)*Math.exp(-dt/refreezeTau);
  return{frost:clamp01(refrozen),dwell,meltedAmount:frost-melted};
}
export function blossomReady(dwellSec,frost,needSec=1.5,frostMax=0.35){
  fin(dwellSec,'dwell');fin(frost,'frost');fin(needSec,'need');fin(frostMax,'max');
  if(dwellSec<0||frost<0||frost>1||needSec<=0)bad('domain');
  return{ready:dwellSec>=needSec&&frost<=frostMax,
    progress:clamp01(dwellSec/needSec)*(frost<=frostMax?1:0.5)};
}

// Seed vortex: circling builds angular velocity; lift needs threshold,
// sideways flick converts swirl to scatter, seeds settle when swirl dies.
export function seedVortex(angularVel,radius,seedMass=0.001){
  fin(angularVel,'omega');fin(radius,'r');fin(seedMass,'m');
  if(radius<0||seedMass<=0)bad('domain');
  const tangential=Math.abs(angularVel)*radius;
  const lift=0.5*1.225*tangential**2*0.0004;    // winged seed, crude area
  const weight=seedMass*9.81;
  return{tangential,liftRatio:lift/weight,airborne:lift>weight};
}
export function flickScatter(swirlSpeed,flickSpeed){
  fin(swirlSpeed,'swirl');fin(flickSpeed,'flick');
  if(swirlSpeed<0||flickSpeed<0)bad('domain');
  return{scatterSpeed:Math.hypot(swirlSpeed,flickSpeed),
    scattered:flickSpeed>0.8&&swirlSpeed>0.3};
}

// Patch budget: fixed 1 m^2 area, quality tier trades blade count vs
// per-blade shading; density above tier cap must cut elsewhere, audited.
export function patchBudget(areaM2,bladesPerM2,tier){
  fin(areaM2,'area');fin(bladesPerM2,'density');
  const caps={light:8000,fine:25000,ultra:60000};
  if(areaM2<=0||bladesPerM2<0||!(tier in caps))bad('domain');
  const blades=areaM2*bladesPerM2;
  return{blades,cap:caps[tier],ok:blades<=caps[tier],
    overBy:Math.max(0,blades-caps[tier])};
}

// Breeze audio gain follows hand energy, smoothed; silence at rest.
export function breezeGain(handSpeed,prevGain,dt,tau=0.25){
  fin(handSpeed,'speed');fin(prevGain,'prev');fin(dt,'dt');fin(tau,'tau');
  if(handSpeed<0||dt<0||tau<=0)bad('domain');
  const target=clamp01(handSpeed/2.5);
  const gain=prevGain+(target-prevGain)*(1-Math.exp(-dt/tau));
  return{gain:clamp01(gain),target};
}
