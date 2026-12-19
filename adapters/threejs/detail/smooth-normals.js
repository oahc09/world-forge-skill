// detail/smooth-normals @bound 平滑法线:角度加权顶点法线+折痕角保留
// 病灶:flatShading刻面感(low-poly评审词)/computeVertexNormals面积加权被大三角绑架/
// 全平滑抹掉硬边(建筑/机械发软)。对策:角度加权(Thürmer-Wüthrich)+折痕角以上不合并。
// 纯数组核 positions/indices→normals,可node单测;THREE适配 applySmoothNormals。
export function smoothNormals(positions,indices,{creaseDeg=180,tolerance=1e-4}={}){
  const n=positions.length/3,out=new Float64Array(positions.length);
  const key=i=>{const q=1/tolerance;return Math.round(positions[i*3]*q)+','+
    Math.round(positions[i*3+1]*q)+','+Math.round(positions[i*3+2]*q);};
  const groups=new Map(); // 同位置顶点组(接缝/硬边拆分点在此合并,折痕检查后决定)
  for(let i=0;i<n;i++){const k=key(i);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(i);}
  const faceN=[]; // 每面法线+每角角度
  for(let f=0;f<indices.length;f+=3){
    const[a,b,c]=[indices[f],indices[f+1],indices[f+2]];
    const A=positions.slice(a*3,a*3+3),B=positions.slice(b*3,b*3+3),C=positions.slice(c*3,c*3+3);
    const u=B.map((v,i)=>v-A[i]),v=C.map((w,i)=>w-A[i]);
    let fn=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const l=Math.hypot(...fn)||1;fn=fn.map(x=>x/l);
    const ang=(P,Q,R)=>{const e1=Q.map((w,i)=>w-P[i]),e2=R.map((w,i)=>w-P[i]);
      const d=e1.reduce((s,w,i)=>s+w*e2[i],0)/(Math.hypot(...e1)*Math.hypot(...e2)||1);
      return Math.acos(Math.min(1,Math.max(-1,d)));};
    faceN.push({fn,corners:[[a,ang(A,B,C)],[b,ang(B,A,C)],[c,ang(C,A,B)]]});}
  const crease=Math.cos(creaseDeg*Math.PI/180);
  // 每顶点:累加同位置组内、与本面法线夹角<折痕的面(角度加权)
  const vertFaces=new Map();
  faceN.forEach((F,fi)=>F.corners.forEach(([vi])=>{
    for(const gi of groups.get(key(vi))){if(!vertFaces.has(gi))vertFaces.set(gi,[]);vertFaces.get(gi).push(fi);}}));
  for(let i=0;i<n;i++){
    // 本顶点所属面法线均值作参照(硬边拆分点各属一侧)
    const own=faceN.filter(F=>F.corners.some(([vi])=>vi===i));
    const ref=own.reduce((s,F)=>s.map((x,j)=>x+F.fn[j]),[0,0,0]);
    const rl=Math.hypot(...ref)||1,refN=ref.map(x=>x/rl);
    let acc=[0,0,0];
    for(const fi of new Set(vertFaces.get(i)||[])){const F=faceN[fi];
      if(F.fn.reduce((s,x,j)=>s+x*refN[j],0)<crease)continue; // 折痕外不合并
      const corner=F.corners.find(([vi])=>groups.get(key(vi)).includes(i));
      const w=corner?corner[1]:0;acc=acc.map((x,j)=>x+F.fn[j]*w);}
    const l=Math.hypot(...acc);
    if(l<1e-9){out.set(refN,i*3);}else out.set(acc.map(x=>x/l),i*3);}
  return new Float32Array(out);}
// THREE适配:indexed或non-indexed几何;creaseDeg建筑40/机械30/有机180
export function applySmoothNormals(geo,{creaseDeg=180}={}){
  const p=geo.attributes.position;
  const positions=Array.from(p.array);
  const indices=geo.index?Array.from(geo.index.array)
    :Array.from({length:p.count},(_,i)=>i);
  const normals=smoothNormals(positions,indices,{creaseDeg});
  geo.setAttribute('normal',new geo.attributes.position.constructor(normals,3));
  return geo;}
export const CREASE_PRESETS={organic:180,building:40,machine:30,rock:55,cloth:120};
