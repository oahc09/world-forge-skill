import * as T from './three.module.js';
import {study,makeStudy} from './model.js';

const world=makeStudy(), scene=new T.Scene(), camera=new T.PerspectiveCamera(34,1,.1,60);
const $=s=>document.querySelector(s), canvas=$('canvas');
const renderer=new T.WebGLRenderer({canvas,antialias:true});
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
renderer.toneMapping=T.ACESFilmicToneMapping;
scene.background=new T.Color(0xf4ebd8);
scene.fog=new T.FogExp2(0xf4ebd8,.035);
scene.add(new T.HemisphereLight(0xfff6e4,0xc0ced7,1.6));
const sun=new T.DirectionalLight(0xffe0b0,3.4);
sun.position.set(-5,7,4);
sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);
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
const slider=$('input'), play=$('#play');
const initial=new URLSearchParams(location.search).get('t');
let time=Math.min(30,Math.max(0,Number(initial)||0)), running=initial===null, last=null;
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
      stem.rotation.set(.48*Math.sin(a),0,.48*Math.cos(a)-channels.reed.position);
      stem.scale.y=.19+.11*Math.sin(a*3)+p.scale*.6;
      stem.updateMatrix();
      grass.setMatrixAt(i*7+j,stem.matrix);
    }
  });
  grass.instanceMatrix.needsUpdate=true;
  renderer.render(scene,camera);
  slider.value=time;
  $('output').value=time.toFixed(2)+'s';
  $('#status').textContent='连接误差 '+(audit.attachmentErrorMax*1000).toFixed(3)+' mm';
  play.textContent=running?'暂停':'播放';
}
function resize(){
  const {clientWidth:w,clientHeight:h}=canvas;
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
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
renderer.setAnimationLoop(now=>{
  if(running&&last!==null){
    time=Math.min(30,time+(now-last)/1000);
    if(time>=30) running=false;
    draw();
  }
  last=now;
});
addEventListener('pagehide',e=>{
  if(e.persisted) return;
  grass.instanceColor=reedColors;
  renderer.setAnimationLoop(null);
  removeEventListener('resize',resize);
  const resources=new Set([clay,grass,sun.shadow]);
  scene.traverse(o=>{if(o.isMesh){resources.add(o.material);resources.add(o.geometry);}});
  for(const resource of resources) resource.dispose();
  renderer.dispose();
});
