// detail/kite-rider @approx PARTIAL — see spec/kitesurf-mechanisms.md
// Kite-rider coupled dynamics accounts (original).
// Steering moves the kite in the wind window, not the board heading.
const bad=(m)=>{throw new RangeError(m)};
function fin(x,n){if(!Number.isFinite(x))bad(n+' must be finite');return x}
export function apparentWind(trueWind,riderVel){
  const aw=trueWind.map((w,i)=>w-fin(riderVel[i],'vel'));
  trueWind.forEach(w=>fin(w,'wind'));
  return{vec:aw,speed:Math.hypot(...aw)};
}
export function windWindowFactor(azimuthDeg,elevationDeg){
  fin(azimuthDeg,'az');fin(elevationDeg,'el');
  if(Math.abs(azimuthDeg)>90||elevationDeg<0||elevationDeg>90)bad('window domain');
  // power peaks low and central, dies at window edges / overhead
  return Math.cos(azimuthDeg*Math.PI/180)**2*Math.cos(elevationDeg*Math.PI/180);
}
export function kiteLift(apparentSpeed,area,cl=0.9,rho=1.225,windowFactor=1){
  fin(apparentSpeed,'speed');fin(area,'area');fin(cl,'cl');fin(rho,'rho');fin(windowFactor,'wf');
  if(apparentSpeed<0||area<=0||rho<=0||windowFactor<0||windowFactor>1)bad('domain');
  return 0.5*rho*apparentSpeed**2*area*cl*windowFactor; // newtons
}
export function lineSag(length,tension,weightPerM){
  fin(length,'len');fin(tension,'tension');fin(weightPerM,'w');
  if(length<=0||tension<=0||weightPerM<0)bad('domain');
  return weightPerM*length**2/(8*tension); // parabolic approx of catenary
}
export function chargeJump(holdSec,liftAccel,gravity=9.81,maxHold=1.2){
  fin(holdSec,'hold');fin(liftAccel,'accel');fin(gravity,'g');fin(maxHold,'maxHold');
  if(holdSec<0||liftAccel<0||gravity<=0||maxHold<=0)bad('domain');
  const t=Math.min(holdSec,maxHold);
  const vy=liftAccel*t; // lift accumulated while edging against the kite
  return{vy,airtime:2*vy/gravity,apex:vy*vy/(2*gravity),capped:holdSec>maxHold};
}
export function landingCheck(vy,slopeDeg,boardPitchDeg,maxImpact=6){
  fin(vy,'vy');fin(slopeDeg,'slope');fin(boardPitchDeg,'pitch');fin(maxImpact,'max');
  // impact normal to the moving wave face, not raw vertical speed
  const rel=(boardPitchDeg-slopeDeg)*Math.PI/180;
  const normalImpact=Math.abs(vy)*Math.cos(rel);
  return{normalImpact,aligned:Math.abs(boardPitchDeg-slopeDeg)<=20,
    ok:normalImpact<=maxImpact&&Math.abs(boardPitchDeg-slopeDeg)<=20};
}
