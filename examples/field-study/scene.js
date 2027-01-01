import {printBands,focusStill,direction,shot,acquireCap,skyMap,trail,concepts} from './direction.js';
import {grassClumpGeometry} from '../../adapters/threejs/forms/grass-clump.js';
import {captureEvidence} from '../../adapters/threejs/systems/diagnostic-views.js';
import {locateDifferences} from '../../adapters/threejs/detail/visual-diagnosis-loop.js';
import {installRepair} from './repair.js';
import * as T from './three.module.js';
import {makeMaterial,makeLayeredMaterial} from '../../adapters/threejs/materials/material-router.js';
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

const query=new URLSearchParams(location.search);
const art=direction(query.get('art')),night=art?.id==='night';
const picker=document.querySelector('select');
picker.value=art?.id??'study';
document.querySelector('header').classList.toggle('night',night);
picker.onchange=()=>{
  query.set('art',picker.value);
  location.search=query.toString();
};
const story=!!art&&query.get('story')!=='off';
const selection=night&&story?await acquireCap(query.get('asset')??'auto'):null;
const meadow=query.get('meadow')!=='off';
const season=Number(query.get('season'));
const world=makeStudy({...study,season:season>=0&&season<=1?season:0}), scene=new T.Scene(), camera=new T.PerspectiveCamera(34,1,.1,60);
const $=s=>document.querySelector(s), canvas=$('canvas');
const renderer=new T.WebGLRenderer({canvas,
  antialias:qualityTier.msaaSamples>0});
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
renderer.toneMapping=T.ACESFilmicToneMapping;
const background=art?.haze??(query.get('background')==='dark'?0x20344b:0xf4ebd8);
let sky,skyPlane;
// Three r160 creates this screen plane lazily and retains it after a clay toggle.
if(art)scene.onAfterRender=()=>{
  if(!skyPlane && sky && scene.background===sky)skyPlane=renderer.renderLists.get(scene,0).opaque
    .find(item=>item.material.name==='BackgroundMaterial'&&item.material.map===sky)?.object;
};
scene.background=new T.Color(background);
scene.fog=new T.FogExp2(background,night?.053:art?.069:.035);
scene.add(new T.HemisphereLight(night?0x89baff:0xfff6e4,night?0x735575:0xc0ced7,night?.64:1.6));
const surface=query.get('surface')!=='off',cool=query.get('light')==='cool';
const distance=['near','far'].includes(query.get('distance'))?query.get('distance'):'normal';
const angle=query.get('angle')==='side'?'side':'front';
const sunTint=night?0xaaceff:art?0xffc685:cool?0xc9e5ff:0xffe0b0;
const sun=new T.DirectionalLight(sunTint,night?1.25:art?4.1:3.4);
sun.position.set(cool?5:-5,7,cool?-4:4);
if(art)sun.position.set(night?-5:6,night?6:3,-3);
sun.castShadow=true;
sun.shadow.mapSize.set(qualityTier.shadowMapSize,
  qualityTier.shadowMapSize);
Object.assign(sun.shadow.camera,{left:-6,right:6,bottom:-6,top:6});
sun.shadow.normalBias=.008;
scene.add(sun);
if(art){
  const fill=new T.DirectionalLight(night?0xa4cbff:0xffe8c9,night?.63:1.25);
  fill.position.set(2,4,6);scene.add(fill);
}
function finish(color,metalness=0,roughness=.65){
  return new T.MeshStandardMaterial({color,metalness,roughness});
}
function surfaceFinish(name,color,metalness,roughness,options){
  return surface?makeLayeredMaterial(T,name,{color,metalness,roughness,...options})
    :finish(color,metalness,roughness);
}
const brass=surfaceFinish('metal',art?.metal??0xd49747,.52,.31,{oxidation:.34,dust:.13,seed:7});
const paint=surfaceFinish('plastic',art?.paint??0x13565b,.24,.37,{coat:.38,wear:.43,dust:.08,seed:17});
const enamel=surfaceFinish('plastic',art?.accent??0xdc5427,.13,.42,{coat:.35,wear:.38,wet:.12,seed:25});
const ivory=surfaceFinish('ceramic',0xffe6b0,0,.65,{coat:.12,dust:.18,seed:32});
if(night){
  enamel.emissive.set(art.accent);enamel.emissiveIntensity=.82;
  ivory.emissive.set(0xffbb5a);ivory.emissiveIntensity=.14;
}
const clay=finish(0xdad4c5);
const hub=surface?makeMaterial(T,'glass',{noMaps:true,color:0x95c2af,
  medium:{sss:'jade',transmission:.32,thickness:.035,ior:1.45}}):paint;
function mesh(parent,geometry,material,x=0,y=0,z=0){
  const m=new T.Mesh(geometry,material);
  m.position.set(x,y,z);
  m.castShadow=m.receiveShadow=true;
  if(parent.name)m.userData.diagnosticId=parent.name+(parent.children.length?'/'+parent.children.length:'');
  parent.add(m);
  return m;
}
const terrain=new T.PlaneGeometry(60,60,meadow?160:1,meadow?160:1);
if(meadow){
  const pos=terrain.attributes.position;
  for(let i=0;i<pos.count;i++)pos.setZ(i,world.habitat.heightAt(pos.getX(i),-pos.getY(i)));
  terrain.computeVertexNormals();
}
const ground=mesh(scene,terrain,surfaceFinish('sand',0xd6bf93,0,.65,{repeat:[25,25],dust:.2,strength:1.7}));
ground.userData.diagnosticId='ground';
ground.rotation.x=-Math.PI/2;
ground.castShadow=false;
// Three r160 的 renderer.dispose 先清空 properties，再释放透射目标。
// 本例只向屏幕绘制，地面不投影，透射预绘是它唯一的离屏通道。
// 在 properties 仍有效时释放该目标，避免遗留纹理和多采样缓冲。
let transmissionTarget=null;
if(hub.transmission>0)ground.onBeforeRender=r=>{
  const target=r.getRenderTarget();
  if(target?.texture.generateMipmaps)transmissionTarget=target;
};
const cylinder=(r,h)=>new T.CylinderGeometry(r,r,h,48);
mesh(scene,cylinder(.57,.17),finish(0x78756b),0,.085).userData.diagnosticId='foundation';
mesh(scene,cylinder(.43,.07),brass,0,.2).userData.diagnosticId='plinth';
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
  g.name=id;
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
    mesh(g,new T.SphereGeometry(.123,32,20),hub,0,0,.076);
  }else{
    const i=Number(id.slice(5));
    mesh(g,vane,[paint,ivory,enamel][i%3],0,-size[1]/2,-.018);
    mesh(g,new T.BoxGeometry(.033,size[1]*.85,.025),brass,0,-.07,.035);
    mesh(g,new T.SphereGeometry(.033,12,8),brass,0,.49,.052);
  }
}
const updateTrail=story&&trail(T,{scene,mesh,idea:art,selection,brass,paint,
  heightAt:meadow?world.habitat.heightAt:()=>0});
const focus=new T.Vector3(0,study.hubHeight,.35);
let framing;
function direct(t){
  framing=shot(art,t,camera.aspect,study.radius+.08);
  const {cx,cy,fov,distance:r}=framing;
  scene.fog.density=(night?.041:.047)*Math.min(1,10/r);
  camera.fov=fov;
  const yaw=art.yaw+(angle==='side'?.34:0);
  const tilt=night?-.115:.03;
  camera.position.set(Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),Math.cos(yaw)*Math.cos(tilt))
    .multiplyScalar(r).add(focus);
  camera.lookAt(focus);
  camera.setViewOffset(camera.aspect,1,(.5-cx)*camera.aspect,.5-cy,camera.aspect,1);
  if(story)updateTrail(t);
}
const stone=new T.IcosahedronGeometry(1,0), reeds=world.items.filter(p=>p.kind==='tuft');
for(const p of world.items) if(p.kind==='pebble'){
  const {roughness,clearcoat,albedoScale}=p.response;
  const mat=new T.MeshPhysicalMaterial({color:new T.Color(p.tint).multiplyScalar(albedoScale),roughness,clearcoat,flatShading:true});
  const rock=mesh(scene,stone,mat,p.x,p.y+p.scale*.23,p.z);
  rock.userData.diagnosticId=String(p.id);
  rock.scale.set(p.scale,p.scale*.57,p.scale*.83);
  rock.rotation.y=p.rot;
}
const plants=meadow?[...world.habitat.near,...world.habitat.far]:[];
const grass=meadow?new T.InstancedMesh(
  grassClumpGeometry(T,{seed:study.seed,blades:14,height:.64,radius:.16,
    color:0xfff8cf,detail:.25,dry:.2}),
  new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.87}),plants.length)
  :new T.InstancedMesh(new T.ConeGeometry(.021,1,5).translate(0,.5,0),finish(0xffffff),reeds.length*7);
if(meadow){
  grass.userData.diagnosticIds=plants.map(p=>'grass/'+p.id);
  const {dry,fresh}=world.sceneIR.materials.grass;
  const green=new T.Color(fresh);
  plants.forEach((p,i)=>grass.setColorAt(i,new T.Color(dry).lerp(green,p.green)
    .multiplyScalar(.8+.5*p.growth)));
}
grass.userData.diagnosticId='grass';
grass.castShadow=grass.receiveShadow=true;
grass.frustumCulled=false;
scene.add(grass);
if(art?.technique==='banded')printBands(scene);
// 持有定向光阴影材质，以便释放深度程序（包括实例化变体）。
const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
scene.traverse(o=>{if(o.isMesh&&o.castShadow)o.customDepthMaterial=depth;});
const stem=new T.Object3D();
if(!meadow)for(let i=0;i<grass.count;i++) grass.setColorAt(i,new T.Color([0x79813d,0xa79a49,0x526540][i%3]));
const basis=new T.Matrix4(), v=a=>new T.Vector3(...a);
// 分阶段诊断与资源生命周期计数 (口径同 stone-study):
// renderSubmitMs 是 CPU 提交侧耗时, 不是 GPU 帧时。
const submitMs=[], windowSamples=[];
let baseline=null, disposedCount=0, probeFrames=0, disposed=false;
const resourceCounts=()=>({geometries:renderer.info.memory.geometries,
  textures:renderer.info.memory.textures,
  programs:renderer.info.programs?.length??0});
const coldBaseline=resourceCounts();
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
  const resources=new Set([clay,grass,sun.shadow,depth]);
  scene.traverse(o=>{if(o.isMesh){resources.add(o.material);
    for(const value of Object.values(o.material))if(value?.isTexture)resources.add(value);
    resources.add(o.geometry);}});
  for(const resource of resources){resource.dispose();disposedCount++;}
  transmissionTarget?.dispose();
  transmissionTarget=null;
  skyPlane?.material.dispose();skyPlane?.geometry.dispose();sky?.dispose();
  renderer.dispose();
  return disposedCount;
}
const slider=$('input'), play=$('#play');
const initial=new URLSearchParams(location.search).get('t');
let time=Math.min(30,Math.max(0,Number(initial)||0)),
  running=initial===null&&!probeParams.probe, last=null;
const reedColors=grass.instanceColor;
function draw(){
  if(art)direct(time);
  const {plan,audit,channels,dynamics}=world.at(time);
  for(const {id,frame} of plan.nodes){
    const g=objects.get(id);
    g.position.fromArray(frame.origin);
    g.setRotationFromMatrix(basis.makeBasis(v(frame.x),v(frame.y),v(frame.z)));
  }
  if(meadow)plants.forEach((p,i)=>{
    const lean=channels.reed.position*(reeds[i]?.windResponse??1)
      + dynamics.bend*(.6+.4*Math.sin(p.phase+time*2*Math.PI/3));
    const width=p.spread*p.scale;
    stem.position.set(p.x,p.y,p.z);
    stem.rotation.set(0,p.yaw,0);
    stem.scale.set(width,p.scale,width);
    stem.updateMatrix();
    // Shear along the wind, keeping blade roots on the local tangent plane.
    const m=stem.matrix.elements;
    m[1]=-(m[0]*p.normal[0]+m[2]*p.normal[2])/p.normal[1];
    m[9]=-(m[8]*p.normal[0]+m[10]*p.normal[2])/p.normal[1];
    m[4]=lean*p.scale;
    grass.setMatrixAt(i,stem.matrix);
  });
  else reeds.forEach((p,i)=>{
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
    +'\n近景 '+rt.distribution.survivors+'/'+rt.distribution.requested
    +(meadow?' · 远景 '+world.habitat.far.length+' 簇':'')
    +'\n环境耦合审计 '+(rt.material.envAudit.pass?'通过':'未通过');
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
  if(art){
    sky?.dispose();sky=skyMap(T,art,camera.aspect);
    if(!scene.overrideMaterial)scene.background=sky;
  }
  camera.updateProjectionMatrix();
  const d=Math.max(1,.78/camera.aspect)*(distance==='near'?.87:distance==='far'?1.28:1);
  camera.position.set(3*d,2+1.45*d,8.5*d);
  if(angle==='side')camera.position.set(7*d,2+1.45*d,Math.sqrt(32.25)*d);
  camera.lookAt(0,2,0);
  draw();
}
play.onclick=()=>{running=!running;last=null;if(running&&time>=30) time=0;draw();};
slider.oninput=()=>{running=false;time=+slider.value;draw();};
$('#mode').onclick=e=>{
  scene.overrideMaterial=scene.overrideMaterial?null:clay;
  grass.instanceColor=scene.overrideMaterial?null:reedColors;
  sun.color.set(scene.overrideMaterial?0xffffff:sunTint);
  scene.background=scene.overrideMaterial?new T.Color(0x899098):sky??new T.Color(background);
  scene.fog.color.set(scene.overrideMaterial?0x899098:background);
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
let captureIndex=0;
window.__worldforgeProbe={
  captureEvidence(){
    if(disposed)throw Error('scene disposed');
    return captureEvidence(T,{renderer,scene,camera,
      frameRef:'field-study/'+time+'/'+(++captureIndex),viewId:(art?art.id+'-':'')+angle+'-'+distance});
  },
  focusStill(aperture){
    if(!art||disposed)throw Error('select a live art direction');
    try{return focusStill(renderer,camera,scene,framing.distance,aperture)}
    finally{renderer.render(scene,camera)}
  },
  directionReport:()=>({concepts,art,story,framing,route:selection?.route,
    source:selection?.asset?.source,evidence:selection?.asset?.evidence,version:selection?.asset?.version,
    rejected:selection?.rejected,asset:selection?.asset?.id,hash:selection?.asset?.hash,
    credit:selection?.asset?.credit,obligations:selection?.asset?.obligations}),
  locateDifferences,
  gl:renderer.getContext(),
  params:{...probeParams,art:picker.value,route:selection?.route,meadow,plants:plants.length,season:world.sceneIR.environment.season,targets:world.sceneIR.diagnostics.targets,background,surface,distance,angle,light:cool?'cool':'warm',qualityTier:qualityTier.tier,
    sssInjected:hub.userData.translucencyInjected??false,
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
  resources:()=>({coldBaseline,baseline,current:resourceCounts(),
    disposed:disposedCount,created:null,windowSamples}),
  applyQuality,
  dispose:disposeScene,
};
installRepair({probe:window.__worldforgeProbe,renderer,scene,camera,sun,paint,draw});
