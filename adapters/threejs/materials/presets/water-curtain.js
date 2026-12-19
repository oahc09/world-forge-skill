// water-curtain @approx 来源:mat2/iceland-aurora 独立评审:材质3.0(绑定项)
export function fallMat(THREE,uT,speed=1,alpha=1){return new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,uniforms:{uT,uSpeed:{value:speed},uAlpha:{value:alpha}},vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:`varying vec2 vUv;uniform float uT,uSpeed,uAlpha;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}void main(){float fall=1.-vUv.y;float flow=fall*fall*1.7+fall*.5+uT*uSpeed;float streak=h(vec2(floor(vUv.x*90.),floor(flow*14.)));float a=(.25+.75*streak)*uAlpha*mix(.82,1.,fall);a*=smoothstep(0.,.12,vUv.x)*smoothstep(1.,.88,vUv.x);gl_FragColor=vec4(mix(vec3(.55,.75,.85),vec3(1.),streak),a*.55);}`});}

// 命名规范别名（2026-12-17）：新代码用 makeX，旧名 fallMat 保留兼容。
export { fallMat as makeWaterCurtainMaterial };
