// emissive-ladder @bound 来源:cand/material-hero+versus/halo-skill 独立评审:halo-skill3.60
export const emissive=(THREE,color,level)=>new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:{core:2.6,lamp:2.2,window:2.6,edge:.35,tint:.14}[level]??1,roughness:.3});export const breathe=(mat,base,t,speed=2.1,amp=.5)=>{mat.emissiveIntensity=base+Math.sin(t*speed)*amp;};

export const makeEmissive=emissive;export const applyBreathe=breathe;
