// detail/aquarium-kernels @bound PARTIAL — ft-lab/aquarium_tank(MIT)只读提炼原创:
// 鳍条场/膜退缩/厚度、鳞片叠瓦场、剖面弧长鳞坐标、对角鳍步态、
// 路径 shelter 派生行为、玻璃污垢四通道账。见 spec/aquarium-mechanisms.md。
const chk=(v,n)=>{if(!Number.isFinite(v))throw new RangeError(n);return v};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const hash=(i,j)=>{let h=(i*374761393+j*668265263)>>>0;h=(h^(h>>13))*1274126177>>>0;return ((h^(h>>16))>>>0)/4294967296};

// 鳞片叠瓦:q=[沿体鳞单位,绕体鳞单位],奇偶行错半格;返回距后缘/高度/逐鳞随机
export function scaleField(q,rows=64){
  chk(q[0],'q0');chk(q[1],'q1');if(!(rows>0))throw new RangeError('rows');
  const row=Math.floor(q[1]), stagger=(row&1)*0.5;
  const col=Math.floor(q[0]+stagger), fx=q[0]+stagger-col, fy=q[1]-row;
  const rear=1-fx; // 0=后缘(盖住后一片处)
  const height=Math.sin(Math.PI*clamp(fy,0,1))**0.7*(0.35+0.65*clamp(rear*2,0,1));
  const overlapShadow=clamp(1-rear*4,0,1); // 后缘下压影,白斑上也保留轮廓
  return {row,col,rear,height,overlapShadow,rand:hash(col,row),rand2:hash(row,col+7919)};
}

// 鳍复合原语:a基->尖,b后缘->前缘;鳍条扇形场 phi 与几何/纹理/alpha 同源
export function finField(a,b,{rays=24,fan=0.35,membraneRecess=0.06}={}){
  chk(a,'a');chk(b,'b');if(!(rays>=2))throw new RangeError('rays');
  const phi=(b-0.5)*(1+fan*a)+0.5; // 扇形展开:尖端鳍条间距变宽
  const rayCoord=phi*rays, rayDist=Math.abs(rayCoord-Math.round(rayCoord));
  const ray=Math.exp(-(rayDist*rayDist)/0.02);
  const joint=Math.abs(((a*18)%1)-0.5); // 鳍条关节节段
  const outline=1-membraneRecess*(1-ray)*a; // 膜在鳍条间退缩,尖只剩鳍条
  const alpha=a<=outline?clamp((outline-a)/0.03,0,1):0;
  const thickness=(1-a)*(0.6+0.4*Math.sin(Math.PI*clamp(b,0,1)))+0.25*ray*(1-a);
  return {phi,ray,rayIndex:Math.round(rayCoord),joint,outline,alpha,thickness,
    dense:alpha>0.42}; // 密部写深度/边缘不写,分界须与阴影 alphaTest 一致
}

// 剖面站位 [x,周长] -> 鳞片纵坐标 S=∫dx/(周长/rows),粗细处鳞保持物理尺寸
export function profileScaleCoord(stations,rows=64){
  if(!Array.isArray(stations)||stations.length<2)throw new RangeError('stations');
  let S=0;const out=[{x:stations[0][0],S:0}];
  for(let i=1;i<stations.length;i++){
    const dx=stations[i][0]-stations[i-1][0];
    const circ=(stations[i][1]+stations[i-1][1])/2;
    if(!(dx>0)||!(circ>0))throw new RangeError('station order/circ');
    S+=dx/(circ/rows);out.push({x:stations[i][0],S});
  }
  return out;
}

// 对角鳍步态:右胸+左腹同相,左胸+右腹反相;背/臀同步,尾被动,第一背折叠
const FIN_ROLES={
  pectoralR:{phase:0,amp:1},pelvicL:{phase:0,amp:0.55},
  pectoralL:{phase:0.5,amp:1},pelvicR:{phase:0.5,amp:0.55},
  dorsal2:{phase:0.25,amp:0.7},anal:{phase:0.25,amp:0.7},
  caudal:{phase:0,amp:0},dorsal1:{phase:0,amp:0},
};
export function finGait(role,t,{period=4,shelter=0,lag=0.18}={}){
  const r=FIN_ROLES[role];if(!r)throw new RangeError('role '+role);
  chk(t,'t');if(!(period>0))throw new RangeError('period');
  const calm=1-0.75*clamp(shelter,0,1);
  const ph=2*Math.PI*(t/period+r.phase);
  return {sweep:r.amp*calm*Math.sin(ph),flap:r.amp*calm*Math.sin(ph-0.6),
    distal:r.amp*calm*Math.sin(ph-2*Math.PI*lag), // 远端相位滞后弯曲
    fold:role==='dorsal1'?clamp(shelter,0,1):0,calm};
}

// 路径 shelter:高斯躲藏度派生减速/折叠/平静;停留时长可积分审计
export function shelterState(s,restAt,length,{sigma=1.2,minSpeed=0.13}={}){
  chk(s,'s');chk(restAt,'restAt');if(!(length>0)||!(sigma>0))throw new RangeError('length/sigma');
  let d=Math.abs(((s-restAt)%length+length)%length);d=Math.min(d,length-d);
  const shelter=Math.exp(-(d*d)/(2*sigma*sigma));
  return {dist:d,shelter,speedFactor:minSpeed+(1-minSpeed)*(1-shelter),
    fold:shelter,calm:1-0.75*shelter};
}
export function shelterDwell(length,{sigma=1.2,minSpeed=0.13,baseSpeed=0.125,n=720}={}){
  // 一圈中 shelter>0.5 的停留秒数(数值积分,速度随 shelter 降)
  let dwell=0;const ds=length/n;
  for(let i=0;i<n;i++){const st=shelterState(i*ds,0,length,{sigma,minSpeed});
    if(st.shelter>0.5)dwell+=ds/(baseSpeed*st.speedFactor);}
  return dwell;
}

// 玻璃污垢四通道账:R水垢/G擦痕/B指纹油污/A藻;合成透射不超支
export function glassDirt(ch,{weights=[0.35,0.2,0.25,0.5]}={}){
  if(!Array.isArray(ch)||ch.length!==4)throw new RangeError('channels');
  const c=ch.map(v=>clamp(chk(v,'ch'),0,1));
  const block=1-c.reduce((p,v,i)=>p*(1-weights[i]*v),1);
  return {channels:c,block,transmittance:1-block,
    dominant:['limescale','wipe','fingerprint','algae'][c.indexOf(Math.max(...c))]};
}

// 烘焙队列计划:大图分 tile 逐块 flush,单块预算封顶防长任务卡帧
export function bakePlan(w,h,{tile=512,maps=3}={}){
  if(!(w>0)||!(h>0)||!(tile>0))throw new RangeError('size');
  const tx=Math.ceil(w/tile),ty=Math.ceil(h/tile);
  return {tiles:tx*ty,tilesX:tx,tilesY:ty,maps,
    bytes:w*h*4*maps,peakTileBytes:Math.min(w,tile)*Math.min(h,tile)*4*maps};
}

// 解析盒介质:ray-box 求交,同一盒驱动光路/体积段/玻璃面/吸收长
export function boxMedium(origin,dir,min,max){
  let t0=-Infinity,t1=Infinity,axis=-1;
  for(let i=0;i<3;i++){chk(origin[i],'o');chk(dir[i],'d');
    if(Math.abs(dir[i])<1e-12){if(origin[i]<min[i]||origin[i]>max[i])return null;continue;}
    let a=(min[i]-origin[i])/dir[i],b=(max[i]-origin[i])/dir[i];
    if(a>b)[a,b]=[b,a];if(a>t0){t0=a;axis=i;}t1=Math.min(t1,b);}
  if(t1<Math.max(t0,0))return null;
  const enter=Math.max(t0,0);
  return {enter,exit:t1,path:t1-enter,axis,inside:t0<0};
}
// 焦散面积比亮度:折射位移 Jacobian 行列式倒数,clamp 后须均值归一防造能
export function causticAreaGain(jac,{clampMax=4.5}={}){
  chk(jac,'jac');if(jac===0)return clampMax;
  return clamp(1/Math.abs(jac),0,clampMax);
}
// Governor 功效反馈:降档无改善则还原+hold 翻倍(CPU 瓶颈不白糊)
export function governorEfficacy({beforeMs,afterMs,holds=0}={}){
  chk(beforeMs,'before');chk(afterMs,'after');
  const improved=(beforeMs-afterMs)/beforeMs;
  if(improved>0.08)return {action:'keep',improved,holdSec:0};
  return {action:'restore',improved,holdSec:Math.min(960,60*2**holds)};
}
// 砾石幂律粒径+埋深:pow 分布偏小粒,埋深随半径
export function gravelSize(r,{min=0.01,max=0.09,power=1.6,sinkRatio=0.35}={}){
  chk(r,'r');const radius=min+(max-min)*clamp(r,0,1)**power;
  return {radius,sink:radius*sinkRatio,exposed:radius*(1-sinkRatio)};
}
// authored surface 契约审计:六通道齐+ao 必须被消费(原作 AO 死通道缺陷)
export function auditSurface(surf,{aoConsumed=false}={}){
  const need=['albedo','alpha','heightM','rough','metal','ao'];
  const missing=need.filter(k=>!(k in surf));
  return {ok:missing.length===0&&aoConsumed,missing,
    deadAo:!aoConsumed&&'ao' in surf};
}
