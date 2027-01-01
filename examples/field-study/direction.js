import {compareDirections,frameSubject} from '../../adapters/threejs/detail/composition-anchor.js';
import {rgbToHsl,colorOrderVerdict} from '../../adapters/threejs/detail/color-order.js';
import {sampleTrack} from '../../adapters/threejs/detail/working-history.js';
import {selectProp} from '../../adapters/threejs/detail/asset-library.js';

const ideas=[
  {id:'study',scale:'medium',view:'elevated',layout:'isolated',count:'single',style:'PBR',technique:'surface',
    framing:'center',cameraMove:'locked',story:'mechanism',signature:'enamel'},
  {id:'dawn',scale:'medium',view:'eye-level',layout:'trail',count:'single',style:'poster',technique:'banded',
    framing:'wide-left',cameraMove:'push',story:'departing caravan',signature:'signal flags',
    sky:0x8babae,haze:0xffc18a,paint:0x224853,accent:0xc44421,metal:0xc2823d,
    anchor:[.36,.41],yaw:-.39,fov:40,fill:[.48,.56,.52]},
  {id:'night',scale:'medium',view:'low',layout:'trail',count:'array',style:'PBR',technique:'local lights',
    framing:'low-right',cameraMove:'pull',story:'night watch',signature:'lantern trail',
    sky:0x203456,haze:0x63819b,paint:0x305263,accent:0xffad50,metal:0xe9b370,
    anchor:[.62,.405],yaw:.48,fov:29,fill:[.6,.49,.57]},
];
export const concepts=compareDirections(ideas);
export function direction(id){
  const idea=ideas.find(p=>p.id===id);
  if(!idea||idea.id==='study')return null;
  const palette=[idea.sky,idea.paint,idea.accent].map((hex,i)=>({
    ...rgbToHsl(hex>>16,(hex>>8)&255,hex&255),share:[.6,.3,.1][i]}));
  return {...idea,palettePlan:colorOrderVerdict(palette)};
}

export function shot(idea,time,aspect,radius){
  const [fill]=sampleTrack({ease:'cosine',keys:idea.fill.map((v,i)=>[15*i,v])},time);
  const portrait=aspect<.85;
  const anchor=portrait?[.5,.46]:idea.anchor;
  return frameSubject({aspect,radius,fov:idea.fov,fill:portrait ? fill+.18 : fill,anchor});
}

export async function acquireCap(mode){
  const entries=[];
  let issue;
  if(mode!=='procedural'){
    try{
      const res=await fetch('./props.json');
      if(!res.ok)throw Error('catalog HTTP '+res.status);
      const data=await res.json();
      if(!Array.isArray(data))throw Error('catalog must be an array');
      for(const e of data)entries.push(e);
    }catch(error){issue=error.message}
  }
  // 每盏灯最多 32 柱 + 48 箍 + 32 灯体 + 96 支条 + 140 绳段，罩另计。
  const result=await selectProp(entries,{role:'lamp-cap',width:.34,maxTris:520,proceduralTris:348,fallbackTris:144,mode});
  if(issue)result.rejected.push({reason:issue});
  if(result.route==='blocked')throw Error('灯罩无合格候选 '+JSON.stringify(result.rejected));
  return result;
}

// Sky only. Rebuild on aspect changes, release the previous texture.
export function skyMap(T,idea,aspect){
  const night=idea.id==='night';
  const c=document.createElement('canvas');
  c.width=Math.min(3072,Math.round(1440*aspect));c.height=1440;
  const g=c.getContext('2d'),w=c.width,h=c.height;
  const gradient=g.createLinearGradient(0,0,0,h*.7);
  gradient.addColorStop(0,night?'#071327':'#668b99');
  gradient.addColorStop(.45,night?'#1d3859':'#efaa80');
  gradient.addColorStop(.78,night?'#436483':'#ffcf8b');
  gradient.addColorStop(1,'#'+idea.haze.toString(16).padStart(6,'0'));
  g.fillStyle=gradient;g.fillRect(0,0,w,h);
  let seed=41;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  if(night)for(let i=0;i<w*.28;i++){
    g.fillStyle='rgba(252,251,238,'+(rand()*.77)+')';
    g.beginPath();g.arc(rand()*w,rand()*h*.42,.3+1.6*rand()**4,0,Math.PI*2);g.fill();
  }
  const x=w*(night?(aspect<1?.77:.30):.775),y=h*(aspect<.85?.175:night?.225:.385),r=Math.min(w,h)*(night?.047:.067);
  const glow=g.createRadialGradient(x,y,r,x,y,5*r);
  glow.addColorStop(0,night?'#bcdcff55':'#fff9baee');
  glow.addColorStop(1,night?'#bcdcff00':'#ffcf7000');
  g.fillStyle=glow;g.fillRect(0,0,w,h);
  g.fillStyle=night?'#fff5db':'#ffffdf';g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

// Posts and hanging lines follow the path to the hub. Each lantern shares
// the same verified geometry and gets the scene metal, lights and shadows.
export function trail(T,{scene,mesh,idea,selection,brass,paint,heightAt}){
  const night=idea.id==='night', sign=night?-1:1;
  const group=new T.Group();group.name='trail';scene.add(group);
  const post=new T.CylinderGeometry(.038,.056,1,8);
  const rope=new T.MeshStandardMaterial({color:0x684332,roughness:1});
  const cap=selection?.asset;
  let shade;
  if(cap){
    shade=new T.BufferGeometry();
    shade.setAttribute('position',new T.Float32BufferAttribute(cap.positions,3));
    shade.setIndex(cap.indices);shade.computeVertexNormals();
  }else if(night){
    const profile=[[.17,0],[.17,.022],[.152,.025],[.09,.071],[.085,.085],[.032,.105],[0,.105]];
    shade=new T.LatheGeometry(profile.map(v=>new T.Vector2(...v)),12);
  }
  const glass=night&&new T.MeshStandardMaterial({emissive:0xff9b35,emissiveIntensity:3.2,color:0xffedac});
  const body=night&&new T.CylinderGeometry(.094,.105,.24,8);
  const band=new T.CylinderGeometry(.119,.119,.034,12);
  const strut=night&&new T.CylinderGeometry(.007,.008,.25,6);
  const fabrics=night?[]:[0xbf3520,0x147975].map(color=>
    new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:.92}));
  const flags=[];
  let last;
  for(let i=0;i<6;i++){
    const x=sign*([3.48,2.35,1.85,2.33,3.65,5.55][i]),z=[2.14,1.12,-.29,-2.08,-4.45,-7.28][i];
    const y=heightAt(x,z)-.015,top=y+(night?1.12:1.53)+.15*Math.cos(i*1.6);
    mesh(group,post,paint,x,(top+y)/2,z).scale.y=top-y;
    mesh(group,band,brass,x,top,z);
    if(night){
      mesh(group,body,glass,x,top+.132,z);
      mesh(group,shade,brass,x,top+.252,z);
      for(let k=0;k<4;k++){
        const a=k*Math.PI/2+.4;
        mesh(group,strut,paint,x+.103*Math.cos(a),top+.132,z+.103*Math.sin(a));
      }
      if(i<3){
        const light=new T.PointLight(0xff811f,8,3,2);
        light.position.set(x,top+.12,z+.18);scene.add(light);
      }
    }
    const here=new T.Vector3(x,top-.1,z);
    if(last){
      const mid=last.clone().lerp(here,.5);mid.y-=.42;
      const line=new T.QuadraticBezierCurve3(last,mid,here);
      mesh(group,new T.TubeGeometry(line,14,.012,5,false),rope);
      if(!night)for(let j=1;j<=4;j++){
        const point=line.getPoint(j/5);
        const triangle=new T.BufferGeometry();
        triangle.setAttribute('position',new T.Float32BufferAttribute(
          [-.125,0,0,.035,-.34,.055,.125,0,0],3));
        triangle.computeVertexNormals();
        const flag=mesh(group,triangle,fabrics[j%2],...point.toArray());
        flag.rotation.order='YXZ';
        flag.rotation.y=Math.atan2(last.z-here.z,here.x-last.x);
        flags.push(flag);
      }
    }
    last=here;
  }
  // Paired heel and sole depressions mark the approach to the plinth.
  const print=new T.SphereGeometry(1,10,6);
  const scuff=new T.MeshStandardMaterial({color:0x816048,roughness:1});
  for(let i=0;i<10;i++){
    const x=sign*(.54+.29*i+.11*(i%2?1:-1)),z=.54+.18*i;
    for(const heel of [false,true]){
      const mark=mesh(group,print,scuff,x+(heel?.116*sign:0),-.008,z+(heel?.068:0));
      mark.rotation.y=sign*1.06;mark.scale.set(.05,.012,heel?.042:.076);
      mark.castShadow=false;
    }
  }
  return t=>flags.forEach((flag,i)=>{flag.rotation.x=-.33-.28*Math.sin(3*t+i*.85)});
}

// T49. Off-axis aperture integration at a frozen instant. Average display
// samples in linear light; this is a still preview, not an HDR lens simulation.
export function focusStill(renderer, camera, scene, distance, aperture=.065){
  if(!Number.isFinite(aperture)||aperture<0||aperture>.24)throw Error('aperture outside 0–0.24 m');
  const {width,height}=renderer.domElement;
  if(width*height>4096*2160)throw Error('preview exceeds 4K');
  const output=document.createElement('canvas');
  output.width=width;output.height=height;
  const ctx=output.getContext('2d',{willReadFrequently:true});
  const lens=camera.clone(), samples=aperture?16:1;
  const sum=new Float32Array(width*height*4);
  const linear=Float32Array.from({length:256},(_,i)=>i<=10?i/3294.6:((i/255+.055)/1.055)**2.4);
  const planeH=2*distance*Math.tan(camera.fov*Math.PI/360);
  const {offsetX,offsetY}=camera.view;
  for(let i=0;i<samples;i++){
    const radius=aperture*Math.sqrt((i+.5)/samples),theta=2.39996323*i;
    const x=radius*Math.cos(theta),y=radius*Math.sin(theta);
    lens.position.copy(camera.position);
    lens.translateX(x);lens.translateY(y);
    lens.setViewOffset(camera.aspect,1,offsetX-x/planeH,offsetY+y/planeH,camera.aspect,1);
    renderer.render(scene,lens);
    ctx.drawImage(renderer.domElement,0,0);
    const bytes=ctx.getImageData(0,0,width,height).data;
    for(let k=0;k<bytes.length;k++)sum[k]+=linear[bytes[k]];
  }
  const result=ctx.createImageData(width,height);
  for(let k=0;k<sum.length;k++){
    const x=sum[k]/samples;
    result.data[k]=255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055);
  }
  ctx.putImageData(result,0,0);
  return output;
}

// Use the host's lit surface then compress it into antialiased print bands.
// Does not touch the grey override or depth/ID materials.
export function printBands(scene){
  const materials=new Set();
  scene.traverse(o=>{if(o.isMesh)materials.add(o.material)});
  for(const m of materials){
    const compile=m.onBeforeCompile, key=m.customProgramCacheKey();
    m.onBeforeCompile=function(shader,renderer){
      compile.call(this,shader,renderer);
      const marker='#include <opaque_fragment>';
      if(!shader.fragmentShader.includes(marker))throw Error('missing print band anchor');
      shader.fragmentShader=shader.fragmentShader.replace(marker,`
        float paperY=max(.001,dot(outgoingLight,vec3(.2126,.7152,.0722)));
        float plate=log2(paperY)*2.;
        float feather=clamp(fwidth(plate)*.5,.055,.49);
        float stepped=floor(plate)+smoothstep(.5-feather,.5+feather,fract(plate));
        outgoingLight*=mix(1.,exp2(.5*stepped)/paperY,.86);
        #include <opaque_fragment>`);
    };
    m.customProgramCacheKey=()=>key+'-print';
  }
}
