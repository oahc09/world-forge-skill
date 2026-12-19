// detail/jellyfish @approx 水母专项件:参数曲面伞体+内部放射组织+Fresnel半透明+样条褶皱触须
// 来源:validation/abyss-limit-20261217 C组实测沉淀(2026-12-17)。病灶:球面伞体极点
// pinwheel条纹汇聚/伞内空/触须直棍/口腕成柱。修法:lathe参数曲面(裙边scallop)+
// canal条纹近极点淡出+内层器官shader(4生殖腺blob+放射管)+合并ribbon触须(phase
// 属性驱动shader摆动,1 drawcall)。数值tuned未跨题标定,单题(abyss)证据。
// 用法:import {bellGeometry,bellMaterial,organMaterial,ribbonGeometry,ribbonMaterial}
//  from './jellyfish.js'; 需传入共享 time uniform {value} 与 THREE 命名空间(零依赖注入)。
export function bellGeometry(THREE,R,{segT=96,segV=40,scallop=0.035}={}){
  const pos=[],uv=[],idx=[];
  for(let j=0;j<=segV;j++){const v=j/segV,phi=v*1.92;
    for(let i=0;i<=segT;i++){const th=i/segT*Math.PI*2;
      const sc=1+scallop*Math.sin(th*24)*Math.pow(v,3)+0.012*Math.sin(th*7+1.3)*v;
      const r=R*Math.sin(phi)*sc;
      pos.push(Math.cos(th)*r,R*Math.cos(phi)*0.84,Math.sin(th)*r);uv.push(i/segT,v);}}
  for(let j=0;j<segV;j++)for(let i=0;i<segT;i++){const a=j*(segT+1)+i,b=a+segT+1;idx.push(a,b,a+1,b,b+1,a+1);}
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
  return g;}
export const bellMaterial=(THREE,timeU,{dim=1}={})=>new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,side:THREE.DoubleSide,
  uniforms:{uTime:timeU,uDim:{value:dim}},
  vertexShader:`varying vec2 vUv;varying vec3 vN,vW;uniform float uTime;
   void main(){vUv=uv;vec3 p=position;float pulse=sin(uTime*2.1);
    float rim=smoothstep(.2,1.,uv.y);p.xz*=1.+(.05*pulse-.02)*rim;p.y*=1.-.04*pulse;
    vec4 w=modelMatrix*vec4(p,1.);vW=w.xyz;vN=normalize(mat3(modelMatrix)*normal);
    gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader:`varying vec2 vUv;varying vec3 vN,vW;uniform float uTime,uDim;
   void main(){vec3 V=normalize(cameraPosition-vW);
    float fr=pow(1.-abs(dot(normalize(vN),V)),2.4);
    float canal=pow(1.-abs(sin(vUv.x*3.14159*26.)),7.)*smoothstep(.02,.3,vUv.y);
    vec3 base=mix(vec3(.45,.30,.85),vec3(.35,.80,1.),vUv.y);
    vec3 col=mix(base,vec3(1.,.55,.78),fr*.85);
    col+=vec3(1.,.55,.8)*canal*.22;
    col+=vec3(1.,.5,.78)*smoothstep(.8,.99,vUv.y)*.35;
    float a=(.18+fr*.82+canal*.06)*uDim;
    a*=smoothstep(1.,.86,vUv.y)*.62+.38;
    gl_FragColor=vec4(col*uDim,a);}`});
// 内层器官:缩0.66倍伞体,4生殖腺blob(abs(sin(2a))^6,勿用cos(2a)只出2个成"眼睛")
// +放射管;心跳调制亮度。胃囊球体易成粉色圆盘,勿加(abyss D组实证删除)。
export const organMaterial=(THREE,timeU)=>new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,side:THREE.DoubleSide,uniforms:{uTime:timeU},
  vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 vUv;uniform float uTime;
   void main(){float a=vUv.x*6.2831;
    float gonad=pow(abs(sin(a*2.)),6.)*smoothstep(.58,.16,vUv.y)*smoothstep(0.,.14,vUv.y);
    float canal=pow(1.-abs(sin(vUv.x*3.14159*13.)),9.)*smoothstep(.1,.7,vUv.y);
    float heart=.5+.5*sin(uTime*4.2)+.3*sin(uTime*8.4);
    vec3 col=mix(vec3(1.,.45,.62),vec3(1.,.62,.52),gonad);
    gl_FragColor=vec4(col*(1.+.25*heart*gonad),gonad*.5+canal*.24+.03);}`});
// 合并ribbon:触须/口腕共用。list:{sx,sy,sz,len,w,phase,drift,ang,frill}
export function ribbonGeometry(THREE,list,{curve=0.95}={}){
  const pos=[],uvA=[],ph=[],idx=[];let base=0;const S=36;
  for(const t of list){for(let j=0;j<=S;j++){const s=j/S;
      const cx=t.sx+Math.sin(s*3.2+t.phase)*curve*s+t.drift*s*s;
      const cz=t.sz+Math.cos(s*2.6+t.phase)*0.3*s,cy=t.sy-s*t.len;
      let w=t.w*(1-s*0.88);if(t.frill)w*=1+0.8*Math.sin(s*26+t.phase);
      const tx=-Math.sin(t.ang),tz=Math.cos(t.ang);
      pos.push(cx-tx*w/2,cy,cz-tz*w/2,cx+tx*w/2,cy,cz+tz*w/2);
      uvA.push(0,s,1,s);ph.push(t.phase,t.phase);}
    for(let j=0;j<S;j++){const a=base+j*2;idx.push(a,a+2,a+1,a+1,a+2,a+3);}base+=(S+1)*2;}
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvA,2));
  g.setAttribute('aPh',new THREE.Float32BufferAttribute(ph,1));g.setIndex(idx);return g;}
export const ribbonMaterial=(THREE,timeU,{top=0xffc9de,bot=0x9a7bff,op=0.6}={})=>
  new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
  uniforms:{uTime:timeU,uTop:{value:new THREE.Color(top)},uBot:{value:new THREE.Color(bot)},uOp:{value:op}},
  vertexShader:`attribute float aPh;varying vec2 vUv;uniform float uTime;
   void main(){vUv=uv;vec3 p=position;
    p.x+=sin(uTime*1.35+aPh+uv.y*6.)*.22*uv.y*uv.y;
    p.z+=cos(uTime*1.1+aPh+uv.y*5.)*.16*uv.y*uv.y;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
  fragmentShader:`varying vec2 vUv;uniform vec3 uTop,uBot;uniform float uOp;
   void main(){float edge=sin(vUv.x*3.14159);
    float a=uOp*edge*(1.-vUv.y*.72)*(smoothstep(0.,.09,vUv.y)*.75+.25);
    gl_FragColor=vec4(mix(uTop,uBot,vUv.y),a);}`});
