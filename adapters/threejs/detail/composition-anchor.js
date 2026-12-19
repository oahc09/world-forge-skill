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
