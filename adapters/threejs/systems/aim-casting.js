// systems/aim-casting @approx PARTIAL
// 玩家瞄准指示器件: 米制 SDF 箭头 (line) + 落点圈/射程环 (zone)。
// 2026-12-22 吸收 achrefelouafi/LinearAbiltyCastingThreeJS (MIT)
// 机制思想原创实现 (只读未运行, 未复制代码/资产)。纯核在
// detail/linear-casting (aimResolve/aimTransition/zoneBoundary/
// snapOvershoot), 本件只做绘制: 单 quad 米制坐标 shader, 物理
// 宽度不随射程缩放, fwidth AA。THREE 由调用方注入。
// 读数诚实: zone 外唇=真半径 (带向内生长), invalid 非颜色单编码
// (斜纹+去饱和), 判定几何与 detail 核 zoneBoundary 同源。
// 失败模式: 平贴地面 (斜坡穿插/悬空, 宿主按地形高度摆 y 或贴花
// 投影); additive 亮地面洗白需宿主换 normal blending 档。

const VERT = /* glsl */`
varying vec2 vP; // 米制局部坐标: x 横向, y 沿瞄准线
uniform vec2 uSize; uniform vec2 uOrigin;
void main(){
  vP = uOrigin + position.xy * uSize;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
}`;

const ARROW_FRAG = /* glsl */`
precision highp float;
varying vec2 vP;
uniform float uLength,uShaftW,uHeadLen,uHeadW,uStart,uRound,uEdge;
uniform float uReveal,uTime,uInvalid;
uniform vec3 uColor,uInvalidColor;
float sdBox(vec2 p, vec2 b){ vec2 d=abs(p)-b; return length(max(d,0.0))+min(max(d.x,d.y),0.0); }
float sdTri(vec2 p, vec2 a, vec2 b, vec2 c){
  vec2 e0=b-a,e1=c-b,e2=a-c;
  vec2 v0=p-a,v1=p-b,v2=p-c;
  vec2 pq0=v0-e0*clamp(dot(v0,e0)/dot(e0,e0),0.0,1.0);
  vec2 pq1=v1-e1*clamp(dot(v1,e1)/dot(e1,e1),0.0,1.0);
  vec2 pq2=v2-e2*clamp(dot(v2,e2)/dot(e2,e2),0.0,1.0);
  float s=sign(e0.x*e2.y-e0.y*e2.x);
  vec2 d=min(min(vec2(dot(pq0,pq0),s*(v0.x*e0.y-v0.y*e0.x)),
                 vec2(dot(pq1,pq1),s*(v1.x*e1.y-v1.y*e1.x))),
                 vec2(dot(pq2,pq2),s*(v2.x*e2.y-v2.y*e2.x)));
  return -sqrt(d.x)*sign(d.y);
}
void main(){
  float headLen=min(uHeadLen,max(0.0,uLength-uStart));
  float shaftEnd=uLength-headLen;
  float d=1e5;
  if(shaftEnd>uStart)
    d=min(d,sdBox(vec2(vP.x,vP.y-(uStart+shaftEnd)*0.5),
      vec2(uShaftW*0.5,(shaftEnd-uStart)*0.5)));
  if(headLen>0.0)
    d=min(d,sdTri(vP,vec2(-uHeadW*0.5,shaftEnd),vec2(uHeadW*0.5,shaftEnd),vec2(0.0,uLength)));
  d-=uRound;
  float aa=fwidth(d)+0.01;
  float fill=1.0-smoothstep(-aa,aa,d);
  float rim=1.0-smoothstep(uEdge-aa,uEdge+aa,abs(d));
  // chevron: |x| 倾斜相位 -> 指向尖端的箭头纹
  float ph=fract((vP.y-abs(vP.x)*0.55-uTime*1.6)*2.2);
  float chev=smoothstep(0.0,0.18,ph)*smoothstep(0.55,0.37,ph);
  // reveal sweep 前锋
  float front=uReveal*(uLength+0.6);
  float sweep=1.0-smoothstep(front-0.25,front,vP.y);
  float frontLine=(1.0-smoothstep(0.0,0.12,abs(vP.y-front)))*step(uReveal,0.999);
  vec3 col=mix(uColor,uInvalidColor,uInvalid);
  float hatch=mix(1.0,0.45+0.55*step(0.5,fract((vP.x+vP.y)*6.0)),uInvalid);
  float a=(fill*(0.16+0.30*chev)+rim*0.85+frontLine*0.6)*sweep*hatch;
  if(a<0.003) discard;
  gl_FragColor=vec4(col*(0.8+rim*1.6),a);
}`;

const ZONE_FRAG = /* glsl */`
precision highp float;
varying vec2 vP; // 米制: 相对落点中心, y 沿瞄准方向
uniform float uRadius,uThickness,uReveal,uTime,uInvalid,uSnap;
uniform vec3 uColor,uInvalidColor;
void main(){
  float r=length(vP);
  float outer=uRadius*uSnap;             // 过冲纯视觉, 判定半径不变
  float inner=max(0.0,outer-uThickness);
  float aa=fwidth(r)+0.01;
  float band=smoothstep(inner-aa,inner+aa,r)*(1.0-smoothstep(outer-aa,outer+aa,r));
  float liner=1.0-smoothstep(0.0,0.035+aa,abs(r-inner));
  float wash=(1.0-smoothstep(0.0,outer,r))*0.14;
  float rings=0.0;
  if(r<inner){ float ph=fract(r/max(inner,0.001)*3.0-uTime*0.7);
    rings=smoothstep(0.0,0.12,ph)*smoothstep(0.4,0.28,ph)*0.20; }
  // 四臂 crosshair, 下行臂 1.8 倍长指示朝向 (y+ 为瞄准方向)
  float armW=0.035;
  float arm=max(
    (1.0-smoothstep(armW,armW+aa,abs(vP.x)))*step(abs(vP.y),inner*0.55)*(vP.y>0.0?1.0:step(-inner*0.55/1.8,vP.y)),
    (1.0-smoothstep(armW,armW+aa,abs(vP.y)))*step(abs(vP.x),inner*0.55));
  vec3 col=mix(uColor,uInvalidColor,uInvalid);
  float hatch=mix(1.0,0.45+0.55*step(0.5,fract((vP.x+vP.y)*6.0)),uInvalid);
  float a=(band*0.9+liner*0.7+wash+rings+arm*0.55)*uReveal*hatch;
  if(a<0.003) discard;
  gl_FragColor=vec4(col*(0.8+band*1.5),a);
}`;

function quadMat(THREE, frag, uniforms) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: frag, uniforms,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

// line 箭头: update(aim, reveal, t) aim 来自 detail aimResolve。
// group 摆在施法者脚下, yaw 旋转; quad 尺寸按射程重算 (米制)。
export function makeAimIndicator(THREE, opts = {}) {
  const {
    color = 0x53d8fb, invalidColor = 0xfb5353, shaftWidth = 0.42,
    headLength = 0.9, headWidth = 1.1, startOffset = 0.35,
    round = 0.04, edge = 0.05, height = 0.03,
  } = opts;
  const uniforms = {
    uSize: { value: new THREE.Vector2(2, 6) },
    uOrigin: { value: new THREE.Vector2(-1, -0.6) },
    uLength: { value: 5 }, uShaftW: { value: shaftWidth },
    uHeadLen: { value: headLength }, uHeadW: { value: headWidth },
    uStart: { value: startOffset }, uRound: { value: round },
    uEdge: { value: edge }, uReveal: { value: 0 }, uTime: { value: 0 },
    uInvalid: { value: 0 },
    uColor: { value: new THREE.Color(color) },
    uInvalidColor: { value: new THREE.Color(invalidColor) },
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), quadMat(THREE, ARROW_FRAG, uniforms));
  mesh.rotation.x = -Math.PI / 2; mesh.frustumCulled = false; mesh.renderOrder = 5;
  const group = new THREE.Group(); group.add(mesh); group.visible = false;
  return {
    group, uniforms,
    update(aim, reveal, t, origin = { x: 0, z: 0 }) {
      const len = Math.max(0.2, aim.distance);
      const w = Math.max(headWidth, shaftWidth) + 0.8;
      const padBack = 0.6, padFront = 0.6;
      mesh.scale.set(w, len + padBack + padFront, 1);
      mesh.position.set(0, 0, 0);
      // PlaneGeometry 局部 +y 经 rotation.x=-90 后指向 -z; 用 group yaw
      // 对齐 aim.yaw (+Z 朝向), quad 中心沿瞄准线偏移
      const mid = (len + padFront - padBack) / 2;
      mesh.position.z = -mid; // 旋转后局部 y-> -z 的补偿在 group 空间
      uniforms.uSize.value.set(w, len + padBack + padFront);
      uniforms.uOrigin.value.set(-w / 2, -padBack);
      uniforms.uLength.value = len;
      uniforms.uReveal.value = reveal;
      uniforms.uTime.value = t;
      uniforms.uInvalid.value = aim.valid ? 0 : 1;
      group.position.set(origin.x, height, origin.z);
      group.rotation.y = aim.yaw;
      group.visible = reveal > 0.001;
    },
    dispose() { mesh.geometry.dispose(); mesh.material.dispose(); },
  };
}

// zone 落点圈 + 射程环 (环用条带几何弯圆, 不用大 quad 全屏 discard)。
export function makeZoneIndicator(THREE, opts = {}) {
  const {
    color = 0xb78bff, invalidColor = 0xfb5353, thickness = 0.34,
    height = 0.03, reachSegments = 128,
  } = opts;
  const uniforms = {
    uSize: { value: new THREE.Vector2(4, 4) },
    uOrigin: { value: new THREE.Vector2(-2, -2) },
    uRadius: { value: 2 }, uThickness: { value: thickness },
    uReveal: { value: 0 }, uTime: { value: 0 }, uInvalid: { value: 0 },
    uSnap: { value: 1 },
    uColor: { value: new THREE.Color(color) },
    uInvalidColor: { value: new THREE.Color(invalidColor) },
  };
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), quadMat(THREE, ZONE_FRAG, uniforms));
  disc.rotation.x = -Math.PI / 2; disc.frustumCulled = false; disc.renderOrder = 5;
  // 射程环: 参数条带 (t,side) CPU 弯成圆, 半径 live 缩放
  const pos = [], idx = [];
  for (let i = 0; i <= reachSegments; i++) {
    const a = (i / reachSegments) * Math.PI * 2;
    pos.push(Math.sin(a), 0, Math.cos(a), Math.sin(a) * 0.985, 0, Math.cos(a) * 0.985);
    if (i < reachSegments) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const ringGeo = new THREE.BufferGeometry();
  ringGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  ringGeo.setIndex(idx);
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.35, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  ring.frustumCulled = false; ring.renderOrder = 5;
  const group = new THREE.Group(); group.add(disc, ring); group.visible = false;
  return {
    group, uniforms,
    // snapScale 来自 detail snapOvershoot(reveal) (纯视觉过冲)
    update(aim, reveal, t, origin = { x: 0, z: 0 }, snapScale = 1) {
      const r = Math.max(0.05, aim.zoneRadius || 1);
      const size = (r * Math.max(1, snapScale) + 0.4) * 2;
      disc.scale.set(size, size, 1);
      disc.position.set(aim.target.x - origin.x, 0, aim.target.z - origin.z);
      uniforms.uSize.value.set(size, size);
      uniforms.uOrigin.value.set(-size / 2, -size / 2);
      uniforms.uRadius.value = r;
      uniforms.uSnap.value = snapScale;
      uniforms.uReveal.value = reveal;
      uniforms.uTime.value = t;
      uniforms.uInvalid.value = aim.valid ? 0 : 1;
      ring.scale.setScalar(Math.max(0.1, aim.range ?? aim.distance));
      ring.material.color.set(aim.valid ? color : invalidColor);
      group.position.set(origin.x, height, origin.z);
      group.visible = reveal > 0.001;
    },
    dispose() {
      disc.geometry.dispose(); disc.material.dispose();
      ring.geometry.dispose(); ring.material.dispose();
    },
  };
}
