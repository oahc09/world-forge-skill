// detail/composition-anchor @bound 构图锚点:三分/黄金点/地平线/主体占比的可测判据
// 病灶:主体居中贴边、地平线劈半、主体占比失控靠感觉。锚点先行,截图后用像素坐标复算。
// 坐标系:归一化[0,1],原点左上。纯函数,可node单测。
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const ANCHORS={
  thirds:[[1/3,1/3],[2/3,1/3],[1/3,2/3],[2/3,2/3]],
  golden:[[0.382,0.382],[0.618,0.382],[0.382,0.618],[0.618,0.618]],
  center:[[0.5,0.5]]};
// 主体中心到最近锚点距离(归一化对角线为1);<=0.08贴锚,>0.18漂移
export function anchorError(cx,cy,system='thirds'){
  const pts=ANCHORS[system]||ANCHORS.thirds;
  let best=1e9,at=null;
  for(const[ax,ay]of pts){const d=Math.hypot(cx-ax,cy-ay)/Math.SQRT2;if(d<best){best=d;at=[ax,ay];}}
  return{error:+best.toFixed(4),anchor:at,verdict:best<=0.08?'ON_ANCHOR':best<=0.18?'NEAR':'DRIFT'};}
// 地平线位置:劈半(0.45-0.55)最呆;风景靶0.35或0.62,产品/肖像可居中声明
export function horizonVerdict(y,{allowCenter=false}={}){
  if(allowCenter)return{y,verdict:'DECLARED_CENTER'};
  const split=y>=0.45&&y<=0.55;
  return{y,verdict:split?'SPLIT_HALF':'OK',suggest:split?(y<0.5?0.38:0.62):y};}
// 主体占比:40-80%为佳(首帧纪律),<15%主体丢失,>92%窒息无呼吸
export function subjectShareVerdict(share){
  return{share,verdict:share<0.15?'LOST':share>0.92?'SUFFOCATED':share>=0.4&&share<=0.8?'OK':'MARGINAL'};}
// 安全边距:主体bbox距画面边>=4%宽;贴边=裁切事故(除非声明出血)
export function marginVerdict(bbox,{bleed=false}={}){
  const m=Math.min(bbox.x0,bbox.y0,1-bbox.x1,1-bbox.y1);
  return{margin:+m.toFixed(4),verdict:bleed?'DECLARED_BLEED':m>=0.04?'OK':m>=0?'TIGHT':'CROPPED'};}
// 视觉重量平衡:左右/上下亮度×饱和权重质心偏离中心>0.12判失衡
export function balanceVerdict(weights){ // weights:[{x,y,w}]
  let sx=0,sy=0,sw=0;for(const p of weights){sx+=p.x*p.w;sy+=p.y*p.w;sw+=p.w;}
  if(!sw)return{verdict:'EMPTY'};
  const cx=sx/sw,cy=sy/sw,off=Math.hypot(cx-0.5,cy-0.5);
  return{cx:+cx.toFixed(3),cy:+cy.toFixed(3),offset:+off.toFixed(3),
    verdict:off<=0.08?'BALANCED':off<=0.15?'TENSE_OK':'IMBALANCED'};}
// 构图总判:任一FAIL项(DRIFT/SPLIT_HALF/LOST/CROPPED)即FAIL,不取平均掩盖
export function compositionVerdict({cx,cy,share,horizonY,bbox,system='thirds',allowCenter=false,bleed=false}={}){
  const a=anchorError(cx,cy,system),s=subjectShareVerdict(share),
        h=horizonY==null?null:horizonVerdict(horizonY,{allowCenter}),
        m=bbox?marginVerdict(bbox,{bleed}):null;
  const bad=[a.verdict==='DRIFT',s.verdict==='LOST'||s.verdict==='SUFFOCATED',
             h?.verdict==='SPLIT_HALF',m?.verdict==='CROPPED'].filter(Boolean).length;
  return{anchor:a,share:s,horizon:h,margin:m,verdict:bad?'FAIL':'PASS'};}
export {clamp};

// T46–49. 规划球形主体的保守投影。宽屏保留负空间，窄屏先保主体。
// share 为直径在短轴上的比例，最终可见面积仍需用实帧核验。
export function frameSubject({aspect,radius,anchor=[.5,.5],fov=34,fill=.62,margin=.06}){
  if(![aspect,radius,fov,fill,margin].every(Number.isFinite)||aspect<=0||radius<=0
    ||fov<=0||fov>=179||fill<=0||fill>1||margin<0||margin>=.5
    ||!Array.isArray(anchor)||anchor.length!==2
    ||anchor.some(v=>!Number.isFinite(v)||v<0||v>1))throw new RangeError('invalid framing');
  const diameter=Math.min(fill,1-2*margin);
  const w=diameter/Math.max(1,aspect),h=diameter*Math.min(1,aspect);
  const cx=clamp(anchor[0],margin+w/2,1-margin-w/2);
  const cy=clamp(anchor[1],margin+h/2,1-margin-h/2);
  const distance=radius*Math.hypot(1,1/(h*Math.tan(fov*Math.PI/360)));
  if(!Number.isFinite(distance))throw new RangeError('unrepresentable focus distance');
  const bbox={x0:cx-w/2,x1:cx+w/2,y0:cy-h/2,y1:cy+h/2};
  return {cx,cy,distance,fov,bbox,margin:marginVerdict(bbox)};
}

// 换色或改名不构成独立提案。按视觉设计 §1 每对至少三维。标签差异只作预检，仍须核画面。
export function compareDirections(ideas){
  const axes=['scale','view','layout','count','style','technique'];
  if(!Array.isArray(ideas)||ideas.length<2||new Set(ideas.map(i=>i.id)).size!==ideas.length
    ||ideas.some(i=>['id',...axes].some(k=>typeof i[k]!=='string'||!i[k].trim())))
    throw new RangeError('incomplete or duplicate direction');
  const pairs=ideas.flatMap((a,i)=>ideas.slice(i+1).map(b=>({
    ids:[a.id,b.id],changed:axes.filter(k=>a[k].trim()!==b[k].trim())})));
  return {distinct:pairs.every(p=>p.changed.length>=3),pairs};
}
