// water @bound（P1 降格:开箱双层近似,主推 systems/water-system / helpers/reflector）来源:cand/material-hero+venice-A 独立评审:水4.0/venice-A总3.60
export function waterPool(THREE,Reflector,w=34,d=13){const r=new Reflector(new THREE.PlaneGeometry(w,d),{clipBias:.003,textureWidth:512,textureHeight:512,color:0x5f7684});r.rotation.x=-Math.PI/2;const tint=new THREE.Mesh(new THREE.PlaneGeometry(w,d),new THREE.MeshPhysicalMaterial({color:0x14303e,transparent:true,opacity:.42,roughness:.08,envMapIntensity:1.4}));tint.rotation.x=-Math.PI/2;tint.position.y=.03;const g=new THREE.Group();g.add(r,tint);return g;}

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 waterPool 保留兼容。
export { waterPool as makeWaterPool };
