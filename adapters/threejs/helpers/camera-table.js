// camera-table @bound 来源:cand/parkour-cam 独立评审:运动4.5单维最高/总3.60
export function cameraTable(THREE,shots){const ss=x=>x*x*(3-2*x);return function pose(cam,t){let i=0;while(i<shots.length-2&&t>shots[i+1].t)i++;const a=shots[i],b=shots[i+1],k=ss(Math.min(1,Math.max(0,(t-a.t)/(b.t-a.t))));cam.position.set(...a.pos.map((v,j)=>v+(b.pos[j]-v)*k));cam.lookAt(...a.look.map((v,j)=>v+(b.look[j]-v)*k));if(a.fov){cam.fov=a.fov+(b.fov-a.fov)*k;cam.updateProjectionMatrix();}};}

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 cameraTable 保留兼容。
export { cameraTable as makeCameraTable };
