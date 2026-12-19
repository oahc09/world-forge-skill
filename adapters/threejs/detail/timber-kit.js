// detail/timber-kit @bound 木构套件:柱/梁/斜撑/椽/挂板 日式民家+中式木构
// 病灶(harukaze/雪山站):建筑扁平——墙面贴图冒充木构,无柱梁进深。木构=构件表:
// 每件{kind,pos,rot,len,section}调用方实例化盒体;柱距/梁高按真实尺度(柱距1.8m/层高2.7m)。
import{rng}from'../forms/kit.js';
// 一面木构墙:x∈[-w/2,w/2],柱+横梁(上中下)+斜撑+窗格;openings=[{x,w,h,sill}]开洞跳柱
export function timberWall({w=7.2,h=2.7,bay=1.8,seed=1,openings=[],brace=true}={}){
  const rand=rng(seed),parts=[],post=0.14;
  const inOpening=x=>openings.some(o=>Math.abs(x-o.x)<o.w/2+0.05);
  const nBay=Math.max(1,Math.round(w/bay)),step=w/nBay;
  for(let i=0;i<=nBay;i++){const x=-w/2+i*step;
    if(inOpening(x)&&i>0&&i<nBay)continue;             // 洞口内不立柱(洞边柱由opening框补)
    parts.push({kind:'post',pos:[x,h/2,0],rot:[0,0,0],len:h,section:post});}
  for(const y of[0.12,h*0.55,h-0.1])                   // 地栿/胴差/桁
    parts.push({kind:'beam',pos:[0,y,0.02],rot:[0,0,Math.PI/2],len:w,section:0.12});
  if(brace)for(let i=0;i<nBay;i++){const x=-w/2+(i+.5)*step;
    if(inOpening(x))continue;
    const diag=Math.hypot(step,h*0.45),ang=Math.atan2(h*0.45,step)*(i%2?1:-1);
    parts.push({kind:'brace',pos:[x,h*0.32,-0.02],rot:[0,0,ang+Math.PI/2],len:diag,section:0.09});}
  for(const o of openings){                            // 洞口框:边柱+过梁+窗台+竖棂
    parts.push({kind:'post',pos:[o.x-o.w/2,o.h/2+(o.sill||0),0],rot:[0,0,0],len:o.h,section:0.11});
    parts.push({kind:'post',pos:[o.x+o.w/2,o.h/2+(o.sill||0),0],rot:[0,0,0],len:o.h,section:0.11});
    parts.push({kind:'beam',pos:[o.x,(o.sill||0)+o.h,0],rot:[0,0,Math.PI/2],len:o.w+0.2,section:0.11});
    if(o.sill)parts.push({kind:'beam',pos:[o.x,o.sill,0.03],rot:[0,0,Math.PI/2],len:o.w+0.15,section:0.09});
    const mull=Math.max(1,Math.floor(o.w/0.45));
    for(let i=1;i<mull;i++)parts.push({kind:'mullion',
      pos:[o.x-o.w/2+i*o.w/mull,o.h/2+(o.sill||0),-0.01],rot:[0,0,0],len:o.h,section:0.045});}
  return parts.map(p=>({...p,shade:+(0.9+rand()*0.18).toFixed(3)}));}
// 屋面椽列:沿坡面等距椽木+檩条,檐口外挑eave
export function rafterRow({w=7.2,slopeLen=3.4,pitch=0.6,eave=0.7,spacing=0.45}={}){
  const parts=[],n=Math.floor(w/spacing);
  for(let i=0;i<=n;i++)parts.push({kind:'rafter',
    pos:[-w/2+i*spacing,0,eave/2],rot:[pitch,0,0],len:slopeLen+eave,section:0.07});
  for(const t of[0.15,0.5,0.85])parts.push({kind:'purlin',
    pos:[0,Math.sin(pitch)*slopeLen*t,-Math.cos(pitch)*slopeLen*t+eave],
    rot:[0,0,Math.PI/2],len:w+0.3,section:0.09});
  return parts;}
// 挂板墙面:横挂板行列(板宽/搭接/逐板色差),替代墙面平涂
export function sidingRows({w=7.2,h=2.7,boardH=0.18,seed=3}={}){
  const rand=rng(seed),rows=[];
  for(let y=boardH/2;y<h;y+=boardH*0.82)
    rows.push({kind:'siding',pos:[0,y,-0.03],rot:[0,0,Math.PI/2],len:w,
      section:boardH,shade:+(0.88+rand()*0.22).toFixed(3),tilt:+(rand()*0.01).toFixed(4)});
  return rows;}
// THREE适配:构件表→InstancedMesh(单位盒缩放),单材质木色×shade
export function buildTimber(THREE,parts,{color=0x7a5a3c,rough=0.82}={}){
  const geo=new THREE.BoxGeometry(1,1,1);
  const mat=new THREE.MeshStandardMaterial({color,roughness:rough});
  const mesh=new THREE.InstancedMesh(geo,mat,parts.length);
  const m=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),
    v=new THREE.Vector3(),sv=new THREE.Vector3(),c=new THREE.Color(color);
  parts.forEach((p,i)=>{e.set(...(p.rot||[0,0,0]));q.setFromEuler(e);
    v.set(...p.pos);sv.set(p.section,p.len,p.section);
    if(p.kind==='siding')sv.set(p.len,p.section,0.025);
    m.compose(v,q,sv);mesh.setMatrixAt(i,m);
    mesh.setColorAt(i,c.clone().multiplyScalar(p.shade??1));});
  mesh.castShadow=mesh.receiveShadow=true;return mesh;}
export const timberStats=parts=>parts.reduce((s,p)=>(s[p.kind]=(s[p.kind]||0)+1,s),{});
