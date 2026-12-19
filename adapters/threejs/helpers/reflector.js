// reflector @exact（P1 真平面倒影主推原语;一般水面主推 systems/water-system）来源:cand/material-hero 独立评审:水4.0
export function reflectorPool(THREE,Reflector,w,d,color=0x5f7684){const r=new Reflector(new THREE.PlaneGeometry(w,d),{clipBias:.003,textureWidth:512,textureHeight:512,color});r.rotation.x=-Math.PI/2;return r;}

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 reflectorPool 保留兼容。
export { reflectorPool as makeReflectorPool };
