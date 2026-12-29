import * as T from './three.module.js';
import {study,makeStudy} from './model.js';
import {parseSceneProbeParams,QUALITY_LADDER,nextQualityTier}
  from '../../adapters/threejs/detail/scene-gpu-account.js';

// GPU 验证探针参数 (任务 20-24): ?probe=1&width=&height=
// &pixelRatio=&quality=high|medium|low|auto。无参数时行为与
// 原示例一致; probe 模式暂停自动播放, 由探针逐帧驱动。
const probeParams=parseSceneProbeParams(location.search);
let qualityTier=QUALITY_LADDER.find(t=>t.tier===
  (probeParams.quality==='auto'?'high':probeParams.quality))
  ??QUALITY_LADDER[0];

const world=makeStudy(), scene=new T.Scene(), camera=new T.PerspectiveCamera(34,1,.1,60);
const $=s=>document.querySelector(s), canvas=$('canvas');
const renderer=new T.WebGLRenderer({canvas,
  antialias:qualityTier.msaaSamples>0});
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
renderer.toneMapping=T.ACESFilmicToneMapping;
scene.background=new T.Color(0xf4ebd8);
scene.fog=new T.FogExp2(0xf4ebd8,.035);
scene.add(new T.HemisphereLight(0xfff6e4,0xc0ced7,1.6));
const sun=new T.DirectionalLight(0xffe0b0,3.4);
sun.position.set(-5,7,4);
sun.castShadow=true;
sun.shadow.mapSize.set(qualityTier.shadowMapSize,
  qualityTier.shadowMapSize);
Object.assign(sun.shadow.camera,{left:-6,right:6,bottom:-6,top:6});
sun.shadow.normalBias=.008;
scene.add(sun);
function finish(color,metalness=0,roughness=.65){
  return new T.MeshStandardMaterial({color,metalness,roughness});
}
const brass=finish(0xd49747,.52,.31), paint=finish(0x13565b,.24,.37);
const enamel=finish(0xdc5427,.13,.42), ivory=finish(0xffe6b0), clay=finish(0xdad4c5);
function mesh(parent,geometry,material,x=0,y=0,z=0){
  const m=new T.Mesh(geometry,material);
  m.position.set(x,y,z);
  m.castShadow=m.receiveShadow=true;
  parent.add(m);
  return m;
}
const ground=mesh(scene,new T.PlaneGeometry(60,60),finish(0xd6bf93));
ground.rotation.x=-Math.PI/2;
ground.castShadow=false;
const cylinder=(r,h)=>new T.CylinderGeometry(r,r,h,48);
mesh(scene,cylinder(.57,.17),finish(0x78756b),0,.085);
mesh(scene,cylinder(.43,.07),brass,0,.2);
const objects=new Map();
const shape=new T.Shape();
shape.moveTo(-.036,0);
shape.lineTo(-.19,1.28);
shape.quadraticCurveTo(-.22,1.54,.20,1.50);
shape.lineTo(.045,0);
const vane=new T.ExtrudeGeometry(shape,{depth:.035,bevelSize:.012,bevelThickness:.01,bevelSegments:3});
vane.scale(1,study.radius/1.52,1);
const ring=(r,w)=>new T.TorusGeometry(r,w,10,96);
for(const {id,size} of world.at(0).plan.nodes){
  const g=new T.Group();
  scene.add(g);
  objects.set(id,g);
  if(id==='post'){
    mesh(g,new T.CylinderGeometry(.08,.14,size[1],32),paint);
    for(const y of [-.83,-.74,.91]) mesh(g,cylinder(y>0?.10:.145,.043),brass,0,y);
  }else if(id==='hub'){
    mesh(g,cylinder(.15,size[2]),paint).rotation.x=Math.PI/2;
  }else if(id==='wheel'){
    mesh(g,cylinder(.18,size[2]),brass).rotation.x=Math.PI/2;
    mesh(g,ring(1.15,.018),brass,0,0,-.039);
    mesh(g,ring(.51,.013),paint,0,0,-.036);
    mesh(g,new T.SphereGeometry(.123,32,20),paint,0,0,.076);
  }else{
    const i=Number(id.slice(5));
    mesh(g,vane,[paint,ivory,enamel][i%3],0,-size[1]/2,-.018);
    mesh(g,new T.BoxGeometry(.033,size[1]*.85,.025),brass,0,-.07,.035);
    mesh(g,new T.SphereGeometry(.033,12,8),brass,0,.49,.052);
  }
}
const stone=new T.IcosahedronGeometry(1,0), reeds=world.items.filter(p=>p.kind==='tuft');
for(const p of world.items) if(p.kind==='pebble'){
  const {roughness,clearcoat,albedoScale}=p.response;
  const mat=new T.MeshPhysicalMaterial({color:new T.Color(p.tint).multiplyScalar(albedoScale),roughness,clearcoat,flatShading:true});
  const rock=mesh(scene,stone,mat,p.x,p.y+p.scale*.23,p.z);
  rock.scale.set(p.scale,p.scale*.57,p.scale*.83);
  rock.rotation.y=p.rot;
}
const grass=new T.InstancedMesh(new T.ConeGeometry(.021,1,5).translate(0,.5,0),finish(0xffffff),reeds.length*7);
grass.castShadow=grass.receiveShadow=true;
grass.frustumCulled=false;
scene.add(grass);
const stem=new T.Object3D();
for(let i=0;i<grass.count;i++) grass.setColorAt(i,new T.Color([0x79813d,0xa79a49,0x526540][i%3]));
const basis=new T.Matrix4(), v=a=>new T.Vector3(...a);
// 分阶段诊断与资源生命周期计数 (口径同 stone-study):
// renderSubmitMs 是 CPU 提交侧耗时, 不是 GPU 帧时。
const submitMs=[], windowSamples=[];
let baseline=null, disposedCount=0, probeFrames=0, disposed=false;
const resourceCounts=()=>({geometries:renderer.info.memory.geometries,
  textures:renderer.info.memory.textures,
  programs:renderer.info.programs?.length??0});
function applyQuality(tierName){
  const tier=QUALITY_LADDER.find(t=>t.tier===tierName);
  if(!tier)return null;
  qualityTier=tier;
  sun.shadow.mapSize.set(tier.shadowMapSize,tier.shadowMapSize);
  sun.shadow.map?.dispose(); sun.shadow.map=null;
  resize();
  return tier.tier;
}
function disposeScene(){
  if(disposed)return disposedCount;
  disposed=true;
  grass.instanceColor=reedColors;
  renderer.setAnimationLoop(null);
  removeEventListener('resize',resize);
  const resources=new Set([clay,grass,sun.shadow]);
  scene.traverse(o=>{if(o.isMesh){resources.add(o.material);
    resources.add(o.geometry);}});
  for(const resource of resources){resource.dispose();disposedCount++;}
  renderer.dispose();
  return disposedCount;
}
const slider=$('input'), play=$('#play');
const initial=new URLSearchParams(location.search).get('t');
let time=Math.min(30,Math.max(0,Number(initial)||0)),
  running=initial===null&&!probeParams.probe, last=null;
const reedColors=grass.instanceColor;
function draw(){
  const {plan,audit,channels}=world.at(time);
  for(const {id,frame} of plan.nodes){
    const g=objects.get(id);
    g.position.fromArray(frame.origin);
    g.setRotationFromMatrix(basis.makeBasis(v(frame.x),v(frame.y),v(frame.z)));
  }
  reeds.forEach((p,i)=>{
    stem.position.set(p.x,p.y,p.z);
    for(let j=0;j<7;j++){
      const a=p.rot+j*2.4;
      stem.rotation.set(.48*Math.sin(a),0,.48*Math.cos(a)-channels.reed.position*(p.windResponse??1));
      stem.scale.y=.19+.11*Math.sin(a*3)+p.scale*.6;
      stem.updateMatrix();
      grass.setMatrixAt(i*7+j,stem.matrix);
    }
  });
  grass.instanceMatrix.needsUpdate=true;
  const submitT0=performance.now();
  renderer.render(scene,camera);
  submitMs.push(performance.now()-submitT0);
  if(submitMs.length>240)submitMs.shift();
  if(!baseline)baseline=resourceCounts();
  slider.value=time;
  $('output').value=time.toFixed(2)+'s';
  // runtime 诊断进状态行: 多物种分布存活数与材质审计是否通过。
  const rt=world.runtime;
  $('#status').textContent='连接误差 '+(audit.attachmentErrorMax*1000).toFixed(3)+' mm'
    +' · 分布 '+rt.distribution.survivors+'/'+rt.distribution.requested
    +' · 环境耦合审计 '+(rt.material.envAudit.pass?'通过':'未通过');
  play.textContent=running?'暂停':'播放';
}
function resize(){
  const w=probeParams.width??canvas.clientWidth;
  const h=probeParams.height??canvas.clientHeight;
  renderer.setPixelRatio(Math.min(
    probeParams.pixelRatio??devicePixelRatio,
    qualityTier.pixelRatioCap));
  renderer.setSize(w,h,false);
  camera.aspect=w/h;
  camera.updateProjectionMatrix();
  const d=Math.max(1,.78/camera.aspect);
  camera.position.set(3*d,2+1.45*d,8.5*d);
  camera.lookAt(0,2,0);
  draw();
}
play.onclick=()=>{running=!running;last=null;if(running&&time>=30) time=0;draw();};
slider.oninput=()=>{running=false;time=+slider.value;draw();};
$('#mode').onclick=e=>{
  scene.overrideMaterial=scene.overrideMaterial?null:clay;
  grass.instanceColor=scene.overrideMaterial?null:reedColors;
  sun.color.set(scene.overrideMaterial?0xffffff:0xffe0b0);
  scene.background.set(scene.overrideMaterial?0x899098:0xf4ebd8);
  scene.fog.color.copy(scene.background);
  e.target.textContent=scene.overrideMaterial?'材质':'灰模';
  draw();
};
addEventListener('resize',resize);
resize();
const frameDeltas=[];
renderer.setAnimationLoop(now=>{
  if(running&&last!==null){
    const delta=now-last;
    time=Math.min(30,time+delta/1000);
    if(time>=30) running=false;
    draw();
    // quality=auto: 按真实帧间隔 p95 走动态质量阶梯 (纯核
    // nextQualityTier, floor 保护主体下限); MSAA 档位需重建
    // 渲染器才生效, 自动模式只调像素比与阴影。
    if(probeParams.quality==='auto'&&delta>0&&delta<250){
      frameDeltas.push(delta);
      if(frameDeltas.length>=120){
        const sorted=[...frameDeltas].sort((a,b)=>a-b);
        const p95=sorted[Math.ceil(0.95*sorted.length)-1];
        frameDeltas.length=0;
        const next=nextQualityTier({p95Ms:p95,targetP95Ms:16.7,
          tier:qualityTier.tier});
        if(next.changed)applyQuality(next.tier);
      }
    }
  }
  last=now;
});
addEventListener('pagehide',e=>{if(!e.persisted)disposeScene();});
// 合作式 GPU 探针钩子: gl 是真实 WebGL2 上下文, 身份由
// gpu-verify 实测, 本页不自报渲染器名。render(tMs) 把场景
// 时间推进到 tMs 并真渲染一帧 (风场/草丛逐帧更新)。
window.__worldforgeProbe={
  gl:renderer.getContext(),
  params:{...probeParams,qualityTier:qualityTier.tier,
    pixelRatio:renderer.getPixelRatio()},
  render(tMs){
    time=(tMs/1000)%30;
    draw();
    if(++probeFrames%30===0){
      windowSamples.push(resourceCounts());
      if(windowSamples.length>64)windowSamples.shift();
    }
  },
  stageTimings:()=>({renderSubmitMs:[...submitMs]}),
  resources:()=>({baseline,current:resourceCounts(),
    disposed:disposedCount,created:null,windowSamples}),
  applyQuality,
  dispose:disposeScene,
};
