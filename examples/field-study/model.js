import { buildAssembly, updateAssembly, auditAssembly } from '../../adapters/threejs/detail/assembly-frames.js';
import { createEnvironmentField } from '../../adapters/threejs/systems/environment-field.js';
import { scatterLayout } from '../../adapters/threejs/systems/ground-contact.js';
import { materialResponse } from '../../adapters/threejs/materials/material-router.js';
import { createMotionSampler, windField } from '../../adapters/threejs/systems/motion-system.js';

// Metres, seconds, radians. World up +Y, front +Z. Rotors pivot around local +Z.
export const study = {
  seed: 41, blades: 9, hubHeight: 2.45, radius: 1.52,
  budget: {primary:1,secondary:1,tertiary:12},
  wind: {dir:[1,.23],baseSpeed:2.8,gustAmp:2.6,wavelength:6,gustSpeed:2.1},
  channels: [{id:'wheel',mass:1.5,damping:1.6},{id:'reed',mass:.14,damping:1,stiffness:6}],
};
export function makeStudy(ir = study) {
  const {seed, blades, hubHeight, radius, budget} = ir;
  if (!Number.isInteger(blades) || blades < 3 || blades + 1 > budget.tertiary)
    throw new RangeError('blade count outside budget');
  const h = hubHeight - .15;
  const parts = [
    {id:'post',size:[.16, h, .16],position:[0,h/2,0]},
    {id:'hub',parentId:'post',at:'+Y',anchor:'-Y',size:[.30,.30,.54]},
    {id:'wheel',parentId:'hub',at:'+Z',anchor:'-Z',size:[.36,.36,.16]},
  ];
  for(let j=0;j<blades;j++) parts.push({
    id:'blade'+j,parentId:'wheel',at:'center',anchor:'-Y',
    size:[.45,radius,.065],angle:2*Math.PI*j/blades,
  });
  const assembly = buildAssembly(parts,{budget});
  if (!auditAssembly(assembly).ok) throw new Error('assembly constraints failed');
  const field = createEnvironmentField({seed,waterLevel:-.12,distWaterFn:(x,z)=>2.1-z+.23*x});
  const layout = scatterLayout(field,{seed,bounds:{minX:-4,maxX:4,minZ:-2.4,maxZ:2.1},
    counts:{},minDistance:.13,exclude:[{x:0,z:0,radius:1.1}],kinds:{
      pebble:{count:52,floor:1,distribution:{mode:'path',path:[[-4,1.1],[0,1.55],[4,1.8]],width:.54}},
      tuft:{count:68,floor:1,distribution:{mode:'cluster',centers:[[-2,.5],[2.1,-.65],[-2.8,-1.3],[2.6,.93]],radius:1.04}},
    }});
  const items = layout.items.map(p=>{
    const {wetness} = field.sample(p.x,p.z);
    return {...p,wetness,response:p.kind==='pebble'?materialResponse('stone',{wetness}):null};
  });
  const wind = {...ir.wind,seed};
  const sample = createMotionSampler(ir.channels, t=>{
    const flow = windField(0,0,t,wind);
    return {wheel:-.56*flow.x,reed:.34*flow.x};
  });
  function at(t) {
    const state = sample(t);
    const plan = updateAssembly(assembly,[{id:'wheel',angle:state.channels.wheel.position}]);
    return {...state,plan,audit:auditAssembly(plan)};
  }
  return {items,diagnostics:layout.diagnostics,at};
}
